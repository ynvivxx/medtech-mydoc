import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'node:test';
import { createCatalogServer } from './server.mjs';
import { createTestVisit } from './test-visit.mjs';

test('чек и визиты другого врача доступны только в пределах разрешённой карты и роли', async (t) => {
  const code = randomBytes(32).toString('base64url');
  const doctorCode = randomBytes(32).toString('base64url');
  const visit = { appointmentId: 18, patientId: 303, branchId: 19, staffId: 22,
    serviceId: 10, day: '2026-12-14', time: '08:00', duration: 1800 };
  const additional = [{ appointmentId: 19, staffId: 24, serviceId: 11, day: visit.day, time: '09:00', duration: 1800 }];
  const calls = [];
  let fiscalBranch = 19;
  const protocols = { read: () => ({ fields: null, revision: 0 }) };
  const testVisit = createTestVisit(async (route, params) => {
    calls.push([route, params]);
    const success = (Data, pagination = {}) => ({
      IsSuccess: true, Data, Pagination: { TotalCount: Data.length, HasMore: false, ...pagination },
    });
    if (route === 'journal') {
      const row = [{ ...visit }, ...additional].find(({ appointmentId }) => appointmentId === params.id);
      if (!row) return success([]);
      const start = Number(row.time.slice(0, 2)) * 3600;
      return success([{ id: row.appointmentId, branch_id: 19, patient_id: 303, master_id: row.staffId,
        day: visit.day, rec_status: 1, timefrom: start, timeto: start + 1800,
        details: [{ service_id: row.serviceId, detail_status: 1, duration: 1800 }] }]);
    }
    if (route === 'journalpayments') {
      if (params.record_id !== 19 || (params.id && params.id !== 501)) return success([]);
      return success([{ id: 501, branch_id: 19, client_id: 303, record_id: 19, status: 1,
        money: '6500', operation_type: 'income', check_id: 11 }]);
    }
    assert.equal(route, 'paymentchecks');
    assert.deepEqual(params, { id: 11, branch_id: 19, patient_id: 303, status: 1, page: 1, limit: 2 });
    return success([{ id: 11, branch_id: fiscalBranch, patient_id: 303, status: 1, number: '000500',
      money: 6500, token: 'fixture-internal', url: 'http://fixture.invalid' }], { Page: 1, TotalPages: 1 });
  }, { ...visit, additional, code, doctorCode, protocols });
  const server = createCatalogServer(null, { testVisit }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port + '/api/booking/test-visit';
  const load = (path, key = code) => fetch(base + path, { headers: { Authorization: 'Bearer ' + key } });
  assert.equal((await load('?branchId=19&appointmentId=19', doctorCode)).status, 403);
  assert.equal((await load('/payments/check?appointmentId=19&paymentId=501', doctorCode)).status, 403);
  assert.equal((await load('/payments/check?appointmentId=20&paymentId=501')).status, 403);
  assert.equal(calls.length, 0);
  const doctor = await load('/schedule', doctorCode).then((r) => r.json());
  const patient = await load('/schedule').then((r) => r.json());
  assert.deepEqual(doctor.visits.map(({ appointmentId }) => appointmentId), [18]);
  assert.deepEqual(patient.visits.map(({ appointmentId }) => appointmentId), [18, 19]);
  const cash = '/payments/check?appointmentId=19&paymentId=';
  assert.deepEqual(await load(cash + '999').then((r) => r.json()), { check: null });
  assert.deepEqual(await load(cash + '501').then((r) => r.json()), { check: { id: 11, number: '000500', amount: 6500 } });
  fiscalBranch = 2;
  assert.equal((await load(cash + '501')).status, 503);
});
