import { createHash, timingSafeEqual } from 'node:crypto';
import { isAbsolute } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { parseDemoProtocol } from '../frontend/mobile/demo.ts';
import { completeJournal, journalMatches } from './booking.mjs';
import { isDate } from './catalog.mjs';
import { openTestBooking } from './test-booking.mjs';

const path = '/api/booking/test-visit';
const protocolPath = path + '/protocol';
const digest = (value) => createHash('sha256').update(value).digest();
const validCode = /^[A-Za-z0-9_-]{43}$/;

export function configureTestVisit(request, env, options) {
  if (!request || !env.MYDOC_TEST_VISIT) throw new Error('Test mode requires a provisioned synthetic visit');
  const protocols = env.MYDOC_TEST_VISIT_PROTOCOL_DB ? openTestVisitProtocols(env.MYDOC_TEST_VISIT_PROTOCOL_DB) : undefined;
  let booking;
  const close = () => { booking?.close(); protocols?.close(); };
  try {
    const visit = { ...JSON.parse(env.MYDOC_TEST_VISIT), code: env.MYDOC_TEST_VISIT_CODE,
      doctorCode: env.MYDOC_TEST_VISIT_DOCTOR_CODE, protocols };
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

// The operator provisions one already created synthetic visit. Only its local protocol is mutable.
export function createTestVisit(request, { code, doctorCode, protocols, booking, appointmentId, patientId, branchId, staffId, serviceId, day, time, duration }) {
  if (!validCode.test(code ?? '') || ![appointmentId, patientId, branchId, staffId, serviceId, duration]
    .every((value) => Number.isSafeInteger(value) && value > 0) || !isDate(day) ||
    !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time ?? '') || duration > 86_400 ||
    ((doctorCode !== undefined || protocols) && (!validCode.test(doctorCode ?? '') || doctorCode === code || !protocols))) {
    throw new Error('Invalid test visit configuration');
  }
  const proof = digest(code);
  const doctorProof = doctorCode ? digest(doctorCode) : null;
  const scope = { id: appointmentId, branch_id: branchId, patient_id: patientId };
  const protocolKey = [branchId, appointmentId, patientId];
  const selection = { branchId, serviceId, staffId, day, time };
  const expected = { branch_id: branchId, cl_id: patientId, master_id: staffId,
    service_ids: String(serviceId), day, time_from: time };
  return {
    matches: (url) => url === path || url === protocolPath,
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
      if (writing && role !== 'doctor') return json(403, { status: 'forbidden' });
      const query = new URLSearchParams(req.url?.split('?', 2)[1]);
      if (query.size && (query.size !== 2 || query.get('branchId') !== String(branchId) ||
          query.get('appointmentId') !== String(appointmentId))) return json(403, { status: 'forbidden' });
      let draft;
      if (writing) {
        if (req.headers['content-type']?.split(';')[0] !== 'application/json') return json(415, { status: 'invalid' });
        try { draft = await readProtocol(req); } catch { draft = null; }
        if (!draft) return json(400, { status: 'invalid' });
      }
      try {
        const result = await request('journal', scope);
        const row = result?.Data?.[0];
        if (!completeJournal(result) || result.Data.length !== 1 || row?.id !== appointmentId ||
            !journalMatches(row, expected, duration)) return json(409, { status: 'unknown' });
        if (draft && !protocols.save(protocolKey, draft.fields, draft.revision)) {
          return json(409, { status: 'protocol_conflict' });
        }
        return json(200, { status: 'confirmed', appointmentId, ...selection, role,
          ...(bookingAccess ? { booking: await booking.state(access) } : {}),
          protocol: protocols?.read(protocolKey) ?? { fields: null, revision: 0 } });
      } catch {
        return json(503, { status: 'unavailable' });
      }
    },
  };
}
