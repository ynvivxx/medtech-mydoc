import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createSqliteBookingAttempts } from './booking-attempts.mjs';
import { createBooking, journalMatches } from './booking.mjs';
import { createBookingHttp } from './booking-http.mjs';
import { createCatalogServer } from './server.mjs';

const selection = { attemptId: randomUUID(), branchId: 4, serviceId: 10, staffId: 22, day: '2026-12-12', time: '10:30' };
const actor = { role: 'patient', patientId: 303, countryId: 1, sourceId: 21, branchIds: [4] };
const receipt = { id: 18, master_id: 22, patient_id: 303, day: selection.day, time_from: selection.time,
  time_to: '11:00', duration: 1800 };
const start = Date.parse('2026-12-12T10:30:00+05:00') / 1000;
const record = { id: 18, branch_id: 4, patient_id: 303, master_id: 22, rec_status: 1,
  timefrom: start, timeto: start + 1800,
  details: [{ service_id: 10, detail_status: 1, duration: 1800 }] };
const free = [{ from: 30600, to: 39600, from_time: '08:30', to_time: '11:00' }];
const success = (Data, Pagination = null) => Response.json({ IsSuccess: true, Data, Pagination });
const complete = (rows) => success(rows, { HasMore: false, TotalCount: rows.length });
const defaultJournal = () => complete([record]);
const authorizeDefault = async (session) =>
  session === 'trusted' ? actor : session === 'doctor' ? { ...actor, role: 'doctor' } : null;

function fixture(t, {
  post = () => success(receipt), journal = defaultJournal, slots = () => free,
  duration = 1800, staffDuration = duration, authorize = authorizeDefault, cost,
} = {}) {
  const directory = mkdtempSync(join(tmpdir(), 'mydoc-booking-'));
  const file = join(directory, 'attempts.db');
  const calls = [];
  const connections = new Set();
  const posts = () => calls.filter(({ method }) => method === 'POST');
  t.after(() => {
    for (const connection of connections) connection.close();
    rmSync(directory, { recursive: true, force: true });
  });

  function connect() {
    const attempts = createSqliteBookingAttempts(file);
    connections.add(attempts);
    const booking = createBooking({
      token: 'fixture-token', baseUrl: 'https://fixture.invalid/api/', authorize, attempts,
      pause: async () => {},
      fetcher: async (url, options) => {
        const route = url.pathname.split('/').pop();
        const query = Object.fromEntries(url.searchParams);
        const body = options.body ? JSON.parse(options.body) : null;
        calls.push({ route, method: options.method, query, body });
        assert.equal(options.headers.Authorization, 'fixture-token');
        if (route === 'branches') return success(
          [{ id: 4, name: 'Контрольный филиал' }, { id: 5, name: 'Второй контрольный филиал' }],
          { Page: 1, Limit: 100, TotalPages: 1, TotalCount: 2 });
        if (route === 'bookingstaff') return success([{ id: 22, fullname: 'Контрольный специалист', duration: staffDuration, cost }]);
        if (route === 'bookingavailability') return success({ date: query.datetime, master_id: 22,
          service_ids: [10], min_duration: duration, slots: slots() });
        if (route === 'services') return success([{ id: 10, branch_id: Number(query.branch_id), duration }]);
        if (route === 'appointments') return post(body);
        if (route === 'journal') return journal(query);
        throw new Error('Unexpected route');
      },
    });
    return { booking, close() { connections.delete(attempts); attempts.close(); } };
  }

  return { ...connect(), connect, calls, posts };
}

test('не отправляет POST при изменении цены, в том числе появлении ранее неизвестной цены', async (t) => {
  const { booking, posts } = fixture(t, { cost: 12000 });
  for (const quotedCost of [10000, null, 0]) {
    assert.deepEqual(await booking.confirm('trusted', { ...selection, quotedCost }), { status: 'price_changed' });
  }
  assert.deepEqual(await booking.confirm('trusted', { ...selection, quotedCost: '12000' }), { status: 'invalid' });
  assert.equal(posts().length, 0);
  assert.deepEqual(await booking.confirm('trusted', { ...selection, quotedCost: 12000 }),
    { status: 'confirmed', appointmentId: 18 });
  assert.equal(posts().length, 1);
});

