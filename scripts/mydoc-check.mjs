import { setTimeout as wait } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const usage = [
  'node scripts/mydoc-check.mjs branches',
  'node scripts/mydoc-check.mjs sources',
  'node scripts/mydoc-check.mjs catalog <branch-id> [service-id]',
  'node scripts/mydoc-check.mjs booking <branch-id> <service-id> <staff-id> [YYYY-MM-DD]',
  'node scripts/mydoc-check.mjs visit <branch-id> <visit-id>',
  'node scripts/mydoc-check.mjs exam <branch-id> <test-patient-id> <exam-id>',
].join('\n');

function id(value) {
  if (!/^[1-9]\d*$/.test(value ?? '') || !Number.isSafeInteger(Number(value))) {
    throw new Error('Ожидается положительный числовой ID.');
  }
  return Number(value);
}

function date(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value ?? '')) return false;
  const parsed = new Date(value);
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
}

function rows(value) {
  if (!Array.isArray(value) || value.some((item) => !item || typeof item !== 'object')) {
    throw new Error('API вернул неожиданный формат списка.');
  }
  return value;
}

function apiReader(env, fetcher, pause) {
  const token = env.MYDOC_API_TOKEN?.trim();
  if (!token || !env.MYDOC_API_BASE_URL) {
    throw new Error('Укажите MYDOC_API_BASE_URL и MYDOC_API_TOKEN для разрешённого стенда.');
  }

  let base;
  try {
    base = new URL(env.MYDOC_API_BASE_URL);
  } catch {
    throw new Error('Некорректный адрес стенда.');
  }
  if (base.protocol !== 'https:' || base.username || base.password || base.search || base.hash) {
    throw new Error('Нужен HTTPS-адрес API без учётных данных, query и fragment.');
  }
  if (!base.pathname.endsWith('/')) base.pathname += '/';

  let hasRequested = false;
  return async (path, params = {}) => {
    if (hasRequested) await pause(2_000);
    hasRequested = true;
    const url = new URL(path, base);
    url.search = new URLSearchParams(params).toString();
    let response;
    try {
      response = await fetcher(url, {
        headers: { Authorization: token, Accept: 'application/json' },
        redirect: 'error',
        signal: AbortSignal.timeout(12_000),
      });
    } catch {
      throw new Error('/' + path + ': нет ответа. Проверьте адрес стенда, сеть и перенаправления.');
    }
    if (!response.ok) {
      const hint = { 401: 'проверьте токен', 403: 'проверьте права на филиал', 404: 'проверьте адрес, ID и права', 429: 'превышен лимит запросов' }[response.status];
      throw new Error('/' + path + ': HTTP ' + response.status + (hint ? ' — ' + hint : ''));
    }

    let body;
    try {
      body = await response.json();
    } catch {
      throw new Error('/' + path + ': ответ не является JSON.');
    }
    if (body?.IsSuccess === false) {
      throw new Error('/' + path + ': API отклонил запрос (IsSuccess=false).');
    }
    if (body?.IsSuccess !== true || !Object.hasOwn(body, 'Data')) {
      throw new Error('/' + path + ': ответ не соответствует формату MyDoc.');
    }
    return body.Data;
  };
}

