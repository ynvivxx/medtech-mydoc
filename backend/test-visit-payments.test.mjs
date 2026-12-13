import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { test } from 'node:test';
import { MyDocHttpError } from './catalog.mjs';
import { createTestVisit } from './test-visit.mjs';

const scope = { branchId: 7, patientId: 303, staffId: 333, serviceId: 101, day: '2026-12-12', time: '08:00', duration: 1800 };
const visit = (id) => ({ id, branch_id: scope.branchId, patient_id: scope.patientId, master_id: scope.staffId,
  day: scope.day, timefrom: 28800, timeto: 30600, rec_status: 1,
  details: [{ service_id: scope.serviceId, detail_status: 1, duration: 1800 }] });
const payment = (recordId, id = recordId) => ({ id, branch_id: 7, client_id: 303, record_id: recordId,
  status: 1, operation_type: 'income', money: '8000', check_id: 5 });
const result = (Data, pagination = {}) => ({ IsSuccess: true, Data, Pagination: {
  TotalCount: Data.length, HasMore: false, ...pagination,
} });

function fixture(payments, journal = ({ id }) => result(id ? [visit(id)] : [visit(18), visit(19)])) {
  const code = randomBytes(32).toString('base64url');
  const requests = [];
  const routes = createTestVisit(async (route, params) => {
    if (route === 'journal') return journal(params);
    assert.equal(route, 'journalpayments');
    requests.push(params);
    return payments(params.record_id, params.cursor);
  }, { ...scope, code, appointmentId: 18, journalDays: [scope.day],
    booking: { matchesCode: () => false, confirmedVisit: async ({ assignedStaffId }) =>
      assignedStaffId === scope.staffId ? { ...scope, appointmentId: 20 } : null } });
  const endpoint = '/api/booking/test-visit/payments';
  const read = (query = '', accessCode = code) => routes.handle(
    { method: 'GET', url: endpoint + query, headers: { authorization: 'Bearer ' + accessCode } },
    endpoint, (status, body) => ({ status, body }));
  return { read, requests };
}

test('платежи всех подтверждённых визитов читаются с проверкой области и пагинации', async () => {
  const { read, requests } = fixture((recordId, cursor) => recordId === 19
    ? cursor === 'next' ? result([payment(19, 119)], { TotalCount: 2 })
      : result([payment(19)], { TotalCount: 2, HasMore: true, NextCursor: 'next' })
    : result([payment(recordId)]));
  assert.equal((await read('?record_id=999')).status, 403);
  assert.equal((await read('', randomBytes(32).toString('base64url'))).status, 401);
  assert.equal(requests.length, 0);
  const response = await read();
  assert.equal(response.status, 200);
  assert.equal(response.body.unavailable, 0);
  assert.deepEqual(response.body.payments.map(({ id, appointmentId }) => [id, appointmentId]).sort(),
    [[119, 19], [18, 18], [19, 19], [20, 20]]);
  assert.ok(requests.every(({ branch_id, client_id, status }) => branch_id === 7 && client_id === 303 && status === 1));
});

test('чужие, неполные и дублирующиеся платежи обозначают неполную историю', async () => {
  for (const invalid of [
    result([{ ...payment(19), client_id: 999 }]),
    result([{ ...payment(19), branch_id: 8 }]),
    result([payment(20)]),
    result([payment(19)], { TotalCount: 2 }),
    { IsSuccess: false, Data: [], Pagination: { TotalCount: 0, HasMore: false } },
  ]) {
    const { read } = fixture((id) => id === 19 ? invalid : result([payment(id)]));
    const { body } = await read();
    assert.equal(body.unavailable, 1);
    assert.deepEqual(body.payments.map(({ appointmentId }) => appointmentId).sort(), [18, 20]);
  }
  const duplicate = fixture((id) => result([payment(id, 70)]));
  assert.deepEqual((await duplicate.read()).body, { unavailable: 1, payments: [] });
  const failedPage = fixture((id, cursor) => {
    if (id !== 19) return result([]);
    if (cursor) throw new Error('Upstream unavailable');
    return result([payment(19)], { TotalCount: 2, HasMore: true, NextCursor: 'next' });
  });
  assert.deepEqual((await failedPage.read()).body, { unavailable: 1, payments: [] });
});

test('различает успешный пустой ответ, неполный журнал и отказ доступа', async () => {
  const empty = fixture(() => result([]));
  assert.deepEqual(await empty.read(), { status: 200, body: { unavailable: 0, payments: [] } });
  const partial = fixture(() => result([]), ({ id }) => id ? result([visit(id)]) : { Data: [] });
  assert.deepEqual(await partial.read(), { status: 200, body: { unavailable: 1, payments: [] } });
  const denied = fixture(() => { throw new MyDocHttpError(403); });
  assert.deepEqual(await denied.read(), { status: 403, body: { status: 'forbidden' } });
});
