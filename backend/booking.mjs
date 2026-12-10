import { createCatalog, createMyDocRequest, isDate } from './catalog.mjs';

const id = (value) => Number.isSafeInteger(value) && value > 0;

function seconds(time) {
  if (typeof time !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 3600 + minutes * 60;
}

function parseSelection(input) {
  if (!input || ![input.branchId, input.serviceId, input.staffId].every(id) ||
      !isDate(input.day) || seconds(input.time) === null) return null;
  const { branchId, serviceId, staffId, day, time } = input;
  return { branchId, serviceId, staffId, day, time };
}

function fits(availability, time) {
  const start = seconds(time);
  const duration = availability?.durationSeconds;
  return id(duration) && availability.windows.some(({ startSeconds, endSeconds }) =>
    start >= startSeconds && start + duration <= endSeconds);
}

function journalMatches(row, expected) {
  const start = Date.parse(expected.day + 'T' + expected.time + ':00+05:00') / 1000;
  if (!id(row?.id) || row.branch_id !== expected.branch_id || row.patient_id !== expected.cl_id ||
      row.master_id !== expected.master_id || row.rec_status !== 1 || row.timefrom !== start ||
      !Array.isArray(row.details)) return false;
  const active = row.details.filter((item) => item?.detail_status === 1);
  return active.length === 1 && String(active[0].service_id) === expected.service_ids;
}

function rejection(error) {
  if (typeof error !== 'string') return 'unknown';
  if (/время уже занято|нет подходящего окна|услуг[аи]? недоступн/i.test(error)) return 'conflict';
  if (/нет доступа к онлайн-записи|пациент в чёрном списке|не найден или нет прав/i.test(error)) return 'rejected';
  return 'unknown';
}

// Keep this server-side and behind a verified MyDoc session. The public catalog server
// deliberately never imports or exposes this write path.
export function createBooking(options) {
  if (typeof options.authorize !== 'function') throw new Error('Для записи нужен подтверждённый контракт сессии MyDoc.');
  const request = options.request ?? createMyDocRequest(options);
  const catalog = createCatalog({ request });
  const attempts = new Map();
  const pendingByPatient = new Map();

  async function context(session, input) {
    const selection = parseSelection(input);
    if (!selection) return { outcome: { status: 'invalid' } };
    const actor = await options.authorize(session, selection.branchId);
    if (actor?.role !== 'patient' || ![actor.patientId, actor.countryId, actor.sourceId].every(id) ||
        !actor.branchIds?.includes(selection.branchId)) return { outcome: { status: 'forbidden' } };

    const { branchId, serviceId, staffId, day, time } = selection;
    const body = { branch_id: branchId, master_id: staffId, service_ids: String(serviceId),
      day, time_from: time, country_id: actor.countryId, source: actor.sourceId, cl_id: actor.patientId };
    return { selection, body, key: JSON.stringify([actor.patientId, branchId, serviceId, staffId, day, time]) };
  }

  async function checkJournal(entry) {
    const body = entry.body;
    try {
      const result = await request('journal', {
        branch_id: body.branch_id, patient_id: body.cl_id, master_id: body.master_id,
        day: body.day, rec_status: 1, ...(entry.receiptId ? { id: entry.receiptId } : {}),
      });
      if (!Array.isArray(result.Data) || result.Pagination?.HasMore !== false) return { status: 'unknown' };
      const matches = result.Data.filter((row) => journalMatches(row, { ...body, time: body.time_from }));
      if (matches.length !== 1) return { status: 'unknown' };
      if (!entry.receiptId) return { status: 'unknown', candidateId: matches[0].id };
      if (result.Data.length === 1 && matches[0].id === entry.receiptId) {
        return { status: 'confirmed', appointmentId: entry.receiptId };
      }
    } catch {
      // A failed read does not say whether a prior write was received.
    }
    return { status: 'unknown' };
  }

  async function submit(entry, selection) {
    const { branchId, serviceId, staffId, day, time } = selection;
    let availability;
    try {
      availability = await catalog.windows(branchId, serviceId, staffId, day);
    } catch {
      return { status: 'unavailable' };
    }
    if (!availability || availability.date !== day) return { status: 'conflict' };
    if (!id(availability.durationSeconds)) return { status: 'duration_unavailable' };
    if (!fits(availability, time)) return { status: 'conflict' };

    let result;
    try {
      result = await request('appointments', {}, { body: entry.body, acceptRejection: true });
    } catch {
      return { status: 'unknown' };
    }
    if (result.IsSuccess === false) return { status: rejection(result.Error) };
    const receipt = result.Data;
    if (id(receipt?.id) && receipt.patient_id === entry.body.cl_id &&
        receipt.master_id === staffId && receipt.day === day && receipt.time_from === time) {
      entry.receiptId = receipt.id;
      return checkJournal(entry);
    }
    return { status: 'unknown' };
  }

  return {
    async confirm(session, input) {
      const { outcome, selection, body, key } = await context(session, input);
      if (outcome) return outcome;
      const existing = attempts.get(key);
      if (existing) return existing.result;
      if (pendingByPatient.has(body.cl_id)) return { status: 'pending_review' };
      const entry = { body };
      pendingByPatient.set(body.cl_id, key);
      entry.result = submit(entry, selection).then((result) => {
        if (result.status === 'unavailable' || result.status === 'duration_unavailable') attempts.delete(key);
        if (result.status !== 'unknown') pendingByPatient.delete(body.cl_id);
        return result;
      });
      attempts.set(key, entry);
      return entry.result;
    },
    async reconcile(session, input) {
      const { outcome, key } = await context(session, input);
      if (outcome) return outcome;
      const entry = attempts.get(key);
      if (!entry) return { status: 'no_attempt' };
      if ((await entry.result).status !== 'unknown') return entry.result;
      const result = await checkJournal(entry);
      const latest = await entry.result;
      if (latest.status === 'confirmed') return latest;
      entry.result = Promise.resolve(result);
      if (result.status === 'confirmed') pendingByPatient.delete(entry.body.cl_id);
      return result;
    },
  };
}
