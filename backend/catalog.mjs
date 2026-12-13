import { setTimeout as wait } from 'node:timers/promises';

const pageLimit = 100;
const fullListPageLimit = 20;

export class MyDocHttpError extends Error {
  constructor(status) {
    super('MyDoc HTTP ' + status);
    this.status = status;
  }
}

export class CatalogPageChangedError extends Error {}

export function createMyDocRequest({ token, baseUrl, fetcher = fetch, pause = wait, now = () => performance.now() }) {
  const base = new URL(baseUrl);
  if (base.protocol !== 'https:' || base.username || base.password || base.search || base.hash || !token?.trim()) {
    throw new Error('Укажите HTTPS-адрес MyDoc и токен в серверном окружении.');
  }
  if (!base.pathname.endsWith('/')) base.pathname += '/';

  let queue = Promise.resolve();
  let lastRequest = -Infinity;
  const reads = new Map();

  return function request(path, params, { body, method = body === undefined ? 'GET' : 'POST', acceptRejection = false } = {}) {
    const url = new URL(path, base);
    if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname) || url.username || url.password ||
        !['GET', 'POST', 'PATCH', 'DELETE'].includes(method) ||
        ((method === 'GET' || method === 'DELETE') !== (body === undefined))) {
      return Promise.reject(new Error('Недопустимый запрос к MyDoc.'));
    }
    url.search = new URLSearchParams(params).toString();
    const sorted = new URLSearchParams(url.search);
    sorted.sort();
    const key = method === 'GET' ? JSON.stringify([url.pathname, sorted.toString(), acceptRejection]) : undefined;
    if (key) {
      const existing = reads.get(key);
      if (existing) return existing;
    } else {
      // Reads queued after a write must observe that write, not join an older read.
      reads.clear();
    }
    const task = queue.then(async () => {
      const delay = 2_000 - (now() - lastRequest);
      if (delay > 0) await pause(Math.ceil(delay));
      lastRequest = now();
      const response = await fetcher(url, {
        method,
        headers: {
          Authorization: token.trim(), Accept: 'application/json',
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        redirect: 'error',
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) throw new MyDocHttpError(response.status);
      const result = await response.json();
      if (result?.IsSuccess !== true && !(acceptRejection && result?.IsSuccess === false)) {
        throw new Error('MyDoc отклонил запрос или вернул неверный формат.');
      }
      return result;
    });
    queue = task.catch(() => {});
    if (key) {
      reads.set(key, task);
      const remove = () => { if (reads.get(key) === task) reads.delete(key); };
      void task.then(remove, remove);
    }
    return task;
  };
}

export function isDate(day) {
  const timestamp = typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) ? Date.parse(day) : NaN;
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === day;
}

export function myDocPrice(value) {
  if (typeof value === 'string' && /^\d+(?:\.\d+)?$/.test(value.trim())) value = Number(value);
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= Number.MAX_SAFE_INTEGER / 100
    ? value : undefined;
}

