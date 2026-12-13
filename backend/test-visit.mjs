import { createHash, timingSafeEqual } from 'node:crypto';
import { isAbsolute } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { parseDemoProtocol } from '../frontend/mobile/demo.ts';
import { completeJournal, journalMatches } from './booking.mjs';
import { isDate, myDocPrice } from './catalog.mjs';
import { openTestBooking } from './test-booking.mjs';

const path = '/api/booking/test-visit';
const protocolPath = path + '/protocol';
const schedulePath = path + '/schedule';
const contextPath = path + '/context';
const paymentsPath = path + '/payments';
const checkPath = paymentsPath + '/check';
const digest = (value) => createHash('sha256').update(value).digest();
const validCode = /^[A-Za-z0-9_-]{43}$/;
const validId = (value) => Number.isSafeInteger(value) && value > 0;

export function configureTestVisit(request, env, options) {
  if (!request || !env.MYDOC_TEST_VISIT) throw new Error('Test mode requires a provisioned synthetic visit');
  const protocols = env.MYDOC_TEST_VISIT_PROTOCOL_DB ? openTestVisitProtocols(env.MYDOC_TEST_VISIT_PROTOCOL_DB) : undefined;
  let booking;
  const close = () => { booking?.close(); protocols?.close(); };
  try {
    const visit = { ...JSON.parse(env.MYDOC_TEST_VISIT), code: env.MYDOC_TEST_VISIT_CODE,
      doctorCode: env.MYDOC_TEST_VISIT_DOCTOR_CODE, protocols,
      additional: env.MYDOC_TEST_VISIT_ADDITIONAL ? JSON.parse(env.MYDOC_TEST_VISIT_ADDITIONAL) : [] };
    if (env.MYDOC_TEST_BOOKING) {
      booking = openTestBooking(request, visit, { ...JSON.parse(env.MYDOC_TEST_BOOKING),
        code: env.MYDOC_TEST_BOOKING_CODE, file: env.MYDOC_TEST_BOOKING_DB }, options);
    }
    return { testVisit: createTestVisit(request, { ...visit, booking }), booking: booking?.http, close };
  } catch (error) {
    close();
    throw error;
  }
}

export function openTestVisitProtocols(file) {
  if (!isAbsolute(file)) throw new Error('Use an absolute path for test visit protocols');
  const db = new DatabaseSync(file);
  try {
    db.exec(`PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS test_visit_protocols (branch_id INTEGER, visit_id INTEGER, patient_id INTEGER,
        fields TEXT NOT NULL, revision INTEGER NOT NULL, PRIMARY KEY (branch_id, visit_id, patient_id)) STRICT;`);
  } catch (error) {
    db.close();
    throw error;
  }
  const find = db.prepare('SELECT fields, revision FROM test_visit_protocols WHERE branch_id=? AND visit_id=? AND patient_id=?');
  const insert = db.prepare('INSERT OR IGNORE INTO test_visit_protocols VALUES (?, ?, ?, ?, 1)');
  const update = db.prepare(`UPDATE test_visit_protocols SET fields=?, revision=revision+1
    WHERE branch_id=? AND visit_id=? AND patient_id=? AND revision=?`);
  return {
    read(key) {
      const row = find.get(...key);
      return row ? { fields: JSON.parse(row.fields), revision: row.revision } : { fields: null, revision: 0 };
    },
    save(key, fields, revision) {
      const encoded = JSON.stringify(fields);
      if (find.get(...key)?.fields === encoded) return true;
      const result = revision === 0 ? insert.run(...key, encoded) : update.run(encoded, ...key, revision);
      return !!result.changes || find.get(...key)?.fields === encoded;
    },
    close: () => db.close(),
  };
}

async function readProtocol(req) {
  let length = 0;
  const chunks = [];
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    length += chunk.length;
    if (length > 32_768) {
      req.resume();
      return null;
    }
    chunks.push(chunk);
  }
  const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  const fields = parseDemoProtocol(value?.fields);
  if (!fields || !Number.isSafeInteger(value.revision) || value.revision < 0) return null;
  return { fields, revision: value.revision };
}

