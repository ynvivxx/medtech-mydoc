import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createBooking } from './booking.mjs';

const selection = { branchId: 4, serviceId: 10, staffId: 22, day: '2026-12-12', time: '10:30' };
const actor = { role: 'patient', patientId: 303, countryId: 1, sourceId: 21, branchIds: [4] };
const receipt = { id: 18, master_id: 22, patient_id: 303, day: selection.day, time_from: selection.time };
const record = { id: 18, branch_id: 4, patient_id: 303, master_id: 22, rec_status: 1,
  timefrom: Date.parse('2026-12-12T10:30:00+05:00') / 1000,
  details: [{ service_id: 10, detail_status: 1 }] };
const success = (Data, Pagination = null) => Response.json({ IsSuccess: true, Data, Pagination });
const defaultJournal = () => success([record], { HasMore: false });

function fixture({ post = () => success(receipt), journal = defaultJournal, duration = 1800 } = {}) {
  const calls = [];
  const booking = createBooking({
    token: 'fixture-token', baseUrl: 'https://fixture.invalid/api/',
    authorize: async (session) => session === 'trusted' ? actor : session === 'doctor' ? { ...actor, role: 'doctor' } : null,
    pause: async () => {},
    fetcher: async (url, options) => {
      const route = url.pathname.split('/').pop();
      calls.push({ route, method: options.method, query: Object.fromEntries(url.searchParams),
        body: options.body ? JSON.parse(options.body) : null });
      assert.equal(options.headers.Authorization, 'fixture-token');
      if (route === 'branches') return success([{ id: 4, name: 'Контрольный филиал' }], { TotalPages: 1, TotalCount: 1 });
      if (route === 'bookingstaff') return success([{ id: 22, fullname: 'Контрольный специалист', duration }]);
      if (route === 'bookingavailability') return success({ date: selection.day, master_id: 22,
        service_ids: [10], slots: [{ from: 30600, to: 39600, from_time: '08:30', to_time: '11:00' }] });
      if (route === 'appointments') return post();
      if (route === 'journal') return journal();
      throw new Error('Unexpected route');
    },
  });
  return { booking, calls };
}

test('проверяет окно, отправляет один POST и подтверждает ту же запись через журнал', async () => {
  const { booking, calls } = fixture();
  const forged = { ...selection, patientId: 999, sourceId: 111 };
  const [first, second] = await Promise.all([
    booking.confirm('trusted', forged), booking.confirm('trusted', selection),
  ]);
  assert.deepEqual(first, { status: 'confirmed', appointmentId: 18 });
  assert.deepEqual(second, first);
  assert.deepEqual(calls.map(({ route, method }) => [route, method]), [
    ['branches','GET'], ['bookingstaff','GET'], ['bookingavailability','GET'], ['appointments','POST'], ['journal','GET'],
  ]);
  assert.equal(calls[2].query.datetime, selection.day);
  assert.deepEqual(calls[3].body, { branch_id: 4, master_id: 22, service_ids: '10',
    day: selection.day, time_from: selection.time, country_id: 1, source: 21, cl_id: 303 });
  assert.deepEqual(calls[4].query, { branch_id: '4', patient_id: '303', master_id: '22',
    day: selection.day, rec_status: '1', id: '18' });
});

test('без доверенной сессии, корректной даты, длительности или подходящего окна запись запрещена', async () => {
  const { booking, calls } = fixture();
  assert.deepEqual(await booking.confirm('wrong', selection), { status: 'forbidden' });
  assert.deepEqual(await booking.confirm('doctor', selection), { status: 'forbidden' });
  assert.deepEqual(await booking.confirm('trusted', { ...selection, branchId: 5 }), { status: 'forbidden' });
  assert.deepEqual(await booking.confirm('trusted', { ...selection, day: '2026-02-30' }), { status: 'invalid' });
  assert.equal(calls.length, 0);
  assert.deepEqual(await booking.confirm('trusted', { ...selection, time: '10:31' }), { status: 'conflict' });
  assert.ok(calls.every(({ method }) => method === 'GET'));
  const missing = fixture({ duration: null });
  assert.deepEqual(await missing.booking.confirm('trusted', selection), { status: 'duration_unavailable' });
  assert.ok(missing.calls.every(({ method }) => method === 'GET'));
});

test('документированный ответ о занятости становится конфликтом без повторного POST', async () => {
  const { booking, calls } = fixture({
    post: () => Response.json({ IsSuccess: false, Error: 'Выбранное время уже занято. Выберите другое.' }),
  });
  assert.deepEqual(await booking.confirm('trusted', selection), { status: 'conflict' });
  assert.deepEqual(await booking.confirm('trusted', selection), { status: 'conflict' });
  assert.equal(calls.filter(({ method }) => method === 'POST').length, 1);
});

test('при потере ответа повтор сверяет журнал, а кандидат не считается успехом', async () => {
  const { booking, calls } = fixture({ post: () => { throw new Error('connection lost after dispatch'); } });
  assert.deepEqual(await booking.confirm('trusted', selection), { status: 'unknown' });
  assert.deepEqual(await booking.confirm('trusted', { ...selection, time: '10:00' }), { status: 'pending_review' });
  assert.deepEqual(await booking.reconcile('trusted', selection), { status: 'unknown', candidateId: 18 });
  assert.equal(calls.filter(({ method }) => method === 'POST').length, 1);
  assert.equal(calls.at(-1).query.id, undefined);
});

test('не подтверждает чужой филиал и перечитывает журнал по известному ID без записи', async () => {
  let first = true;
  const { booking, calls } = fixture({ journal: () => {
    if (first) {
      first = false;
      return success([{ ...record, branch_id: 9 }], { HasMore: false });
    }
    return defaultJournal();
  } });
  assert.deepEqual(await booking.confirm('trusted', selection), { status: 'unknown' });
  assert.deepEqual(await booking.reconcile('trusted', selection), { status: 'confirmed', appointmentId: 18 });
  assert.equal(calls.filter(({ method }) => method === 'POST').length, 1);
});
