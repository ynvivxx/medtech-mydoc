import { createHash } from 'node:crypto';
import { createCatalog, createMyDocRequest, isDate, myDocPrice } from './catalog.mjs';

const id = (value) => Number.isSafeInteger(value) && value > 0;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const digest = (fields) => createHash('sha256').update(JSON.stringify(fields)).digest('hex');
const unknown = Object.freeze({ status: 'unknown' });

function seconds(time) {
  if (typeof time !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 3600 + minutes * 60;
}

function parseSelection(input) {
  if (!input || ![input.branchId, input.serviceId, input.staffId].every(id) ||
      !isDate(input.day) || seconds(input.time) === null ||
      typeof input.attemptId !== 'string' || !uuid.test(input.attemptId)) return null;
  const { attemptId, branchId, serviceId, staffId, day, time, quotedCost } = input;
  if (quotedCost != null && (typeof quotedCost !== 'number' || myDocPrice(quotedCost) === undefined)) return null;
  return { attemptId, branchId, serviceId, staffId, day, time, quotedCost };
}

const samePatient = (row, body) => row?.branch_id === body.branch_id && row.patient_id === body.cl_id;

export function journalMatches(row, body, duration) {
  const midnight = Date.parse(body.day + 'T00:00:00+05:00') / 1000;
  const offset = seconds(body.time_from);
  const end = offset + duration;
  const localDay = row?.day === midnight || row?.day === body.day;
  if (!Number.isFinite(midnight) || offset === null || !id(duration) || end > 86_400 ||
      (row?.day !== undefined && !localDay)) return false;
  // The live journal uses seconds within a local day; published examples use Unix seconds.
  const relative = localDay && row?.timefrom === offset && row?.timeto === end;
  const absolute = row?.timefrom === midnight + offset && row?.timeto === midnight + end;
  if (!samePatient(row, body) || !id(row.id) || row.master_id !== body.master_id ||
      row.rec_status !== 1 || (!relative && !absolute) ||
      !Array.isArray(row.details)) return false;
  const active = row.details.filter((item) => item?.detail_status === 1);
  return active.length === 1 && String(active[0].service_id) === body.service_ids && active[0].duration === duration;
}

export function completeJournal(result) {
  return result?.IsSuccess === true && Array.isArray(result.Data) && result.Pagination?.HasMore === false &&
    result.Pagination.TotalCount === result.Data.length;
}

function rejection(result) {
  if (result?.IsSuccess !== false || result.Data !== null || typeof result.Error !== 'string') return null;
  switch (result.Error) {
    case 'Выбранное время уже занято. Выберите другое.':
    case 'Выбранное время недоступно (нет подходящего окна).':
    case 'Одна или несколько услуг недоступны для выбранного мастера/филиала.':
      return { status: 'conflict' };
    case 'Пациент в чёрном списке.':
    case 'У пациента нет доступа к онлайн-записи. Обратитесь к администратору.':
      return { status: 'rejected' };
    default:
      return /^Пациент с ID \[\d+\] не найден или нет прав на его просмотр\.$/.test(result.Error)
        ? { status: 'rejected' } : null;
  }
}

// Keep this server-side and behind a verified MyDoc session.
export function createBooking(options) {
  if (typeof options.authorize !== 'function') throw new Error('Для записи нужен подтверждённый контракт сессии MyDoc.');
  const { attempts } = options;
  if (!['find', 'hasPendingInDay', 'reserve', 'release', 'saveReceipt', 'markConfirmed', 'markCancelled']
    .every((method) => typeof attempts?.[method] === 'function')) {
    throw new Error('Для записи необходимо постоянное хранилище попыток с атомарным резервированием.');
  }
  const request = options.request ?? createMyDocRequest(options);
  const catalog = createCatalog({ request });
  const inFlight = new Map();

  async function context(session, input) {
    const selection = parseSelection(input);
    if (!selection) return { outcome: { status: 'invalid' } };
    let actor;
    try {
      actor = await options.authorize(session, selection.branchId, selection);
    } catch {
      return { outcome: { status: 'unavailable' } };
    }
    if (actor?.role !== 'patient' || ![actor.patientId, actor.countryId, actor.sourceId].every(id) ||
        !Array.isArray(actor.branchIds) ||
        !actor.branchIds.includes(selection.branchId)) return { outcome: { status: 'forbidden' } };

    const { attemptId, branchId, serviceId, staffId, day, time } = selection;
    const body = { branch_id: branchId, master_id: staffId, service_ids: String(serviceId),
      day, time_from: time, country_id: actor.countryId, source: actor.sourceId, cl_id: actor.patientId };
    return {
      selection,
      body,
      attemptKey: digest([actor.patientId, attemptId.toLowerCase()]),
      selectionKey: digest([actor.patientId, branchId, serviceId, staffId, day, time]),
      scopeKey: digest([actor.patientId, branchId, day]),
    };
  }

  async function checkJournal({ body, selectionKey }, entry, includeVisit = false) {
    if (entry.selectionKey !== selectionKey) return { status: 'invalid' };
    const appointmentId = entry.receiptId;
    if (entry.cancelled) return { status: 'cancelled', appointmentId };
    try {
      const scope = { branch_id: body.branch_id, patient_id: body.cl_id };
      if (!appointmentId) {
        const result = await request('journal', {
          ...scope, master_id: body.master_id, day: body.day, rec_status: 1,
        });
        if (!completeJournal(result)) return unknown;
        const matches = result.Data.filter((row) => journalMatches(row, body, entry.duration));
        return matches.length === 1 ? { status: 'unknown', candidateId: matches[0].id } : unknown;
      }

      const byId = { ...scope, id: appointmentId };
      let result = await request('journal', byId);
      if (completeJournal(result) && result.Data.length === 0) {
        result = await request('journal', { ...byId, rec_status: 0 });
      }
      if (!completeJournal(result) || result.Data.length !== 1) return unknown;
      const [row] = result.Data;
      if (!samePatient(row, body) || row.id !== appointmentId) return unknown;
      if (row.rec_status === 0) {
        attempts.markCancelled(entry.attemptKey);
        return { status: 'cancelled', appointmentId };
      }
      if (entry.receiptMatches && journalMatches(row, body, entry.duration) &&
          attempts.markConfirmed(entry.attemptKey)) {
        if (!includeVisit) return { status: 'confirmed', appointmentId };
        return { status: 'confirmed', appointmentId, duration: entry.duration,
          journalStatus: [1, 2, 3, 4, 5].includes(row.status) ? row.status : undefined,
          journalCost: myDocPrice(row.details.find(({ detail_status }) => detail_status === 1)?.cost) };
      }
    } catch {
      // A failed read does not say whether a prior write was received.
    }
    return unknown;
  }

  async function repeatExisting(selectionContext, entry) {
    if (entry.attemptKey === selectionContext.attemptKey) return checkJournal(selectionContext, entry);
    // A fresh confirmation can replace a prior selection only after its cancellation is known.
    if (entry.receiptId && (await checkJournal(selectionContext, entry)).status === 'cancelled') return null;
    return { status: 'pending_review' };
  }

  async function submit(selectionContext) {
    const { selection, body, attemptKey } = selectionContext;
    const { branchId, serviceId, staffId, day, time } = selection;
    let duration;
    try {
      const existing = attempts.find(selectionContext);
      const repeated = existing && await repeatExisting(selectionContext, existing);
      if (repeated) return repeated;
      const availability = await catalog.windows(branchId, serviceId, staffId, day);
      if (!availability || availability.date !== day || availability.windows.length === 0) return { status: 'conflict' };
      duration = availability.durationSeconds;
      if (!id(duration)) return { status: 'duration_unavailable' };
      const start = seconds(time);
      const end = start + duration;
      if (!availability.windows.some(({ startSeconds, endSeconds }) => start >= startSeconds && end <= endSeconds)) {
        return { status: 'conflict' };
      }
      if (selection.quotedCost !== undefined && selection.quotedCost !== (availability.cost ?? null)) {
        return { status: 'price_changed' };
      }
      const reservation = attempts.reserve({ ...selectionContext, start, end });
      if (reservation.existing) {
        return await repeatExisting(selectionContext, reservation.existing) ?? { status: 'pending_review' };
      }
      if (!reservation.reserved) return { status: 'pending_review' };
      if (options.beforeWrite) {
        const status = await options.beforeWrite(body, duration).catch(() => 'unavailable');
        if (status) {
          attempts.release(attemptKey);
          return { status };
        }
      }
    } catch {
      return { status: 'unavailable' };
    }

    try {
      const result = await request('appointments', {}, { body, acceptRejection: true });
      const failure = rejection(result);
      if (failure) {
        attempts.release(attemptKey);
        return failure;
      }
      const receipt = result?.Data;
      if (result?.IsSuccess !== true || !id(receipt?.id) || receipt.patient_id !== body.cl_id ||
          receipt.master_id !== staffId || receipt.day !== day || receipt.time_from !== time) return unknown;

      // The receipt gives HH:MM. The journal then has to verify the exact second.
      const expectedEnd = Math.floor((seconds(time) + duration) / 60) * 60 % 86_400;
      const matches = receipt.duration === duration && seconds(receipt.time_to) === expectedEnd;
      attempts.saveReceipt(attemptKey, receipt.id, matches);
      return checkJournal(selectionContext, {
        attemptKey, selectionKey: selectionContext.selectionKey, receiptId: receipt.id,
        receiptMatches: matches, duration,
      });
    } catch {
      return unknown;
    }
  }

  return {
    async confirm(session, input) {
      const selectionContext = await context(session, input);
      const { outcome, attemptKey, selectionKey } = selectionContext;
      if (outcome) return outcome;
      if (options.requireQuote && selectionContext.selection.quotedCost === undefined) return { status: 'invalid' };
      const existing = inFlight.get(attemptKey);
      if (existing) return existing.selectionKey === selectionKey ? existing.result : { status: 'invalid' };
      const result = submit(selectionContext).finally(() => inFlight.delete(attemptKey));
      inFlight.set(attemptKey, { selectionKey, result });
      return result;
    },
    async reconcile(session, input, { includeVisit = false } = {}) {
      const selectionContext = await context(session, input);
      const { outcome, attemptKey } = selectionContext;
      if (outcome) return outcome;
      try {
        await inFlight.get(attemptKey)?.result;
        const entry = attempts.find(selectionContext);
        if (entry) return checkJournal(selectionContext, entry, includeVisit);
        // Without a receipt, a different selection in this clinic/day cannot safely
        // be attributed to this request or treated as proof that no prior write exists.
        return attempts.hasPendingInDay(selectionContext.scopeKey)
          ? { status: 'pending_review' } : { status: 'no_attempt' };
      } catch {
        return { status: 'unavailable' };
      }
    },
  };
}
