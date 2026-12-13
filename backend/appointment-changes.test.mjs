import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAppointmentChanges } from './appointment-changes.mjs';
import { createMyDocRequest } from './catalog.mjs';

const originalDay = '2026-12-14';
const destination = '2026-12-15';
const localDay = (day) => Date.parse(day + 'T00:00:00+05:00') / 1000;
const now = () => Date.parse('2026-12-13T10:00:00Z');
const selection = { appointmentId: 20, branchId: 19, staffId: 33, serviceId: 101, day: destination,
  time: '09:00', quotedCost: 1500 };
const page = (Data) => ({ IsSuccess: true, Data, Pagination: { TotalCount: Data.length, HasMore: false } });

function fixture({ occupant = 24, status = 1, changeJournal = true } = {}) {
  let row = { id: 20, branch_id: 19, patient_id: occupant, master_id: 32, status, rec_status: 1,
    day: localDay(originalDay), timefrom: 28_800, timeto: 30_600 };
  const calls = [];
  let issued = false;
  const service = createAppointmentChanges({
    now,
    authorize: (session) => session === 'allowed' ? { role: 'patient', patientId: 24, branchIds: [19] } : null,
    claimWrite() {
      if (issued) return false;
      issued = true;
      return true;
    },
    async request(route, params, options) {
      calls.push({ route, params, options });
      if (route === 'journal') return page(params.rec_status === undefined || params.rec_status === row.rec_status ? [row] : []);
      if (route === 'branches') return { IsSuccess: true, Data: [{ id: 19, name: 'MD-2' }],
        Pagination: { Page: 1, Limit: 100, TotalCount: 1, TotalPages: 1 } };
      if (route === 'bookingstaff') return { IsSuccess: true, Data: [{ id: 33, fullname: 'Synthetic doctor', cost: 1500 }] };
      if (route === 'services') return { IsSuccess: true, Data: [{ id: 101, branch_id: 19, duration: 1800 }] };
      if (route === 'bookingavailability') return { IsSuccess: true, Data: { date: destination, master_id: 33,
        service_ids: [101], min_duration: 1800, slots: [{ from: 32_400, to: 34_200, from_time: '09:00', to_time: '09:30' }] } };
      assert.equal(route, 'appointments/20');
      if (changeJournal) row = options.method === 'DELETE' ? { ...row, rec_status: 0 } :
        { ...row, day: localDay(destination), timefrom: 32_400, timeto: 34_200, master_id: 33,
          details: [{ service_id: 101, detail_status: 1, duration: 1800 }] };
      throw new Error('Synthetic lost mutation response');
    },
  });
  return { service, writes: () => calls.filter(({ options }) => options), calls };
}

test('отмена требует карту и статус, а потерянный ответ подтверждается отменённой строкой журнала', async () => {
  const foreign = fixture({ occupant: 25 });
  assert.equal((await foreign.service.cancel('allowed', selection)).status, 'unavailable');
  assert.equal(foreign.writes().length, 0);
  const arrived = fixture({ status: 2 });
  assert.equal((await arrived.service.cancel('allowed', selection)).status, 'conflict');
  assert.equal(arrived.writes().length, 0);
  const f = fixture();
  assert.equal((await f.service.cancel('allowed', { ...selection, branchId: 2 })).status, 'forbidden');
  assert.equal(f.calls.length, 0);
  assert.deepEqual(await f.service.cancel('allowed', selection), { status: 'cancelled', appointmentId: 20 });
  assert.deepEqual(await f.service.cancel('allowed', selection), { status: 'cancelled', appointmentId: 20 });
  assert.deepEqual(f.writes(), [{ route: 'appointments/20', params: { branch_id: 19 }, options: { method: 'DELETE' } }]);
});

test('перенос проверяет цену и полное окно, а результат сверяет с журналом', async () => {
  const f = fixture();
  assert.equal((await f.service.move('allowed', { ...selection, time: '09:15' })).status, 'conflict');
  assert.equal((await f.service.move('allowed', { ...selection, quotedCost: 900 })).status, 'price_changed');
  assert.equal(f.writes().length, 0);
  assert.deepEqual(await f.service.move('allowed', selection), { status: 'moved', appointmentId: 20 });
  assert.deepEqual(f.writes(), [{ route: 'appointments/20', params: {}, options: { method: 'PATCH',
    body: { day: destination, time_from: '09:00', master_id: 33, service_ids: '101' } } }]);
  const unknown = fixture({ changeJournal: false });
  assert.equal((await unknown.service.move('allowed', selection)).status, 'unknown');
  assert.equal((await unknown.service.move('allowed', selection)).status, 'write_limit');
  assert.equal(unknown.writes().length, 1);
});

test('очередь пропускает PATCH и DELETE только внутри базы MyDoc с документированным телом', async () => {
  const methods = [];
  const request = createMyDocRequest({ token: 'synthetic', baseUrl: 'https://fixture.invalid/api/', pause: async () => {},
    fetcher: async (url, options) => {
      methods.push([url.pathname, options.method, options.body]);
      return Response.json({ IsSuccess: true });
    } });
  await assert.rejects(request('https://wrong.invalid/api/appointments/20', {}, { method: 'DELETE' }));
  await assert.rejects(request('../appointments/20', {}, { method: 'DELETE' }));
  await assert.rejects(request('appointments/20', {}, { method: 'DELETE', body: {} }));
  await Promise.all([
    request('appointments/20', {}, { method: 'PATCH', body: { day: destination } }),
    request('appointments/20', { branch_id: 19 }, { method: 'DELETE' }),
  ]);
  assert.deepEqual(methods, [['/api/appointments/20', 'PATCH', JSON.stringify({ day: destination })],
    ['/api/appointments/20', 'DELETE', undefined]]);
});