test('проверяет окно, отправляет один POST и подтверждает ту же запись через журнал', async (t) => {
  const { booking, calls } = fixture(t);
  const forged = { ...selection, patientId: 999, sourceId: 111 };
  const [first, second] = await Promise.all([
    booking.confirm('trusted', forged), booking.confirm('trusted', selection),
  ]);
  assert.deepEqual(first, { status: 'confirmed', appointmentId: 18 });
  assert.deepEqual(second, first);
  assert.deepEqual(calls.map(({ route, method }) => [route, method]), [
    ['branches','GET'], ['bookingstaff','GET'], ['bookingavailability','GET'], ['services','GET'], ['appointments','POST'], ['journal','GET'],
  ]);
  assert.equal(calls[2].query.datetime, selection.day);
  assert.deepEqual(calls[4].body, { branch_id: 4, master_id: 22, service_ids: '10',
    day: selection.day, time_from: selection.time, country_id: 1, source: 21, cl_id: 303 });
  assert.deepEqual(calls[5].query, { branch_id: '4', patient_id: '303', id: '18' });
});

test('сверяет дату клиники и секунды в журнале, включая конец суток', () => {
  const day = Date.parse('2026-12-12T00:00:00+05:00') / 1000;
  const body = { day: selection.day, time_from: '10:30', branch_id: 4, cl_id: 303, master_id: 22, service_ids: '10' };
  const local = { ...record, day, timefrom: 37800, timeto: 39600 };
  assert.equal(journalMatches(local, body, 1800), true);
  assert.equal(journalMatches({ ...record, day }, body, 1800), true);
  for (const wrong of [{ day: day - 86400 }, { day: day + 86400 }, { day: undefined },
    { patient_id: 304 }, { branch_id: 5 }, { master_id: 23 }, { timeto: day + 39600 },
    { details: [{ service_id: 10, detail_status: 1, duration: 30 }] }]) {
    assert.equal(journalMatches({ ...local, ...wrong }, body, 1800), false);
  }
  assert.equal(journalMatches({ ...local, timefrom: 84600, timeto: 86400 }, { ...body, time_from: '23:30' }, 1800), true);
  assert.equal(journalMatches({ ...local, timefrom: 84600, timeto: 0 }, { ...body, time_from: '23:30' }, 1800), false);
  assert.equal(journalMatches({ ...local, timefrom: 0, timeto: 1800 }, { ...body, time_from: '00:00' }, 1800), true);
});

test('закрытый HTTP-путь подтверждает визит только после журнала и повторяет только чтение', async (t) => {
  let visible = false;
  const { booking, calls, posts } = fixture(t, { journal: () => complete(visible ? [record] : []) });
  const publicServer = createCatalogServer(null).listen(0, '127.0.0.1');
  const privateServer = createCatalogServer(null, { booking: createBookingHttp(booking) }).listen(0, '127.0.0.1');
  for (const server of [publicServer, privateServer]) {
    t.after(() => new Promise((resolve) => server.close(resolve)));
  }
  await Promise.all([once(publicServer, 'listening'), once(privateServer, 'listening')]);
  async function post(server, path, session, input = selection) {
    const headers = { 'Content-Type': 'application/json' };
    if (session) headers.Authorization = 'Bearer ' + session;
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/booking/' + path, {
      method: 'POST', headers, body: JSON.stringify(input),
    });
    return [response.status, await response.json()];
  }
  assert.deepEqual(await post(publicServer, 'confirm', 'trusted'), [404, { code: 'NOT_FOUND' }]);
  assert.deepEqual(await post(privateServer, 'confirm'), [401, { status: 'forbidden' }]);
  for (const session of ['fixture-token', 'doctor']) {
    assert.deepEqual(await post(privateServer, 'confirm', session), [403, { status: 'forbidden' }]);
  }
  assert.equal(calls.length, 0);
  assert.deepEqual(await post(privateServer, 'confirm', 'trusted', { ...selection, sourceId: 111, patientId: 999 }),
    [200, { status: 'unknown' }]);
  assert.equal(posts().length, 1);
  assert.equal(posts()[0].body.cl_id, actor.patientId);
  assert.equal(posts()[0].body.source, actor.sourceId);
  visible = true;
  assert.deepEqual(await post(privateServer, 'reconcile', 'trusted'), [200, { status: 'confirmed', appointmentId: 18 }]);
  assert.equal(calls.at(-1).route, 'journal');
  assert.equal(posts().length, 1);
});

