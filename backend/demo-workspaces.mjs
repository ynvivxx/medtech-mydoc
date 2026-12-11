import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { clinics, demoVisitId, isDemoDay, legacyDemoDay, parseDemoProtocol, protocolFieldLimit,
  upcomingDemoDays } from '../frontend/mobile/demo.ts';

const digest = (code) => createHash('sha256').update(code).digest('hex');
const demoPath = '/api/demo/visits';
export const isSharedDemoPath = (path) => path === demoPath || path === demoPath + '/protocol';

export function openDemoWorkspaces(filename, { now = Date.now } = {}) {
  const db = new DatabaseSync(filename);
  db.exec(`
    PRAGMA foreign_keys=ON;
    PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS demo_access (
      digest TEXT PRIMARY KEY, room TEXT NOT NULL, role TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS demo_visit (
      room TEXT NOT NULL, clinic TEXT NOT NULL, time TEXT NOT NULL,
      protocol TEXT, revision INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (room, clinic, time)
    );
  `);
  db.exec('BEGIN IMMEDIATE');
  try {
    const visitColumns = db.prepare('PRAGMA table_info(demo_visit)').all();
    if (!visitColumns.some(({ name }) => name === 'protocol_fields')) {
      db.exec('ALTER TABLE demo_visit ADD COLUMN protocol_fields TEXT');
    }
    if (!visitColumns.some(({ name }) => name === 'day')) {
      db.exec(`
        CREATE TABLE demo_visit_with_day (
          room TEXT NOT NULL, clinic TEXT NOT NULL, day TEXT NOT NULL, time TEXT NOT NULL,
          protocol TEXT, revision INTEGER NOT NULL DEFAULT 0, protocol_fields TEXT,
          PRIMARY KEY (room, clinic, day, time)
        )
      `);
      db.prepare(`
        INSERT INTO demo_visit_with_day (room, clinic, day, time, protocol, revision, protocol_fields)
        SELECT room, clinic, ?, time, protocol, revision, protocol_fields FROM demo_visit
      `).run(legacyDemoDay);
      db.exec('DROP TABLE demo_visit; ALTER TABLE demo_visit_with_day RENAME TO demo_visit;');
    }
    if (!db.prepare('PRAGMA table_info(demo_access)').all().some(({ name }) => name === 'clinic_id')) {
      db.exec('ALTER TABLE demo_access ADD COLUMN clinic_id TEXT');
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    db.close();
    throw error;
  }
  const addAccess = db.prepare('INSERT INTO demo_access (digest, room, role, clinic_id) VALUES (?, ?, ?, ?)');
  const getAccess = db.prepare('SELECT room, role, clinic_id FROM demo_access WHERE digest = ?');
  const list = db.prepare(`
    SELECT clinic, day, time, protocol, protocol_fields, revision FROM demo_visit
    WHERE room = ? AND (? IS NULL OR clinic = ?) ORDER BY day, time
  `);
  const book = db.prepare('INSERT INTO demo_visit (room, clinic, day, time) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING');
  const getVisit = db.prepare('SELECT protocol, protocol_fields FROM demo_visit WHERE room = ? AND clinic = ? AND day = ? AND time = ?');
  const saveLegacy = db.prepare(`
    UPDATE demo_visit SET protocol = ?, revision = revision + 1
    WHERE room = ? AND clinic = ? AND day = ? AND time = ? AND revision = ? AND protocol_fields IS NULL
  `);
  const saveFields = db.prepare(`
    UPDATE demo_visit SET protocol_fields = ?, revision = revision + 1
    WHERE room = ? AND clinic = ? AND day = ? AND time = ? AND revision = ?
  `);

  function snapshot(actor) {
    const clinicIds = clinics.map(({ id }) => id).filter((id) => !actor.clinic_id || actor.clinic_id === id);
    return { role: actor.role, clinicIds,
      visits: list.all(actor.room, actor.clinic_id, actor.clinic_id).map(({ clinic, day, time, protocol, protocol_fields, revision }) => ({
      id: demoVisitId(clinic, day, time), clinicId: clinic, day, time, protocol: protocol ?? undefined, revision,
      protocolFields: protocol_fields ? JSON.parse(protocol_fields) : undefined,
    })) };
  }

  return {
    matches: isSharedDemoPath,
    close: () => db.close(),
    create() {
      const room = randomUUID();
      const patient = randomBytes(18).toString('base64url');
      const doctor = randomBytes(18).toString('base64url');
      const cityDoctor = randomBytes(18).toString('base64url');
      db.exec('BEGIN IMMEDIATE');
      try {
        addAccess.run(digest(patient), room, 'patient', null);
        addAccess.run(digest(doctor), room, 'doctor', 'north');
        addAccess.run(digest(cityDoctor), room, 'doctor', 'city');
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
      return { patient, doctor, cityDoctor };
    },
    async handle(req, path, json) {
      if (req.method !== 'POST' && !(req.method === 'GET' && path === demoPath)) {
        return json(405, { code: 'METHOD_NOT_ALLOWED' });
      }
      const code = /^Bearer ([A-Za-z0-9_-]{24})$/.exec(req.headers.authorization ?? '')?.[1];
      const actor = code && getAccess.get(digest(code));
      if (!actor) return json(401, { code: 'DEMO_ACCESS_DENIED' });
      if (req.method === 'GET') return json(200, snapshot(actor));
      const writingProtocol = path !== demoPath;
      const requiredRole = writingProtocol ? 'doctor' : 'patient';
      if (actor.role !== requiredRole) return json(403, { code: 'DEMO_ROLE_DENIED' });

      let body;
      try {
        if (req.headers['content-type']?.split(';')[0] !== 'application/json') {
          return json(415, { code: 'DEMO_JSON_REQUIRED' });
        }
        const chunks = [];
        let size = 0;
        for await (const chunk of req.iterator({ destroyOnReturn: false })) {
          size += chunk.length;
          if (size > 40 * 1024) {
            req.resume();
            return json(413, { code: 'DEMO_BODY_TOO_LARGE' });
          }
          chunks.push(chunk);
        }
        body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      } catch {
        return json(400, { code: 'DEMO_INVALID_REQUEST' });
      }
      const clinic = clinics.find(({ id }) => id === body?.clinicId);
      const time = body?.time;
      if (!clinic?.slots.includes(time)) return json(400, { code: 'DEMO_INVALID_SLOT' });
      if (actor.clinic_id && clinic.id !== actor.clinic_id) return json(403, { code: 'DEMO_CLINIC_DENIED' });
      const day = body.day ?? (writingProtocol ? legacyDemoDay : undefined);
      if (!isDemoDay(day)) return json(400, { code: 'DEMO_INVALID_DAY' });
      if (!writingProtocol) {
        if (!upcomingDemoDays(now()).includes(day)) return json(400, { code: 'DEMO_INVALID_DAY' });
        book.run(actor.room, clinic.id, day, time);
        return json(200, snapshot(actor));
      }
      const draft = typeof body.protocol === 'string' ? body.protocol.trim() : '';
      const structured = Object.hasOwn(body, 'protocolFields');
      const fields = structured ? parseDemoProtocol(body.protocolFields) : null;
      if ((structured ? !fields : !draft || draft.length > protocolFieldLimit) ||
          !Number.isSafeInteger(body.revision) || body.revision < 0) {
        return json(400, { code: 'DEMO_INVALID_PROTOCOL' });
      }
      const visit = getVisit.get(actor.room, clinic.id, day, time);
      if (!visit) return json(404, { code: 'DEMO_VISIT_NOT_FOUND' });
      const value = fields ? JSON.stringify(fields) : draft;
      if (fields ? visit.protocol_fields === value : !visit.protocol_fields && visit.protocol === value) {
        return json(200, snapshot(actor));
      }
      const save = fields ? saveFields : saveLegacy;
      if (!save.run(value, actor.room, clinic.id, day, time, body.revision).changes) {
        return json(409, { code: 'DEMO_PROTOCOL_CHANGED' });
      }
      return json(200, snapshot(actor));
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.env.MYDOC_DEMO_DB) throw new Error('Укажите MYDOC_DEMO_DB.');
  const workspaces = openDemoWorkspaces(process.env.MYDOC_DEMO_DB);
  try {
    const { patient, doctor, cityDoctor } = workspaces.create();
    console.log('Код пациента: ' + patient);
    console.log('Код врача, «Север»: ' + doctor);
    console.log('Код врача, «Город»: ' + cityDoctor);
  } finally {
    workspaces.close();
  }
}