// The operator provisions already created synthetic visits for the same card and branch.
export function createTestVisit(request, { code, doctorCode, protocols, booking, appointmentId, patientId, branchId, staffId,
  serviceId, day, time, duration, additional = [] }) {
  if (!validCode.test(code ?? '') || ![patientId, branchId, staffId].every(validId) ||
    !Array.isArray(additional) || additional.length > 3 ||
    ((doctorCode !== undefined || protocols) && (!validCode.test(doctorCode ?? '') || doctorCode === code || !protocols))) {
    throw new Error('Invalid test visit configuration');
  }
  const proof = digest(code);
  const doctorProof = doctorCode ? digest(doctorCode) : null;
  const visits = new Map();
  for (const visit of [{ appointmentId, serviceId, staffId, day, time, duration }, ...additional]) {
    const assignedStaff = visit?.staffId === undefined ? staffId : visit.staffId;
    if (!visit || ![visit.appointmentId, visit.serviceId, visit.duration].every(validId) ||
        !validId(assignedStaff) || visits.has(visit.appointmentId) || !isDate(visit.day) || visit.duration > 86_400 ||
        !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(visit.time ?? '')) throw new Error('Invalid synthetic visit selection');
    const { appointmentId, serviceId, day, time, duration } = visit;
    visits.set(appointmentId, { appointmentId, branchId, serviceId, staffId: assignedStaff, day, time, duration });
  }
  async function confirmVisit(visit) {
    const result = await request('journal', { id: visit.appointmentId, branch_id: branchId, patient_id: patientId });
    const row = result?.Data?.[0];
    if (!completeJournal(result) || result.Data.length !== 1 || row?.id !== visit.appointmentId ||
      !journalMatches(row, { branch_id: branchId, cl_id: patientId, master_id: visit.staffId,
        service_ids: String(visit.serviceId), day: visit.day, time_from: visit.time }, visit.duration)) return null;
    return { ...visit, journalStatus: [1, 2, 3, 4, 5].includes(row.status) ? row.status : undefined,
      journalCost: myDocPrice(row.details.find(({ detail_status }) => detail_status === 1)?.cost) };
  }

  const protocolKey = (visit) => [branchId, visit.appointmentId, patientId];

  async function confirmedBooking(role) {
    if (!booking || (role === 'doctor' && booking.staffId !== staffId)) return { unavailable: false };
    const result = await booking.confirmedVisit();
    if (result.visit && result.visit.branchId !== branchId) return { unavailable: true };
    return result;
  }

  async function readSchedule(role, json) {
    const allowed = [...visits.values()].filter((visit) => role === 'patient' || visit.staffId === staffId);
    const [results, { visit: created, unavailable: creationUnknown }] = await Promise.all([
      Promise.allSettled(allowed.map(confirmVisit)), confirmedBooking(role),
    ]);
    const confirmed = results.flatMap((result) => result.status === 'fulfilled' && result.value ? [result.value] : []);
    const unavailable = allowed.length - confirmed.length + Number(creationUnknown);
    if (created && !visits.has(created.appointmentId)) confirmed.push(created);
    confirmed.sort((a, b) => a.day.localeCompare(b.day) || a.time.localeCompare(b.time) || a.appointmentId - b.appointmentId);
    return json(200, { visits: confirmed.map((visit) => ({ ...visit,
      hasLocalProtocol: !!protocols?.read(protocolKey(visit)).fields })), unavailable });
  }

  async function readContext(visit, json) {
    const midnight = Date.parse(visit.day + 'T00:00:00+05:00') / 1000;
    const [card, worktime] = await Promise.allSettled([
      request('patients', { id: patientId, branch_id: branchId, limit: 2 }),
      request('worktime', { branch_id: branchId, doc_id: visit.staffId, day: midnight, page: 1, limit: 20 }),
    ]);
    const cardConfirmed = card.status === 'fulfilled' && completeJournal(card.value) && card.value.Data.length === 1 &&
      card.value.Data[0]?.id === patientId && card.value.Data[0].branch_id === branchId;
    const windows = worktime.status === 'fulfilled' ? doctorWorktime(worktime.value, { branchId, staffId: visit.staffId, midnight }) : null;
    return json(200, { cardConfirmed, windows });
  }

  async function paymentRows(record_id, paymentId) {
    const result = await request('journalpayments', { branch_id: branchId, client_id: patientId, record_id, status: 1,
      ...(paymentId ? { id: paymentId } : {}) });
    if (!completeJournal(result) || (paymentId && result.Data.length > 1) || result.Data.some((row) =>
      row?.branch_id !== branchId || row.client_id !== patientId || row.record_id !== record_id ||
      row.status !== 1 || !validId(row.id) || (paymentId && row.id !== paymentId))) {
      throw new Error('Payment scope cannot be verified');
    }
    return result.Data;
  }

  async function readPayments(json) {
    const { visit: created, unavailable } = await confirmedBooking('patient');
    if (unavailable) throw new Error('Payment scope cannot be verified');
    const ids = new Set(visits.keys());
    if (created) ids.add(created.appointmentId);
    const rows = (await Promise.all([...ids].map((id) => paymentRows(id)))).flat();
    if (new Set(rows.map(({ id }) => id)).size !== rows.length) throw new Error('Duplicate payment');
    return json(200, { payments: rows.map((row) => ({
      id: row.id, appointmentId: row.record_id, amount: myDocPrice(row.money),
      operation: row.operation_type === 'income' || row.operation_type === 'refund' ? row.operation_type : undefined,
      hasCheck: validId(row.check_id),
    })) });
  }

  async function readCheck(query, json) {
    const visitId = Number(query.get('appointmentId'));
    const paymentId = Number(query.get('paymentId'));
    if (query.size !== 2 || ![visitId, paymentId].every(validId) ||
        query.get('appointmentId') !== String(visitId) || query.get('paymentId') !== String(paymentId) ||
        (!visits.has(visitId) && (await confirmedBooking('patient')).visit?.appointmentId !== visitId)) {
      return json(403, { status: 'forbidden' });
    }
    const [payment] = await paymentRows(visitId, paymentId);
    if (!validId(payment?.check_id)) return json(200, { check: null });
    const result = await request('paymentchecks', {
      id: payment.check_id, branch_id: branchId, patient_id: patientId, status: 1, page: 1, limit: 2,
    });
    const rows = result?.Data;
    const pagination = result?.Pagination;
    if (result?.IsSuccess !== true || !Array.isArray(rows) || rows.length > 1 ||
        pagination?.Page !== 1 || pagination.TotalCount !== rows.length ||
        (rows.length ? pagination.TotalPages !== 1 : ![0, 1].includes(pagination.TotalPages))) {
      throw new Error('Check scope cannot be verified');
    }
    if (!rows.length) return json(200, { check: null });
    const [check] = rows;
    if (check?.id !== payment.check_id || check.branch_id !== branchId ||
        check.patient_id !== patientId || check.status !== 1) throw new Error('Check scope cannot be verified');
    return json(200, { check: { id: check.id, number: typeof check.number === 'string' ? check.number : undefined,
      amount: myDocPrice(check.money) } });
  }

  return {
    matches: (url) => [path, protocolPath, schedulePath, contextPath, paymentsPath, checkPath].includes(url),
    async handle(req, url, json) {
      const writing = url === protocolPath;
      if (req.method !== (writing ? 'POST' : 'GET')) return json(405, { status: 'unavailable' });
      const access = /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(req.headers.authorization ?? '')?.[1];
      if (!access) return json(401, { status: 'forbidden' });
      const hash = digest(access);
      const bookingAccess = booking?.matchesCode(access);
      const role = bookingAccess || timingSafeEqual(proof, hash) ? 'patient' :
        doctorProof && timingSafeEqual(doctorProof, hash) ? 'doctor' : null;
      if (!role) return json(401, { status: 'forbidden' });
      if ((writing || url === contextPath) && role !== 'doctor') return json(403, { status: 'forbidden' });
      const query = new URLSearchParams(req.url?.split('?', 2)[1]);
      if (url === paymentsPath) {
        if (role !== 'patient' || query.size) return json(403, { status: 'forbidden' });
        try { return await readPayments(json); } catch { return json(503, { status: 'unavailable' }); }
      }
      if (url === checkPath) {
        if (role !== 'patient') return json(403, { status: 'forbidden' });
        try { return await readCheck(query, json); } catch { return json(503, { status: 'unavailable' }); }
      }
      if (url === schedulePath) {
        return !query.size ? readSchedule(role, json) : json(403, { status: 'forbidden' });
      }
      const selectedId = query.size ? Number(query.get('appointmentId')) : appointmentId;
      if (query.size && (query.size !== 2 || query.get('branchId') !== String(branchId) ||
          !validId(Number(query.get('appointmentId'))) ||
          query.get('appointmentId') !== String(Number(query.get('appointmentId'))))) return json(403, { status: 'forbidden' });
      if (url === contextPath && !query.size) return json(403, { status: 'forbidden' });
      let draft;
      if (writing) {
        if (req.headers['content-type']?.split(';')[0] !== 'application/json') return json(415, { status: 'invalid' });
        try { draft = await readProtocol(req); } catch { draft = null; }
        if (!draft) return json(400, { status: 'invalid' });
      }
      try {
        const selected = visits.get(selectedId);
        if (selected && role === 'doctor' && selected.staffId !== staffId) return json(403, { status: 'forbidden' });
        const { visit: created } = selected ? {} : await confirmedBooking(role);
        if (!selected && created?.appointmentId !== selectedId) return json(403, { status: 'forbidden' });
        const confirmed = selected ? await confirmVisit(selected) : created;
        if (!confirmed) return json(409, { status: 'unknown' });
        if (url === contextPath) return await readContext(confirmed, json);
        const key = protocolKey(confirmed);
        if (draft && !protocols.save(key, draft.fields, draft.revision)) {
          return json(409, { status: 'protocol_conflict' });
        }
        return json(200, { status: 'confirmed', ...confirmed, role, scheduleEnabled: true,
          ...(bookingAccess && !query.size ? { booking: await booking.state(access) } : {}),
          protocol: protocols?.read(key) ?? { fields: null, revision: 0 } });
      } catch {
        return json(503, { status: 'unavailable' });
      }
    },
  };
}

function doctorWorktime(result, { branchId, staffId, midnight }) {
  if (result?.IsSuccess !== true || !Array.isArray(result.Data) || result.Pagination?.Page !== 1 ||
      result.Pagination.TotalCount !== result.Data.length || result.Pagination.TotalPages > 1) return null;
  const windows = [];
  for (const row of result.Data) {
    if (row?.branch_id !== branchId || row.doc_id !== staffId || row.day !== midnight) return null;
    const elapsed = [row.time_from, row.time_to].map((value) => {
      if (!Number.isSafeInteger(value)) return -1;
      return value <= 86_400 ? value : value - midnight;
    });
    if (elapsed[0] < 0 || elapsed[1] > 86_400 || elapsed[0] >= elapsed[1]) return null;
    windows.push({ start: elapsed[0], end: elapsed[1] });
  }
  return windows.sort((a, b) => a.start - b.start);
}