test('без доверенной сессии, корректной даты, длительности или подходящего окна запись запрещена', async (t) => {
  const { booking, calls } = fixture(t);
  assert.deepEqual(await booking.confirm('wrong', selection), { status: 'forbidden' });
  assert.deepEqual(await booking.confirm('doctor', selection), { status: 'forbidden' });
  assert.deepEqual(await booking.confirm('trusted', { ...selection, branchId: 5 }), { status: 'forbidden' });
  assert.deepEqual(await booking.confirm('trusted', { ...selection, day: '2026-02-30' }), { status: 'invalid' });
  assert.deepEqual(await booking.confirm('trusted', { ...selection, attemptId: undefined }), { status: 'invalid' });
  assert.equal(calls.length, 0);
  assert.deepEqual(await booking.confirm('trusted', { ...selection, time: '10:31' }), { status: 'conflict' });
  assert.ok(calls.every(({ method }) => method === 'GET'));
  const missing = fixture(t, { duration: null, staffDuration: 600 });
  assert.deepEqual(await missing.booking.confirm('trusted', selection), { status: 'duration_unavailable' });
  assert.ok(missing.calls.every(({ method }) => method === 'GET'));
  const longer = fixture(t, { staffDuration: 600, slots: () => [
    { from: 37800, to: 38700, from_time: '10:30', to_time: '10:45' },
  ] });
  assert.deepEqual(await longer.booking.confirm('trusted', selection), { status: 'conflict' });
  assert.equal(longer.posts().length, 0);
});

test('после конфликта без записи тот же выбор проверяется заново', async (t) => {
  let available = false;
  let occupied = true;
  const { booking, calls, posts } = fixture(t, {
    slots: () => available ? free : [],
    post: () => occupied
      ? Response.json({ IsSuccess: false, Error: 'Выбранное время уже занято. Выберите другое.', Data: null })
      : success(receipt),
  });
  assert.deepEqual(await booking.confirm('trusted', selection), { status: 'conflict' });
  assert.equal(posts().length, 0);
  available = true;
  assert.deepEqual(await booking.confirm('trusted', selection), { status: 'conflict' });
  assert.equal(posts().length, 1);
  occupied = false;
  assert.deepEqual(await booking.confirm('trusted', selection), { status: 'confirmed', appointmentId: 18 });
  assert.equal(posts().length, 2);
  assert.equal(calls.filter(({ route }) => route === 'bookingavailability').length, 3);
});

test('при потере ответа перезапуск сверяет журнал и не отправляет второй POST', async (t) => {
  const first = fixture(t, { post: () => { throw new Error('connection lost after dispatch'); } });
  assert.deepEqual(await first.booking.confirm('trusted', selection), { status: 'unknown' });
  first.close();
  const { booking } = first.connect();
  assert.deepEqual(await booking.reconcile('trusted', selection), { status: 'unknown', candidateId: 18 });
  assert.deepEqual(await booking.confirm('trusted', selection), { status: 'unknown', candidateId: 18 });
  const freshId = { ...selection, attemptId: randomUUID() };
  assert.deepEqual(await booking.confirm('trusted', freshId), { status: 'pending_review' });
  assert.deepEqual(await booking.reconcile('trusted', freshId), { status: 'unknown', candidateId: 18 });
  assert.equal(first.posts().length, 1);
  assert.equal(first.calls.find(({ route }) => route === 'journal').query.id, undefined);
});

