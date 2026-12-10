import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { createCatalog } from './catalog.mjs';
import { createCatalogServer } from './server.mjs';

const baseUrl = 'https://example.test/api/';
const token = 'fixture-token';

function success(Data, TotalPages = 1, TotalCount = Data.length) {
  return Response.json({ IsSuccess: true, Data, Pagination: { TotalPages, TotalCount } });
}

async function start(t, replies) {
  const calls = [];
  const catalog = createCatalog({
    baseUrl, token,
    pause: async () => {},
    fetcher: async (url, options) => {
      assert.equal(options.headers.Authorization, token);
      assert.equal(options.redirect, 'error');
      calls.push(url.pathname + url.search);
      assert.ok(replies.length, 'Unexpected MyDoc request');
      return replies.shift();
    },
  });
  const server = createCatalogServer(catalog).listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, 'listening');
  return { url: 'http://127.0.0.1:' + server.address().port, calls };
}

test('проверяет доступ, собирает страницы, передаёт только поля каталога', async (t) => {
  const { url, calls } = await start(t, [
    success([{ id: 4, name: 'Филиал', director: 'Не передавать' }]),
    success([{ id: 10, name: 'Услуга A', branch_id: 4, solary_cost: 99 }], 2, 2),
    success([{ id: 11, name: 'Услуга B', branch_id: 4 }], 2, 2),
  ]);
  const invalid = await fetch(url + '/api/branches/5/services');
  assert.equal(invalid.status, 404);
  const response = await fetch(url + '/api/branches');
  assert.deepEqual(await response.json(), { branches: [{ id: 4, name: 'Филиал' }] });
  const [first, second] = await Promise.all([
    fetch(url + '/api/branches/4/services'),
    fetch(url + '/api/branches/4/services'),
  ]);
  const expected = { services: [{ id: 10, name: 'Услуга A', branchId: 4 }, { id: 11, name: 'Услуга B', branchId: 4 }] };
  assert.deepEqual(await first.json(), expected);
  assert.deepEqual(await second.json(), expected);
  assert.deepEqual(calls, [
    '/api/branches?page=1&limit=100',
    '/api/services?branch_id=4&page=1&limit=100',
    '/api/services?branch_id=4&page=2&limit=100',
  ]);
});

test('не принимает услугу другого филиала и повторяет запрос после ошибки', async (t) => {
  const { url } = await start(t, [
    success([{ id: 4, name: 'Филиал' }]),
    success([{ id: 10, name: 'Чужая', branch_id: 5 }]),
    success([{ id: 11, name: 'Своя', branch_id: 4 }]),
  ]);
  const path = url + '/api/branches/4/services';
  const failed = await fetch(path);
  assert.equal(failed.status, 502);
  assert.deepEqual(await failed.json(), { code: 'MYDOC_UNAVAILABLE' });
  const retry = await fetch(path);
  assert.deepEqual(await retry.json(), { services: [{ id: 11, name: 'Своя', branchId: 4 }] });
});

test('пустой каталог и отказ MyDoc различаются, лишние маршруты и методы закрыты', async (t) => {
  const { url, calls } = await start(t, [
    Response.json({ IsSuccess: false, Error: 'Не раскрывать' }),
    success([{ id: 4, name: 'Филиал' }]),
    success([], 0, 0),
  ]);
  assert.equal((await fetch(url + '/api/patients')).status, 404);
  assert.equal((await fetch(url + '/api/branches', { method: 'POST' })).status, 405);
  assert.equal(calls.length, 0);
  const failed = await fetch(url + '/api/branches');
  assert.equal(failed.status, 502);
  assert.deepEqual(await failed.json(), { code: 'MYDOC_UNAVAILABLE' });
  const empty = await fetch(url + '/api/branches/4/services');
  assert.equal(empty.status, 200);
  assert.deepEqual(await empty.json(), { services: [] });
});

