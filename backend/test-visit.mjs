import { createHash, timingSafeEqual } from 'node:crypto';
import { isAbsolute } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { parseDemoProtocol } from '../frontend/mobile/demo.ts';
import { completeJournal, journalMatches } from './booking.mjs';
import { isDate, myDocPrice, MyDocHttpError } from './catalog.mjs';
import { openTestBooking } from './test-booking.mjs';

const path = '/api/booking/test-visit';
const protocolPath = path + '/protocol';
const schedulePath = path + '/schedule';
const contextPath = path + '/context';
const paymentsPath = path + '/payments';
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

// The operator provisions already created synthetic visits for the same card, clinician and branch.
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
  for (const visit of [{ appointmentId, serviceId, day, time, duration }, ...additional]) {
    if (!visit || ![visit.appointmentId, visit.serviceId, visit.duration].every(validId) ||
        visits.has(visit.appointmentId) || !isDate(visit.day) || visit.duration > 86_400 ||
        !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(visit.time ?? '')) throw new Error('Invalid synthetic visit selection');
    const { appointmentId, serviceId, day, time, duration } = visit;
    visits.set(appointmentId, { appointmentId, branchId, serviceId, staffId, day, time, duration });
  }
  const scheduleEnabled = visits.size > 1 || !!booking;

  async function confirmVisit(visit) {
    const result = await request('journal', { id: visit.appointmentId, branch_id: branchId, patient_id: patientId });
    const row = result?.Data?.[0];
    if (!completeJournal(result) || result.Data.length !== 1 || row?.id !== visit.appointmentId ||
      !journalMatches(row, { branch_id: branchId, cl_id: patientId, master_id: staffId,
        service_ids: String(visit.serviceId), day: visit.day, time_from: visit.time }, visit.duration)) return null;
    return { ...visit, journalStatus: [1, 2, 3, 4, 5].includes(row.status) ? row.status : undefined,
      journalCost: myDocPrice(row.details.find(({ detail_status }) => detail_status === 1)?.cost) };
  }

  async function readSchedule(json) {
    const checks = [...visits.values()].map(confirmVisit);
    if (booking) checks.push(booking.confirmedVisit({ assignedStaffId: staffId }));
    const results = await Promise.allSettled(checks);
    const confirmed = results.flatMap((result) => result.status === 'fulfilled' && result.value ? [{ ...result.value,
      journalCost: myDocPrice(result.value.journalCost),
      hasLocalProtocol: !!protocols?.read([branchId, result.value.appointmentId, patientId]).fields }] : []);
    const distinct = [...new Map(confirmed.map((visit) => [visit.appointmentId, visit])).values()];
    distinct.sort((a, b) => a.day.localeCompare(b.day) || a.time.localeCompare(b.time));
    return json(200, { visits: distinct, unavailable: results.filter((result, index) =>
      result.status === 'rejected' || (index < visits.size && !result.value)).length });
  }

  async function readContext(visit, json) {
    const midnight = Date.parse(visit.day + 'T00:00:00+05:00') / 1000;
    const [card, worktime] = await Promise.allSettled([
      request('patients', { id: patientId, branch_id: branchId, limit: 2 }),
      request('worktime', { branch_id: branchId, doc_id: staffId, day: midnight, page: 1, limit: 20 }),
    ]);
    const cardConfirmed = card.status === 'fulfilled' && completeJournal(card.value) && card.value.Data.length === 1 &&
      card.value.Data[0]?.id === patientId && card.value.Data[0].branch_id === branchId;
    const windows = worktime.status === 'fulfilled' ? doctorWorktime(worktime.value, { branchId, staffId, midnight }) : null;
    return json(200, { cardConfirmed, windows });
  }

  async function readPayments(json) {
    const lists = await Promise.all([...visits.keys()].map(async (record_id) => {
      const result = await request('journalpayments', { branch_id: branchId, client_id: patientId, record_id, status: 1 });
      if (!completeJournal(result) || result.Data.some((row) => row?.branch_id !== branchId ||
          row.client_id !== patientId || row.record_id !== record_id || row.status !== 1 || !validId(row.id))) {
        throw new Error('Payment scope cannot be verified');
      }
      return result.Data;
    }));
    return json(200, { payments: lists.flat().map((row) => ({
      id: row.id, appointmentId: row.record_id, amount: myDocPrice(row.money),
      operation: row.operation_type === 'income' || row.operation_type === 'refund' ? row.operation_type : undefined,
      hasCheck: validId(row.check_id),
    })) });
  }

  return {
    matches: (url) => [path, protocolPath, schedulePath, contextPath, paymentsPath].includes(url),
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
        try {
          return await readPayments(json);
        } catch (error) {
          if (error instanceof MyDocHttpError && [401, 403].includes(error.status)) {
            return json(403, { status: 'forbidden' });
          }
          return json(503, { status: 'unavailable' });
        }
      }
      if (url === schedulePath) {
        return scheduleEnabled && !query.size ? readSchedule(json) : json(403, { status: 'forbidden' });
      }
      if (query.size && (query.size !== 2 || query.get('branchId') !== String(branchId) ||
          !validId(Number(query.get('appointmentId'))) ||
          query.get('appointmentId') !== String(Number(query.get('appointmentId'))))) return json(403, { status: 'forbidden' });
      const requestedId = query.size ? Number(query.get('appointmentId')) : appointmentId;
      const selected = visits.get(requestedId);
      if (!selected && !booking) return json(403, { status: 'forbidden' });
      if (url === contextPath && (!scheduleEnabled || !query.size)) return json(403, { status: 'forbidden' });
      const protocolKey = [branchId, requestedId, patientId];
      let draft;
      if (writing) {
        if (req.headers['content-type']?.split(';')[0] !== 'application/json') return json(415, { status: 'invalid' });
        try { draft = await readProtocol(req); } catch { draft = null; }
        if (!draft) return json(400, { status: 'invalid' });
      }
      try {
        const confirmed = selected ? await confirmVisit(selected) : await booking?.confirmedVisit({
          appointmentId: requestedId, assignedStaffId: bookingAccess && url === path ? undefined : staffId,
        });
        if (!confirmed) return selected ? json(409, { status: 'unknown' }) : json(403, { status: 'forbidden' });
        if (url === contextPath) return await readContext(confirmed, json);
        if (draft && !protocols.save(protocolKey, draft.fields, draft.revision)) {
          return json(409, { status: 'protocol_conflict' });
        }
        return json(200, { status: 'confirmed', ...confirmed, journalCost: myDocPrice(confirmed.journalCost),
          role, ...(scheduleEnabled ? { scheduleEnabled } : {}),
          ...(bookingAccess && selected ? { booking: await booking.state(access) } : {}),
          protocol: protocols?.read(protocolKey) ?? { fields: null, revision: 0 } });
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
