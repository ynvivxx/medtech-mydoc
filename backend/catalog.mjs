import { setTimeout as wait } from 'node:timers/promises';

export function createMyDocRequest({ token, baseUrl, fetcher = fetch, pause = wait }) {
  const base = new URL(baseUrl);
  if (base.protocol !== 'https:' || base.username || base.password || base.search || base.hash || !token?.trim()) {
    throw new Error('Укажите HTTPS-адрес MyDoc и токен в серверном окружении.');
  }
  if (!base.pathname.endsWith('/')) base.pathname += '/';

  let queue = Promise.resolve();
  let lastRequest = 0;


  return function request(path, params, { body, acceptRejection = false } = {}) {
    const task = queue.then(async () => {
      const delay = 2_000 - (Date.now() - lastRequest);
      if (delay > 0) await pause(delay);
      lastRequest = Date.now();
      const url = new URL(path, base);
      url.search = new URLSearchParams(params).toString();
      const response = await fetcher(url, {
        method: body === undefined ? 'GET' : 'POST',
        headers: {
          Authorization: token.trim(), Accept: 'application/json',
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        redirect: 'error',
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) throw new Error('MyDoc HTTP ' + response.status);
      const result = await response.json();
      if (result?.IsSuccess !== true && !(acceptRejection && result?.IsSuccess === false)) {
        throw new Error('MyDoc отклонил запрос или вернул неверный формат.');
      }
      return result;
    });
    queue = task.catch(() => {});
    return task;
  };
}

export function isDate(day) {
  const timestamp = typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) ? Date.parse(day) : NaN;
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === day;
}

export function createCatalog(options) {
  const request = options.request ?? createMyDocRequest(options);
  const cache = new Map();

  async function list(path, params = {}) {
    const records = [];
    const ids = new Set();
    for (let page = 1; page <= 20; page++) {
      const body = await request(path, { ...params, page, limit: 100 });
      if (!Array.isArray(body.Data)) throw new Error('MyDoc не вернул список.');
      for (const row of body.Data) {
        if (!Number.isSafeInteger(row?.id) || row.id <= 0 || typeof row.name !== 'string' ||
            !row.name.trim() || ids.has(row.id)) {
          throw new Error('MyDoc вернул неверные строки каталога.');
        }
        ids.add(row.id);
        records.push(row);
      }
      const total = body.Pagination?.TotalPages;
      if (!Number.isInteger(total) || total < 0 || total > 20 ||
          (total === 0 && records.length !== 0) ||
          (page < total && body.Data.length === 0)) {
        throw new Error('MyDoc вернул неверную пагинацию каталога.');
      }
      if (page >= total) {
        if (body.Pagination.TotalCount !== records.length) {
          throw new Error('Количество строк каталога не совпало с ответом MyDoc.');
        }
        return records;
      }
    }
    throw new Error('Каталог превысил лимит страниц.');
  }

  function cached(key, load, lifetime = 30_000) {
    const previous = cache.get(key);
    if (previous && (previous.expires === undefined || previous.expires > Date.now())) return previous.result;
    const entry = { result: load().then((data) => {
      if (lifetime === 0) cache.delete(key);
      else entry.expires = Date.now() + lifetime;
      return data;
    }).catch((error) => {
      cache.delete(key);
      throw error;
    }) };
    cache.set(key, entry);
    return entry.result;
  }

  const branches = () => cached('branches', async () =>
    (await list('branches')).map(({ id, name }) => ({ id, name })));

  function serviceSummary(row, branchId) {
    if (row?.branch_id !== branchId || !Number.isSafeInteger(row.id) ||
        row.id <= 0 || typeof row.name !== 'string' || !row.name.trim()) {
      throw new Error('MyDoc вернул неверную услугу или услугу другого филиала.');
    }
    return { id: row.id, name: row.name, branchId };
  }

  const canRead = async (branchId) => (await branches()).some(({ id }) => id === branchId);

  async function onlineStaff(branchId, serviceId) {
    if (!(await canRead(branchId))) return null;
    return cached('staff:' + branchId + ':' + serviceId, async () => {
      const { Data } = await request('bookingstaff', { branch_id: branchId, service_ids: serviceId });
      if (!Array.isArray(Data)) throw new Error('MyDoc не вернул список специалистов.');
      const ids = new Set();
      return Data.map((row) => {
        if (!Number.isSafeInteger(row?.id) || row.id <= 0 || ids.has(row.id) ||
            typeof row.fullname !== 'string' || !row.fullname.trim()) {
          throw new Error('MyDoc вернул неверную строку специалиста.');
        }
        ids.add(row.id);
        const duration = Number.isSafeInteger(row.duration) && row.duration > 0 && row.duration <= 86_400
          ? row.duration : null;
        return { id: row.id, name: row.fullname, branchId, durationSeconds: duration };
      });
    }, 0);
  }

  async function windows(branchId, serviceId, staffId, date) {
    const staff = await onlineStaff(branchId, serviceId);
    const doctor = staff?.find(({ id }) => id === staffId);
    if (!doctor) return null;
    const { Data } = await request('bookingavailability', {
      branch_id: branchId, service_ids: serviceId, staff_id: staffId,
      ...(date ? { datetime: date } : {}),
    });
    const day = Data?.date;
    if (Data?.master_id !== staffId || !Array.isArray(Data.service_ids) ||
        Data.service_ids.length !== 1 || Data.service_ids[0] !== serviceId ||
        !Array.isArray(Data.slots) || (!isDate(day) && !(day === null && Data.slots.length === 0)) ||
        (date !== undefined && date !== day)) {
      throw new Error('MyDoc вернул окна для другого выбора или неверную дату.');
    }
    const clock = (value) => {
      const minutes = Math.floor(value / 60) % 1440;
      return String(Math.floor(minutes / 60)).padStart(2, '0') + ':' + String(minutes % 60).padStart(2, '0');
    };
    const dates = Data.available_dates ?? [];
    if (!Array.isArray(dates) || !dates.every(isDate)) throw new Error('MyDoc вернул неверные доступные дни.');
    return {
      branchId, serviceId, staffId, date: day, timeZone: 'Asia/Almaty',
      durationSeconds: doctor.durationSeconds,
      availableDates: [...new Set(dates)].sort(),
      windows: Data.slots.map((row) => {
        if (!Number.isInteger(row?.from) || !Number.isInteger(row?.to) || row.from < 0 ||
            row.to <= row.from || row.to > 86_400 ||
            row.from_time !== clock(row.from) || row.to_time !== clock(row.to)) {
          throw new Error('MyDoc вернул неверное окно.');
        }
        return { from: row.from_time, to: row.to_time, startSeconds: row.from, endSeconds: row.to };
      }),
    };
  }

  return {
    branches, onlineStaff, windows,
    async onlineServices(branchId) {
      if (!(await canRead(branchId))) return null;
      return cached('online:' + branchId, async () => {
        const { Data } = await request('bookingservices', { branch_id: branchId });
        if (!Array.isArray(Data?.services)) throw new Error('MyDoc не вернул онлайн-каталог.');
        const services = Data.services.map((row) => serviceSummary(row, branchId));
        if (new Set(services.map(({ id }) => id)).size !== services.length) {
          throw new Error('MyDoc вернул повторяющиеся онлайн-услуги.');
        }
        return services;
      }, 0);
    },
    async services(branchId) {
      if (!(await canRead(branchId))) return null;
      return cached(branchId, async () =>
        (await list('services', { branch_id: branchId })).map((row) => serviceSummary(row, branchId)));
    },
  };
}
