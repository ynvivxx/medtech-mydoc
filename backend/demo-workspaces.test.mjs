import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { openDemoWorkspaces } from './demo-workspaces.mjs';
import { createCatalogServer } from './server.mjs';
import { demoVisitStart, isDemoDay, isUpcomingDemoVisit, upcomingDemoDays } from '../frontend/mobile/demo.ts';

const now = Date.parse('2026-12-31T18:59:00Z');
const nextDay = '2027-01-01';

test('границы календаря клиники учитывают UTC+5, переход года и високосный день', () => {
  assert.deepEqual(upcomingDemoDays(now), ['2027-01-01', '2027-01-02', '2027-01-03']);
  assert.deepEqual(upcomingDemoDays(now + 60_000), ['2027-01-02', '2027-01-03', '2027-01-04']);
  assert.deepEqual(upcomingDemoDays(Date.parse('2028-02-28T16:00:00Z')), ['2028-02-29', '2028-03-01', '2028-03-02']);
  assert.equal(isDemoDay('2027-02-29'), false);
  assert.equal(demoVisitStart({ day: nextDay, time: '00:15' }), Date.parse('2026-12-31T19:15:00Z'));
  const visit = { day: nextDay, time: '09:30' };
  assert.equal(isUpcomingDemoVisit(visit, demoVisitStart(visit) - 1), true);
  assert.equal(isUpcomingDemoVisit(visit, demoVisitStart(visit)), false);
});

test('учебные кабинеты разделяют права и сохраняют один визит после перезапуска', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'mydoc-workspaces-'));
  const file = join(dir, 'workspace.sqlite');
  let store;
  let server;
  let origin;
  async function start() {
    store = openDemoWorkspaces(file, { now: () => now });
    server = createCatalogServer(null, { workspaces: store }).listen(0, '127.0.0.1');
    await once(server, 'listening');
    origin = 'http://127.0.0.1:' + server.address().port;
  }
  async function stop() {
    if (!server) return;
    await new Promise((resolve) => server.close(resolve));
    store.close();
    server = null;
  }
  t.after(async () => { await stop(); await rm(dir, { recursive: true, force: true }); });
  await start();
  const { patient, doctor, cityDoctor } = store.create();
  const other = store.create();
  async function call(code, path = '', body) {
    const res = await fetch(origin + '/api/demo/visits' + path, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: 'Bearer ' + code, 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
    return [res.status, await res.json()];
  }
  const selection = { clinicId: 'north', day: nextDay, time: '09:30' };
  const protocol = { ...selection, protocol: 'Синтетический протокол', revision: 0 };
  const protocolFields = {
    complaints: 'Учебные жалобы', examination: 'Учебный осмотр',
    conclusion: protocol.protocol, recommendations: 'Учебные рекомендации',
  };
  assert.equal((await call('invalid'))[0], 401);
  assert.equal((await call(doctor, '', selection))[0], 403);
  assert.equal((await call(patient, '/protocol', protocol))[0], 403);
  assert.equal((await call(patient, '', { clinicId: 'city', time: '09:30' }))[0], 400);
  assert.equal((await call(patient, '', { ...selection, day: '2026-12-31' }))[0], 400);
  assert.equal((await call(patient, '', { ...selection, day: '2027-01-04' }))[0], 400);
  const repeats = await Promise.all([call(patient, '', selection), call(patient, '', selection)]);
  const id = repeats[0][1].visits[0].id;
  assert.match(id, /^[0-9a-f-]{36}$/);
  protocol.visitId = id;
  for (const [, result] of repeats) {
    assert.deepEqual(result.visits, [{ ...selection, id, revision: 0 }]);
  }
  assert.equal((await call(other.doctor, '/protocol', protocol))[0], 404);
  assert.equal((await call(cityDoctor, '/protocol', protocol))[0], 403);
  assert.deepEqual(await call(cityDoctor), [200, { role: 'doctor', clinicIds: ['city'], visits: [] }]);
  assert.equal((await call(doctor, '/protocol', protocol))[0], 200);
  assert.equal((await call(doctor, '/protocol', { ...protocol, protocol: 'Устаревший черновик' }))[0], 409);
  assert.equal((await call(doctor, '/protocol', protocol))[0], 200);
  await stop();
  const oldSchema = new DatabaseSync(file);
  oldSchema.exec('ALTER TABLE demo_visit DROP COLUMN protocol_fields');
  oldSchema.close();
  await start();
  assert.deepEqual(await call(patient), [200, {
    role: 'patient', clinicIds: ['north', 'city'],
    visits: [{ ...selection, id, revision: 1, protocol: protocol.protocol }],
  }]);
  const structured = { ...selection, visitId: id, protocolFields, revision: 1 };
  assert.equal((await call(patient, '/protocol', structured))[0], 403);
  assert.equal((await call(other.doctor, '/protocol', structured))[0], 404);
  assert.equal((await call(doctor, '/protocol', { ...structured, protocolFields: { ...protocolFields, conclusion: ' ' } }))[0], 400);
  assert.equal((await call(doctor, '/protocol', structured))[0], 200);
  assert.equal((await call(doctor, '/protocol', structured))[0], 200);
  assert.equal((await call(doctor, '/protocol', { ...structured, protocolFields: { ...protocolFields, conclusion: 'Устаревший вариант' } }))[0], 409);
  assert.equal((await call(doctor, '/protocol', { ...protocol, revision: 2 }))[0], 409);
  await stop();
  await start();
  assert.deepEqual(await call(patient), [200, {
    role: 'patient', clinicIds: ['north', 'city'],
    visits: [{ ...selection, id, revision: 2, protocol: protocol.protocol, protocolFields }],
  }]);
  const citySelection = { clinicId: 'city', day: nextDay, time: '14:00' };
  assert.equal((await call(patient, '', citySelection))[0], 200);
  assert.equal((await call(doctor, '/protocol', { ...structured, ...citySelection, revision: 0 }))[0], 403);
  assert.equal((await call(patient, '', { ...selection, day: '2027-01-02' }))[0], 200);
  const northVisits = (await call(doctor))[1].visits;
  const movable = northVisits[1];
  assert.deepEqual(northVisits.map(({ day, time }) => [day, time]), [[nextDay, '09:30'], ['2027-01-02', '09:30']]);
  assert.deepEqual((await call(cityDoctor))[1].visits.map(({ day, time }) => [day, time]), [[nextDay, '14:00']]);
  assert.deepEqual(await call(other.patient), [200, { role: 'patient', clinicIds: ['north', 'city'], visits: [] }]);
  const movement = { ...selection, visitId: movable.id, revision: 0 };
  assert.equal((await call(patient, '/move', movement))[0], 409);
  assert.equal((await call(doctor, '/move', movement))[0], 403);
  assert.equal((await call(other.patient, '/move', movement))[0], 404);
  assert.equal((await call(patient, '/move', { ...movement, ...citySelection }))[0], 404);
  const destination = { ...movement, time: '11:00' };
  assert.equal((await call(patient, '/move', destination))[0], 200);
  assert.equal((await call(patient, '/move', destination))[0], 200);
  assert.deepEqual((await call(doctor))[1].visits[1], { ...selection, time: '11:00', id: movable.id, revision: 1 });
  assert.equal((await call(patient, '/cancel', destination))[0], 409);
  const cancellation = { ...destination, revision: 1 };
  assert.equal((await call(doctor, '/cancel', cancellation))[0], 403);
  assert.equal((await call(other.patient, '/cancel', cancellation))[0], 404);
  assert.equal((await call(patient, '/cancel', { ...selection, visitId: id, revision: 2 }))[0], 409);
  assert.equal((await call(patient, '/cancel', cancellation))[0], 200);
  await stop();
  await start();
  assert.equal((await call(patient, '/cancel', cancellation))[0], 200);
  assert.equal((await call(doctor))[1].visits.length, 1);
  assert.equal((await call(patient, '', { ...selection, time: '11:00', serviceId: 'srv-cardio', doctorId: 'suleimenov' }))[0], 200);
  assert.equal((await call(patient, '/cancel', cancellation))[0], 200);
  const rebooked = (await call(doctor))[1].visits[1];
  assert.notEqual(rebooked.id, movable.id);
  assert.equal(rebooked.serviceId, 'srv-cardio');
  assert.equal(rebooked.doctorId, 'suleimenov');
  assert.equal((await call(doctor, '/protocol', {
    ...structured, time: '11:00', visitId: movable.id, revision: 0,
  }))[0], 409);
  const closeVisit = { ...selection, time: '11:00', visitId: rebooked.id, revision: rebooked.revision };
  assert.equal((await call(patient, '/complete', closeVisit))[0], 403);
  assert.equal((await call(cityDoctor, '/complete', closeVisit))[0], 403);
  assert.equal((await call(other.doctor, '/complete', closeVisit))[0], 404);
  assert.equal((await call(doctor, '/complete', { ...closeVisit, revision: 9 }))[0], 409);
  assert.equal((await call(doctor, '/complete', closeVisit))[0], 200);
  assert.equal((await call(doctor, '/complete', closeVisit))[0], 200);
  assert.equal((await call(patient, '/move', { ...closeVisit, revision: 1, time: '16:00' }))[0], 409);
  await stop();
  await start();
  const finished = (await call(patient))[1].visits.find((visit) => visit.id === rebooked.id);
  assert.equal(finished.completed, true);
  assert.equal(finished.revision, 1);
});