export function createCatalog(options) {
  const upstream = options.request ?? createMyDocRequest(options);
  const now = options.now ?? (() => performance.now());
  const cache = new Map();
  let lastAccessError;
  let accessGeneration = 0;

  async function request(path, params) {
    try {
      return await upstream(path, params);
    } catch (error) {
      if (error instanceof MyDocHttpError && [401, 403, 404].includes(error.status)) {
        lastAccessError = error;
        accessGeneration += 1;
        cache.clear();
      }
      throw error;
    }
  }

  async function listPage(path, params, page) {
    const { Data: records, Pagination } = await request(path, { ...params, page, limit: pageLimit });
    const { TotalPages: totalPages, TotalCount: totalCount, Page: reportedPage, Limit: limit } = Pagination ?? {};
    if (!Number.isSafeInteger(totalCount) || totalCount < 0 ||
        !Number.isSafeInteger(limit) || limit < 1 || limit > pageLimit ||
        (totalPages !== Math.ceil(totalCount / limit) && !(totalCount === 0 && totalPages === 1))) {
      throw new Error('MyDoc вернул неверную пагинацию каталога.');
    }
    if (page > Math.max(1, totalPages)) {
      throw new CatalogPageChangedError('Страница каталога больше недоступна.');
    }
    const expectedCount = Math.min(limit, totalCount - (page - 1) * limit);
    if (reportedPage !== page || !Array.isArray(records) || records.length !== expectedCount) {
      throw new Error('MyDoc вернул другую страницу каталога или неверное число строк.');
    }
    const ids = new Set();
    for (const row of records) {
      if (!Number.isSafeInteger(row?.id) || row.id <= 0 || typeof row.name !== 'string' ||
          !row.name.trim() || ids.has(row.id)) {
        throw new Error('MyDoc вернул неверные строки каталога.');
      }
      ids.add(row.id);
    }
    return { records, limit, pagination: { page, totalPages, totalCount } };
  }

  async function list(path, params = {}) {
    const first = await listPage(path, params, 1);
    const { totalPages, totalCount } = first.pagination;
    if (totalPages > fullListPageLimit) throw new Error('Каталог превысил лимит страниц.');

    const records = [...first.records];
    const ids = new Set(records.map(({ id }) => id));
    for (let page = 2; page <= totalPages; page++) {
      const next = await listPage(path, params, page);
      if (next.pagination.totalPages !== totalPages || next.pagination.totalCount !== totalCount ||
          next.limit !== first.limit || next.records.some(({ id }) => ids.has(id))) {
        throw new CatalogPageChangedError('Каталог изменился между страницами.');
      }
      for (const row of next.records) {
        ids.add(row.id);
        records.push(row);
      }
    }
    return records;
  }

  function cached(key, load, lifetime = 30_000) {
    const previous = cache.get(key);
    if (previous && (previous.expires === undefined || previous.expires > now())) return previous.result;
    const generation = accessGeneration;
    const entry = { result: load().then((data) => {
      if (generation !== accessGeneration) throw lastAccessError;
      if (cache.get(key) === entry) {
        if (lifetime === 0) cache.delete(key);
        else entry.expires = now() + lifetime;
      }
      return data;
    }).catch((error) => {
      if (cache.get(key) === entry) cache.delete(key);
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
    const cost = myDocPrice(row.cost);
    const minCost = myDocPrice(row.minCost);
    const maxCost = myDocPrice(row.maxCost);
    const validRange = minCost === undefined || maxCost === undefined || minCost <= maxCost;
    return { id: row.id, name: row.name, branchId, cost,
      ...(validRange ? { minCost, maxCost } : {}) };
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
        return { id: row.id, name: row.fullname, branchId, durationSeconds: duration, cost: myDocPrice(row.cost) };
      });
    }, 0);
  }

  function windows(branchId, serviceId, staffId, date) {
    return cached('windows:' + [branchId, serviceId, staffId, date].join(':'), async () => {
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
          (day !== null && date !== undefined && date !== day)) {
        throw new Error('MyDoc вернул окна для другого выбора или неверную дату.');
      }
      const clock = (value) => {
        const minutes = Math.floor(value / 60) % 1440;
        return String(Math.floor(minutes / 60)).padStart(2, '0') + ':' + String(minutes % 60).padStart(2, '0');
      };
      const dates = Data.available_dates ?? [];
      if (!Array.isArray(dates) || !dates.every(isDate) || (day === null && dates.length !== 0)) {
        throw new Error('MyDoc вернул неверные доступные дни.');
      }
      let duration = null;
      if (Data.slots.length > 0) {
        const { Data: services } = await request('services', { branch_id: branchId, id: serviceId });
        if (!Array.isArray(services) || services.length !== 1 ||
            services[0]?.id !== serviceId || services[0]?.branch_id !== branchId) {
          throw new Error('MyDoc не подтвердил выбранную услугу.');
        }
        duration = services[0].duration ?? null;
        if (duration !== null && (!Number.isSafeInteger(duration) || duration <= 0 || duration > 86_400)) {
          throw new Error('MyDoc вернул неверную длительность услуги.');
        }
      }
      return {
        branchId, serviceId, staffId, date: day, timeZone: 'Asia/Almaty',
        durationSeconds: duration,
        cost: doctor.cost,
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
    }, 0);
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
      return cached('services:' + branchId, async () =>
        (await list('services', { branch_id: branchId })).map((row) => serviceSummary(row, branchId)));
    },
    async servicePage(branchId, page) {
      if (!(await canRead(branchId))) return null;
      return cached('services:' + branchId + ':' + page, async () => {
        const { records, pagination } = await listPage('services', { branch_id: branchId }, page);
        return { services: records.map((row) => serviceSummary(row, branchId)), pagination };
      }, 0);
    },
  };
}