test('другое устройство находит прежнюю попытку; другая карта её не наследует', async (t) => {
  let visible = false;
  const first = fixture(t, {
    authorize: async (session) => session === 'first' || session === 'second' ? actor
      : session === 'different-patient' ? { ...actor, patientId: 404 } : null,
    journal: () => complete(visible ? [record] : []),
  });
  const original = { ...selection, attemptId: randomUUID() };
  assert.deepEqual(await first.booking.confirm('first', original), { status: 'unknown' });
  first.close();
  const { booking } = first.connect();
  const fresh = { ...selection, attemptId: randomUUID() };
  assert.deepEqual(await booking.reconcile('second', fresh), { status: 'unknown' });
  assert.deepEqual(await booking.reconcile('second', { ...fresh, time: '10:15' }), { status: 'pending_review' });
  assert.deepEqual(await booking.reconcile('different-patient', original), { status: 'no_attempt' });
  visible = true;
  assert.deepEqual(await booking.reconcile('second', fresh), { status: 'confirmed', appointmentId: 18 });
  assert.deepEqual(await booking.confirm('second', fresh), { status: 'pending_review' });
  assert.equal(first.posts().length, 1);
});

test('два экземпляра с одним файлом резервируют один POST на выбор', async (t) => {
  const entered = Promise.withResolvers();
  const release = Promise.withResolvers();
  const first = fixture(t, { post: async () => { entered.resolve(); await release.promise; return success(receipt); } });
  const second = first.connect();
  const booking = first.booking.confirm('trusted', selection);
  await entered.promise;
  try {
    assert.deepEqual(await second.booking.confirm('trusted', selection), { status: 'unknown', candidateId: 18 });
    assert.deepEqual(await second.booking.confirm('trusted', { ...selection, attemptId: randomUUID() }),
      { status: 'pending_review' });
  } finally {
    release.resolve();
  }
  assert.deepEqual(await booking, { status: 'confirmed', appointmentId: 18 });
  assert.deepEqual(await second.booking.reconcile('trusted', selection), { status: 'confirmed', appointmentId: 18 });
  assert.equal(first.posts().length, 1);
});

test('неопределённая запись блокирует пересечение в филиале, позволяя другое время и филиал', async (t) => {
  const { booking, posts } = fixture(t, {
    authorize: async () => ({ ...actor, branchIds: [4, 5] }),
    post: () => { throw new Error('connection lost after dispatch'); },
  });
  const fresh = { ...selection, attemptId: randomUUID() };
  assert.deepEqual(await booking.confirm('trusted', selection), { status: 'unknown' });
  assert.deepEqual(await booking.confirm('trusted', { ...fresh, time: '10:15' }), { status: 'pending_review' });
  assert.deepEqual(await booking.confirm('trusted', { ...fresh, time: '10:00' }), { status: 'unknown' });
  assert.deepEqual(await booking.confirm('trusted', { ...selection, attemptId: randomUUID(), branchId: 5 }),
    { status: 'unknown' });
  assert.equal(posts().length, 3);
});

test('отмену известного визита распознаёт по журналу и разрешает только новую попытку', async (t) => {
  let cancelled = false;
  const { booking, posts } = fixture(t, {
    post: () => success(cancelled ? { ...receipt, id: 19 } : receipt),
    journal: (query) => query.id === '19' ? complete([{ ...record, id: 19 }]) :
      complete(cancelled ? (query.rec_status === '0' ? [{ ...record, rec_status: 0 }] : []) : [record]),
  });
  assert.deepEqual(await booking.confirm('trusted', selection), { status: 'confirmed', appointmentId: 18 });
  cancelled = true;
  assert.deepEqual(await booking.confirm('trusted', { ...selection, attemptId: randomUUID() }),
    { status: 'confirmed', appointmentId: 19 });
  assert.deepEqual(await booking.confirm('trusted', selection), { status: 'cancelled', appointmentId: 18 });
  assert.deepEqual(await booking.confirm('trusted', selection), { status: 'cancelled', appointmentId: 18 });
  assert.equal(posts().length, 2);
});