test('SQLite без поля дня сохраняет ID, дату, версию и заметку старого визита', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'mydoc-legacy-day-'));
  const file = join(dir, 'legacy.sqlite');
  const old = new DatabaseSync(file);
  const patient = 'legacy-patient-review-01';
  old.exec(`
    CREATE TABLE demo_access (digest TEXT PRIMARY KEY, room TEXT NOT NULL, role TEXT NOT NULL);
    CREATE TABLE demo_visit (room TEXT NOT NULL, clinic TEXT NOT NULL, time TEXT NOT NULL,
      protocol TEXT, revision INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (room, clinic, time));
    INSERT INTO demo_visit VALUES ('legacy-room', 'north', '09:30', 'Прежний текст.', 2);
  `);
  old.prepare('INSERT INTO demo_access VALUES (?, ?, ?)').run(createHash('sha256').update(patient).digest('hex'), 'legacy-room', 'patient');
  old.close();
  const workspace = openDemoWorkspaces(file, { now: () => now });
  const server = createCatalogServer(null, { workspaces: workspace }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    workspace.close();
    await rm(dir, { recursive: true, force: true });
  });
  const url = 'http://127.0.0.1:' + server.address().port + '/api/demo/visits';
  const headers = { Authorization: 'Bearer ' + patient, 'Content-Type': 'application/json' };
  const response = await fetch(url, { method: 'POST', headers,
    body: JSON.stringify({ clinicId: 'north', day: nextDay, time: '09:30' }) });
  assert.equal(response.status, 200);
  const { visits } = await response.json();
  assert.deepEqual(visits, [
    { id: 'north-09:30', clinicId: 'north', day: '2026-12-10', time: '09:30', revision: 2, protocol: 'Прежний текст.' },
    { id: visits[1].id, clinicId: 'north', day: nextDay, time: '09:30', revision: 0 },
  ]);
  assert.match(visits[1].id, /^[0-9a-f-]{36}$/);
});
