import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { createCatalog, createMyDocRequest } from './catalog.mjs';
import { createCatalogServer } from './server.mjs';

const baseUrl = 'https://example.test/api/';
const token = 'fixture-token';

test('общая очередь выдерживает две секунды между запросами даже после ошибки', async () => {
  let time = 0;
  const calls = [];
  const request = createMyDocRequest({ token, baseUrl, now: () => time,
    pause: async (delay) => { time += delay; },
    fetcher: async (url) => {
      calls.push([url.pathname, time]);
      return url.pathname.endsWith('/journal') ? new Response(null, { status: 503 }) : success([]);
    },
  });
  const results = await Promise.allSettled([request('branches'), request('journal'), request('bookingstaff')]);
  assert.deepEqual(results.map(({ status }) => status), ['fulfilled', 'rejected', 'fulfilled']);
  assert.deepEqual(calls, [['/api/branches', 0], ['/api/journal', 2000], ['/api/bookingstaff', 4000]]);
});

test('справочники перечитываются на границе TTL, включая параллельные запросы', async () => {
  let time = 0;
  const calls = [];
  const catalog = createCatalog({ now: () => time, request: async (path) => {
    calls.push(path);
    const rows = path === 'branches' ? [{ id: 4, name: 'Филиал' }]
      : [{ id: 10, name: 'Услуга', branch_id: 4, cost: time ? 12000 : 10000 }];
    return success(rows).json();
  } });
  const price = async () => (await catalog.services(4))[0].cost;
  assert.deepEqual(await Promise.all([price(), price()]), [10000, 10000]);
  time = 29_999;
  assert.equal(await price(), 10000);
  time = 30_000;
  assert.deepEqual(await Promise.all([price(), price()]), [12000, 12000]);
  assert.deepEqual(calls, ['branches', 'services', 'branches', 'services']);
});

test('параллельные чтения одной области журнала используют очередь без старого ответа после записи', async () => {
  let time = 0;
  let revision = 0;
  const calls = [];
  const request = createMyDocRequest({ token, baseUrl, now: () => time, pause: async (delay) => { time += delay; },
    fetcher: async (url, { method }) => {
      calls.push([method, url.searchParams.get('branch_id'), time]);
      if (method === 'POST') revision++;
      return success([revision]);
    } });
  const first = request('journal', { branch_id: 2, patient_id: 7 });
  const sameScope = request('journal', { patient_id: 7, branch_id: 2 });
  const otherBranch = request('journal', { patient_id: 7, branch_id: 19 });
  const write = request('appointments', {}, { body: {} });
  const after = request('journal', { branch_id: 2, patient_id: 7 });
  const responses = await Promise.all([first, sameScope, otherBranch, write, after]);
  assert.deepEqual(responses.map(({ Data }) => Data[0]), [0, 0, 0, 1, 1]);
  assert.deepEqual((await request('journal', { branch_id: 2, patient_id: 7 })).Data, [1]);
  assert.deepEqual(calls, [['GET', '2', 0], ['GET', '19', 2000], ['POST', null, 4000],
    ['GET', '2', 6000], ['GET', '2', 8000]]);
});