export async function run(args, { env = process.env, fetcher = fetch, pause = wait } = {}) {
  const [command, ...values] = args;
  if (!command || command === '--help') return usage;

  switch (command) {
    case 'branches': {
      if (values.length !== 0) throw new Error(usage);
      const read = apiReader(env, fetcher, pause);
      const branches = rows(await read('branches'));
      return { branchIds: branches.map((branch) => id(branch.id)) };
    }
    case 'sources': {
      if (values.length !== 0) throw new Error(usage);
      const read = apiReader(env, fetcher, pause);
      const sources = rows(await read('patientsources', { page: 1, limit: 100 }));
      return { firstPageSourceIds: sources.map((item) => id(item.id)) };
    }
    case 'catalog': {
      if (values.length < 1 || values.length > 2) throw new Error(usage);
      const [branchId, serviceId] = values.map(id);
      const read = apiReader(env, fetcher, pause);
      if (serviceId === undefined) {
        const catalog = await read('bookingservices', { branch_id: branchId });
        const services = rows(catalog?.services);
        if (services.some((service) => id(service.branch_id) !== branchId)) {
          throw new Error('Ответ содержит услугу из другого филиала.');
        }
        return { branchId, serviceIds: services.map((service) => id(service.id)) };
      }
      const staff = rows(await read('bookingstaff', { branch_id: branchId, service_ids: serviceId }));
      return { branchId, serviceId, staffIds: staff.map((person) => id(person.id)) };
    }
    case 'booking': {
      if (values.length < 3 || values.length > 4) throw new Error(usage);
      const [branchId, serviceId, staffId] = values.slice(0, 3).map(id);
      const day = values[3];
      if (day !== undefined && !date(day)) throw new Error('Ожидается дата YYYY-MM-DD.');
      const read = apiReader(env, fetcher, pause);
      const selection = { branch_id: branchId, service_ids: serviceId };
      const catalog = await read('bookingservices', selection);
      if (!rows(catalog?.services).some((service) =>
        Number(service.id) === serviceId && Number(service.branch_id) === branchId)) {
        throw new Error('Услуга недоступна для онлайн-записи в этом филиале.');
      }
      const staff = rows(await read('bookingstaff', selection));
      if (!staff.some((person) => Number(person.id) === staffId)) {
        throw new Error('Врач недоступен для выбранной услуги и филиала.');
      }
      const availability = await read('bookingavailability', {
        ...selection,
        staff_id: staffId,
        ...(day === undefined ? {} : { datetime: day }),
      });
      if (Number(availability?.master_id) !== staffId ||
          !Array.isArray(availability?.service_ids) ||
          !availability.service_ids.some((item) => Number(item) === serviceId) ||
          (availability.date !== null && !date(availability.date)) ||
          (day && availability.date !== day)) {
        throw new Error('Ответ со слотами не совпадает с запрошенными врачом, услугой или датой.');
      }
      const windows = rows(availability.slots).map(({ from_time, to_time }) => {
        if (![from_time, to_time].every((time) => typeof time === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time))) {
          throw new Error('Неожиданный формат времени в ответе API.');
        }
        return { from: from_time, to: to_time };
      });
      return { branchId, serviceId, staffId, date: availability.date, windows };
    }
    case 'visit': {
      if (values.length !== 2) throw new Error(usage);
      const [branchId, visitId] = values.map(id);
      const read = apiReader(env, fetcher, pause);
      const visits = rows(await read('journal', { branch_id: branchId, id: visitId }));
      if (visits.length !== 1 ||
          Number(visits[0].id) !== visitId || Number(visits[0].branch_id) !== branchId) {
        throw new Error('Журнал не подтвердил одну запись с указанными ID и филиалом.');
      }
      return { branchId, visitId, confirmedInJournal: true };
    }
    case 'exam': {
      if (values.length !== 3) throw new Error(usage);
      const [branchId, patientId, examId] = values.map(id);
      const read = apiReader(env, fetcher, pause);
      const exams = rows(await read('patient-seeing', {
        branch_id: branchId, patient_id: patientId, id: examId, status: 1,
      }));
      if (!exams.length) return { found: false };
      const [exam] = exams;
      if (exams.length !== 1 || exam.id !== examId || exam.branch_id !== branchId ||
          exam.patient_id !== patientId || exam.status !== 1) {
        throw new Error('Ответ осмотра вышел за рамки подготовленной тестовой карты.');
      }
      const hasDetails = Array.isArray(exam.details);
      return { found: true, status: 1, hasDetails, detailCount: hasDetails ? exam.details.length : 0 };
    }
    default:
      throw new Error(usage);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const result = await run(process.argv.slice(2));
    console.log(typeof result === 'string' ? result : JSON.stringify(result, null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