test('не подтверждает чужой филиал и перечитывает журнал по известному ID после перезапуска', async (t) => {
  let first = true;
  const original = fixture(t, { journal: () => {
    if (first) {
      first = false;
      return complete([{ ...record, branch_id: 9 }]);
    }
    return defaultJournal();
  } });
  assert.deepEqual(await original.booking.confirm('trusted', selection), { status: 'unknown' });
  original.close();
  const { booking } = original.connect();
  assert.deepEqual(await booking.reconcile('trusted', selection), { status: 'confirmed', appointmentId: 18 });
  assert.equal(original.posts().length, 1);
});

test('не подтверждает длительность, время окончания или неполный журнал', async (t) => {
  const cases = [
    { post: () => success({ ...receipt, time_to: '10:35', duration: 300 }) },
    { post: () => success({ ...receipt, time_to: '10:35' }) },
    { journal: () => complete([{ ...record, timeto: start + 300 }]) },
    { journal: () => complete([{ ...record, details: [{ ...record.details[0], duration: 300 }] }]) },
    { journal: () => success([record], { HasMore: false, TotalCount: 2 }) },
  ];
  for (const options of cases) {
    const { booking, posts } = fixture(t, options);
    assert.deepEqual(await booking.confirm('trusted', selection), { status: 'unknown' });
    assert.deepEqual(await booking.confirm('trusted', selection), { status: 'unknown' });
    assert.equal(posts().length, 1);
  }
});

test('повтор с тем же ID попытки и другими параметрами отклоняется', async (t) => {
  const { booking, posts } = fixture(t);
  assert.deepEqual(await booking.confirm('trusted', selection), { status: 'confirmed', appointmentId: 18 });
  assert.deepEqual(await booking.confirm('trusted', { ...selection, time: '10:00' }), { status: 'invalid' });
  assert.deepEqual(await booking.reconcile('trusted', { ...selection, time: '10:00' }), { status: 'invalid' });
  assert.equal(posts().length, 1);
});

test('сбой проверки сессии не читает и не изменяет запись в MyDoc', async (t) => {
  const { booking, calls } = fixture(t, { authorize: () => { throw new Error('session unavailable'); } });
  assert.deepEqual(await booking.confirm('trusted', selection), { status: 'unavailable' });
  assert.deepEqual(await booking.reconcile('trusted', selection), { status: 'unavailable' });
  assert.deepEqual(calls, []);
  assert.throws(() => createBooking({ authorize: authorizeDefault }), /хранилище попыток/);
});

test('резервирование переживает завершение отдельного процесса Node', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'mydoc-booking-process-'));
  const file = join(directory, 'attempts.db');
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const module = new URL('./booking-attempts.mjs', import.meta.url).href;
  const choice = { attemptKey: 'fixture-attempt', selectionKey: 'fixture-choice', scopeKey: 'fixture-scope',
    start: 37800, end: 39600 };
  const code = `
    const [, modulePath, file, choice] = process.argv;
    const { createSqliteBookingAttempts } = await import(modulePath);
    const attempts = createSqliteBookingAttempts(file);
    const result = attempts.reserve(JSON.parse(choice));
    process.stdout.write(JSON.stringify(result));
  `;
  const processReserve = () => JSON.parse(execFileSync(process.execPath, [
    '--disable-warning=ExperimentalWarning', '--input-type=module', '--eval', code, module, file, JSON.stringify(choice),
  ], { encoding: 'utf8', windowsHide: true }));
  assert.deepEqual(processReserve(), { reserved: true });
  const reopened = processReserve();
  assert.equal(reopened.existing.attemptKey, choice.attemptKey);
  assert.equal(reopened.existing.receiptId, null);
});