function success(Data, TotalPages = 1, TotalCount = Data.length, Page = 1, Limit = 100) {
  return Response.json({ IsSuccess: true, Data, Pagination: { TotalPages, TotalCount, Page, Limit } });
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

test('проверка живости не вызывает MyDoc и допускает только GET', async (t) => {
  const { url, calls } = await start(t, []);
  const healthy = await fetch(url + '/healthz');
  assert.equal(healthy.status, 200);
  assert.deepEqual(await healthy.json(), { status: 'ok' });
  const invalid = await fetch(url + '/healthz', { method: 'POST' });
  assert.equal(invalid.status, 405);
  assert.equal(invalid.headers.get('allow'), 'GET');
  assert.deepEqual(calls, []);
});

test('проверяет доступ, собирает страницы, передаёт только поля каталога', async (t) => {
  const { url, calls } = await start(t, [
    success([{ id: 4, name: 'Филиал', director: 'Не передавать' }]),
    success([{ id: 10, name: 'Услуга A', branch_id: 4, solary_cost: 99 }], 2, 2, 1, 1),
    success([{ id: 11, name: 'Услуга B', branch_id: 4 }], 2, 2, 2, 1),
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

test('передаёт базовую цену, диапазон и цену у врача без внутренних сумм', async (t) => {
  const { url } = await start(t, [
    success([{ id: 4, name: 'Филиал' }]),
    success([{ id: 10, name: 'Услуга', branch_id: 4, cost: '15000.00', solary_cost: 42 }]),
    success({ services: [{ id: 10, name: 'Услуга', branch_id: 4, cost: 15000, minCost: 0, maxCost: 15000 },
      { id: 11, name: 'Другая услуга', branch_id: 4, cost: null, minCost: 700, maxCost: 600 }] }),
    success([{ id: 12, fullname: 'Доктор', cost: '10000.50' }, { id: 13, fullname: 'Врач без цены', cost: '' }]),
  ]);
  const root = url + '/api/branches/4/';
  assert.deepEqual((await (await fetch(root + 'services')).json()).services,
    [{ id: 10, name: 'Услуга', branchId: 4, cost: 15000 }]);
  assert.deepEqual((await (await fetch(root + 'online-services')).json()).services, [
    { id: 10, name: 'Услуга', branchId: 4, cost: 15000, minCost: 0, maxCost: 15000 },
    { id: 11, name: 'Другая услуга', branchId: 4 },
  ]);
  const { staff } = await (await fetch(root + 'online-services/10/staff')).json();
  assert.equal(staff[0].cost, 10000.5);
  assert.equal(Object.hasOwn(staff[1], 'cost'), false);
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
  const data = { date: '2026-12-12', master_id: 22, service_ids: [10], min_duration: 1800,
    slots: [{ from: 30600, to: 39600, from_time: '08:30', to_time: '11:00' }] };
  const { url, calls } = await start(t, [
    success([{ id: 4, name: 'Филиал' }]),
    success([doctor]), success([doctor]), success(data),
    success([{ id: 10, branch_id: 4, duration: 1800 }]),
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
    '/api/services?branch_id=4&id=10',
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
  assert.deepEqual(await (await fetch(base + '?date=2026-12-12')).json(), {
    availability: { branchId: 4, serviceId: 10, staffId: 22, date: null, timeZone: 'Asia/Almaty', durationSeconds: null, availableDates: [], windows: [] },
  });
  const mismatch = await fetch(base);
  assert.equal(mismatch.status, 502);
  assert.deepEqual(await mismatch.json(), { code: 'MYDOC_UNAVAILABLE' });
  assert.equal((await fetch(base, { method: 'POST' })).status, 405);
});

test('отказ MyDoc передаётся без исходного тела и сбрасывает ранее доступный каталог', async (t) => {
  const originalBranch = [{ id: 4, name: 'Филиал' }];
  const { url, calls } = await start(t, [
    success(originalBranch),
    success([{ id: 10, branch_id: 4, name: 'Услуга' }]),
    Response.json({ Error: 'Не раскрывать' }, { status: 403 }),
    Response.json({ Error: 'Не раскрывать' }, { status: 401 }),
    Response.json({ Error: 'Не раскрывать' }, { status: 404 }),
    success(originalBranch),
    success([{ id: 11, branch_id: 4, name: 'Новая услуга' }]),
  ]);
  const path = url + '/api/branches/4/';
  assert.deepEqual(await (await fetch(path + 'services')).json(), {
    services: [{ id: 10, branchId: 4, name: 'Услуга' }],
  });
  const forbidden = await fetch(path + 'online-services');
  assert.equal(forbidden.status, 403);
  assert.deepEqual(await forbidden.json(), { code: 'MYDOC_FORBIDDEN' });
  const unauthorized = await fetch(path + 'services');
  assert.equal(unauthorized.status, 401);
  assert.deepEqual(await unauthorized.json(), { code: 'MYDOC_UNAUTHORIZED' });
  const notFound = await fetch(url + '/api/branches');
  assert.equal(notFound.status, 404);
  assert.deepEqual(await notFound.json(), { code: 'MYDOC_NOT_FOUND' });
  assert.deepEqual(await (await fetch(path + 'services')).json(), {
    services: [{ id: 11, branchId: 4, name: 'Новая услуга' }],
  });
  assert.equal(calls.filter((call) => call.startsWith('/api/branches?')).length, 4);
});

test('отдаёт одну страницу большого справочника и отдельно сообщает об исчезнувшей странице', async (t) => {
  const rows = (start) => Array.from({ length: 100 }, (_, index) => ({
    id: start + index, name: 'Услуга ' + (start + index), branch_id: 4,
  }));
  const { url, calls } = await start(t, [
    success([{ id: 4, name: 'Филиал' }]),
    success(rows(1), 21, 2100),
    success(rows(2001), 21, 2100, 21),
    success([], 21, 2100, 22),
  ]);
  const path = url + '/api/branches/4/services';
  assert.equal((await fetch(path + '?page=0')).status, 400);
  assert.equal((await fetch(path + '?page=1&page=2')).status, 400);
  assert.equal(calls.length, 0);
  const first = await (await fetch(path + '?page=1')).json();
  assert.deepEqual(first.pagination, { page: 1, totalPages: 21, totalCount: 2100 });
  assert.equal(first.services.length, 100);
  assert.equal(calls.length, 2);
  const last = await (await fetch(path + '?page=21')).json();
  assert.deepEqual(last.pagination, { page: 21, totalPages: 21, totalCount: 2100 });
  assert.equal(last.services.at(-1).id, 2100);
  const gone = await fetch(path + '?page=22');
  assert.equal(gone.status, 409);
  assert.deepEqual(await gone.json(), { code: 'CATALOG_PAGE_CHANGED' });
  assert.deepEqual(calls, [
    '/api/branches?page=1&limit=100',
    '/api/services?branch_id=4&page=1&limit=100',
    '/api/services?branch_id=4&page=21&limit=100',
    '/api/services?branch_id=4&page=22&limit=100',
  ]);
});

test('отклоняет неверный номер, несовпадающий итог и повтор ID в полном каталоге', async (t) => {
  const a = [{ id: 4, name: 'Первый филиал' }];
  const b = [{ id: 5, name: 'Второй филиал' }];
  const { url } = await start(t, [
    success(a, 2, 2, 1, 1), success(b, 2, 2, 1, 1),
    success(a, 3, 3, 1, 1), success(b, 2, 2, 2, 1),
    success(a, 2, 2, 1, 1), success(a, 2, 2, 2, 1),
    success(a, 2, 2, 1, 1), success(b, 2, 2, 2, 1),
  ]);
  const path = url + '/api/branches';
  assert.equal((await fetch(path)).status, 502);
  assert.equal((await fetch(path)).status, 409);
  assert.equal((await fetch(path)).status, 409);
  assert.deepEqual(await (await fetch(path)).json(), { branches: [...a, ...b] });
});

test('перечитывает длительность выбранной услуги и объединяет параллельные одинаковые чтения', async () => {
  const calls = [];
  let latestDuration = 1800;
  const catalog = createCatalog({
    request: async (path) => {
      calls.push(path);
      if (path === 'branches') {
        return { Data: [{ id: 4, name: 'Филиал' }], Pagination: { TotalPages: 1, TotalCount: 1, Page: 1, Limit: 100 } };
      }
      if (path === 'bookingstaff') return { Data: [{ id: 22, fullname: 'Врач', duration: 600 }] };
      if (path === 'services') return { Data: [{ id: 10, branch_id: 4, duration: latestDuration }] };
      assert.equal(path, 'bookingavailability');
      return { Data: { date: '2026-12-12', master_id: 22, service_ids: [10], min_duration: 900,
        slots: [{ from: 30600, to: 31500, from_time: '08:30', to_time: '08:45' }] } };
    },
  });
  const read = () => catalog.windows(4, 10, 22, '2026-12-12');
  const result = await Promise.all(Array.from({ length: 5 }, read));
  assert.deepEqual(calls, ['branches', 'bookingstaff', 'bookingavailability', 'services']);
  assert.ok(result.every(({ durationSeconds }) => durationSeconds === 1800));
  latestDuration = null;
  assert.equal((await read()).durationSeconds, null);
  latestDuration = '1800';
  await assert.rejects(read(), /неверную длительность/);
  assert.equal(calls.filter((path) => path === 'bookingavailability').length, 3);
});
