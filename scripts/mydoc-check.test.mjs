import assert from 'node:assert/strict';
import { test } from 'node:test';
import { run } from './mydoc-check.mjs';

const env = { MYDOC_API_BASE_URL: 'https://mydoc.example/api', MYDOC_API_TOKEN: 'test-token' };
const success = (data) => Response.json({ IsSuccess: true, Data: data });

function session(...responses) {
  const calls = [];
  const pauses = [];
  const options = {
    env,
    pause: async (time) => { pauses.push(time); },
    fetcher: async (url, request) => {
      assert.equal(request.headers.Authorization, env.MYDOC_API_TOKEN);
      assert.equal(request.redirect, 'error');
      assert.equal(request.method ?? 'GET', 'GET');
      calls.push(url.href);
      assert.ok(responses.length, 'Неожиданный запрос');
      return responses.shift();
    },
  };
  return { options, calls, pauses };
}

test('читает филиалы и каталог без вывода имён', async () => {
  const { options, calls } = session(
    success([{ id: 4, director: 'Не выводить' }]),
    success({ services: [{ id: 10, branch_id: 4 }] }),
    success([{ id: 22, fullname: 'Не выводить' }]),
  );
  assert.deepEqual(await run(['branches'], options), { branchIds: [4] });
  assert.deepEqual(await run(['catalog', '4'], options), { branchId: 4, serviceIds: [10] });
  assert.deepEqual(await run(['catalog', '4', '10'], options), { branchId: 4, serviceId: 10, staffIds: [22] });
  assert.deepEqual(calls, [
    'https://mydoc.example/api/branches',
    'https://mydoc.example/api/bookingservices?branch_id=4',
    'https://mydoc.example/api/bookingstaff?branch_id=4&service_ids=10',
  ]);
});

test('проверяет цепочку услуги, врача и слотов с паузами', async () => {
  const { options, calls, pauses } = session(
    success({ services: [{ id: 10, branch_id: 4 }] }),
    success([{ id: 22 }]),
    success({ date: '2026-12-10', master_id: 22, service_ids: [10], slots: [{ from_time: '08:30', to_time: '11:00' }] }),
  );
  assert.deepEqual(await run(['booking', '4', '10', '22', '2026-12-10'], options), {
    branchId: 4, serviceId: 10, staffId: 22, date: '2026-12-10',
    windows: [{ from: '08:30', to: '11:00' }],
  });
  assert.deepEqual(calls, [
    'https://mydoc.example/api/bookingservices?branch_id=4&service_ids=10',
    'https://mydoc.example/api/bookingstaff?branch_id=4&service_ids=10',
    'https://mydoc.example/api/bookingavailability?branch_id=4&service_ids=10&staff_id=22&datetime=2026-12-10',
  ]);
  assert.deepEqual(pauses, [2000, 2000]);
});

test('подтверждает запись только в запрошенном филиале и не выводит её содержимое', async () => {
  const { options, calls } = session(
    success([{ id: 18, branch_id: 4, patient_id: 222, token: 'не выводить' }]),
    success([{ id: 18, branch_id: 5 }]),
  );
  assert.deepEqual(await run(['visit', '4', '18'], options), { branchId: 4, visitId: 18, confirmedInJournal: true });
  assert.equal(calls[0], 'https://mydoc.example/api/journal?branch_id=4&id=18');
  await assert.rejects(run(['visit', '4', '18'], options), /не подтвердил/);
});

test('источники и осмотр проверяются без вывода имён, токена и деталей', async () => {
  const exam = { id: 55, branch_id: 4, patient_id: 303, status: 1, token: 'не выводить',
    details: [{ data: 'не выводить' }] };
  const { options, calls } = session(
    success([{ id: 21, name: 'не выводить' }]), success([exam]),
    success([{ ...exam, patient_id: 999 }]), success([]),
  );
  const args = ['exam', '4', '303', '55'];
  assert.deepEqual(await run(['sources'], options), { firstPageSourceIds: [21] });
  assert.deepEqual(await run(args, options), { found: true, status: 1, hasDetails: true, detailCount: 1 });
  await assert.rejects(run(args, options), /вышел за рамки/);
  assert.deepEqual(await run(args, options), { found: false });
  assert.equal(calls[0], 'https://mydoc.example/api/patientsources?page=1&limit=100');
  assert.equal(calls[1], 'https://mydoc.example/api/patient-seeing?branch_id=4&patient_id=303&id=55&status=1');
});

test('отличает отказ авторизации и отказ API при HTTP 200, не раскрывая ответ', async () => {
  const { options } = session(
    new Response(null, { status: 401 }),
    Response.json({ IsSuccess: false, Error: 'private text' }),
  );
  await assert.rejects(run(['branches'], options), /HTTP 401/);
  await assert.rejects(run(['branches'], options), { message: '/branches: API отклонил запрос (IsSuccess=false).' });
});

test('не отправляет запрос с неправильным адресом или параметрами', async () => {
  const { options, calls } = session();
  await assert.rejects(run(['branches'], { ...options, env: { ...env, MYDOC_API_BASE_URL: 'http://mydoc.example' } }), /HTTPS/);
  await assert.rejects(run(['booking', '4', '10', '22', '2026-02-30'], options), /YYYY-MM-DD/);
  await assert.rejects(run(['visit', '-1', '18'], options), /числовой ID/);
  assert.equal(calls.length, 0);
});

test('различает пустой день и ответ за другой день', async () => {
  const createSession = (date) => session(
    success({ services: [{ id: 10, branch_id: 4 }] }),
    success([{ id: 22 }]),
    success({ date, master_id: 22, service_ids: [10], slots: [] }),
  );
  const args = ['booking', '4', '10', '22', '2026-12-10'];
  assert.deepEqual(await run(args, createSession('2026-12-10').options), {
    branchId: 4, serviceId: 10, staffId: 22, date: '2026-12-10', windows: [],
  });
  await assert.rejects(run(args, createSession('2026-12-11').options), /не совпадает/);
});