test('онлайн-список имеет свой маршрут и пустой ответ не подменяется общим каталогом', async (t) => {
  const { url, calls } = await start(t, [
    success([{ id: 4, name: 'Филиал' }]),
    success([{ id: 10, name: 'Услуга справочника', branch_id: 4 }]),
    success({ categories: [], services: [] }),
  ]);
  assert.equal((await fetch(url + '/api/branches/7/online-services')).status, 404);
  assert.deepEqual(await (await fetch(url + '/api/branches/4/services')).json(), {
    services: [{ id: 10, name: 'Услуга справочника', branchId: 4 }],
  });
  const online = url + '/api/branches/4/online-services';
  assert.deepEqual(await (await fetch(online)).json(), { services: [] });
  assert.equal((await fetch(online, { method: 'POST' })).status, 405);
  assert.deepEqual(calls, [
    '/api/branches?page=1&limit=100',
    '/api/services?branch_id=4&page=1&limit=100',
    '/api/bookingservices?branch_id=4',
  ]);
});

test('проверяет филиал онлайн-услуг и позволяет повторить чтение после сбоя', async (t) => {
  const { url } = await start(t, [
    success([{ id: 4, name: 'Филиал' }]),
    success({ services: [{ id: 11, name: 'Чужая услуга', branch_id: 5 }] }),
    success({ services: [{ id: 12, name: 'Доступная услуга', branch_id: 4, extra: 'Не передавать' }] }),
  ]);
  const online = url + '/api/branches/4/online-services';
  const failed = await fetch(online);
  assert.equal(failed.status, 502);
  assert.deepEqual(await failed.json(), { code: 'MYDOC_UNAVAILABLE' });
  assert.deepEqual(await (await fetch(online)).json(), {
    services: [{ id: 12, name: 'Доступная услуга', branchId: 4 }],
  });
});

test('читает выбранного врача и окно для точной связки без преобразования времени суток', async (t) => {
  const doctor = { id: 22, fullname: 'Тестовый врач', duration: 1800, extra: 'Не передавать' };
  const data = { date: '2026-12-12', master_id: 22, service_ids: [10],
    slots: [{ from: 30600, to: 39600, from_time: '08:30', to_time: '11:00' }] };
  const { url, calls } = await start(t, [
    success([{ id: 4, name: 'Филиал' }]),
    success([doctor]), success([doctor]), success(data),
  ]);
  const base = url + '/api/branches/4/online-services/10/staff';
  assert.deepEqual(await (await fetch(base)).json(), {
    staff: [{ id: 22, name: 'Тестовый врач', branchId: 4, durationSeconds: 1800 }],
  });
  assert.deepEqual(await (await fetch(base + '/22/windows')).json(), {
    availability: { branchId: 4, serviceId: 10, staffId: 22, date: '2026-12-12',
      timeZone: 'Asia/Almaty', durationSeconds: 1800, availableDates: [], windows: [{ from: '08:30', to: '11:00', startSeconds: 30600, endSeconds: 39600 }] },
  });
  assert.deepEqual(calls, [
    '/api/branches?page=1&limit=100',
    '/api/bookingstaff?branch_id=4&service_ids=10',
    '/api/bookingstaff?branch_id=4&service_ids=10',
    '/api/bookingavailability?branch_id=4&service_ids=10&staff_id=22',
  ]);
});

test('различает недоступного врача, пустые окна и ответ для другой услуги', async (t) => {
  const doctor = { id: 22, fullname: 'Тестовый врач' };
  const { url, calls } = await start(t, [
    success([{ id: 4, name: 'Филиал' }]),
    success([]),
    success([doctor]), success({ date: null, master_id: 22, service_ids: [10], slots: [] }),
    success([doctor]), success({ date: '2026-12-12', master_id: 22, service_ids: [99], slots: [] }),
  ]);
  const base = url + '/api/branches/4/online-services/10/staff/22/windows';
  assert.equal((await fetch(base)).status, 404);
  assert.equal(calls.length, 2);
  assert.deepEqual(await (await fetch(base)).json(), {
    availability: { branchId: 4, serviceId: 10, staffId: 22, date: null, timeZone: 'Asia/Almaty', durationSeconds: null, availableDates: [], windows: [] },
  });
  const mismatch = await fetch(base);
  assert.equal(mismatch.status, 502);
  assert.deepEqual(await mismatch.json(), { code: 'MYDOC_UNAVAILABLE' });
  assert.equal((await fetch(base, { method: 'POST' })).status, 405);
});
