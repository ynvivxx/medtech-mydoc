import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { glob, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { chromium } from 'playwright-core';
import { createCatalog, createMyDocRequest } from '../../../backend/catalog.mjs';
import { createCatalogServer } from '../../../backend/server.mjs';
import { configureTestVisit, createTestVisit, openTestVisitProtocols } from '../../../backend/test-visit.mjs';
import { openDemoWorkspaces } from '../../../backend/demo-workspaces.mjs';
import { formatDemoDay } from '../demo.ts';

const require = createRequire(import.meta.url);
const expoRoot = fileURLToPath(new URL('..', import.meta.url));
const types = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'text/javascript'],
  ['.ttf', 'font/ttf'],
  ['.ico', 'image/x-icon'],
  ['.webp', 'image/webp'],
]);
const assets = new Map();
let browser;
let web;
let output;
let origin;
let serveCatalog;
let workspaces;
let serveDemo;
let demoDb;
let demoDir;
let serveTestVisit;
let serveBooking;

const day1 = '2026-12-12';
const day2 = '2026-12-13';
const demoNow = new Date('2026-12-31T18:59:00Z');
const bookedDay = '2027-01-01';
const bookedDayLabel = formatDemoDay(bookedDay);
const north = 'Клиника «Север»';
const south = 'Клиника «Юг»';
const branch = { id: 7, name: 'Контрольный филиал' };
const service = { id: 101, name: 'Контрольная услуга', branch_id: 7 };
const staff = { id: 333, fullname: 'Контрольный специалист', duration: 1800 };

function installFixture(overrides = {}) {
  const calls = [];
  const catalog = createCatalog({
    baseUrl: 'https://mydoc-fixture.invalid/api/',
    token: 'fixture-only',
    pause: async () => {},
    fetcher: async (url, { method }) => {
      const name = url.pathname.split('/').at(-1);
      calls.push({ name, params: new URLSearchParams(url.search), method });
      assert.equal(method, 'GET');
      const page = Number(url.searchParams.get('page'));
      const offset = (rows, count) => ({
        Data: rows,
        Pagination: { Page: page, Limit: 100, TotalCount: count, TotalPages: Math.ceil(count / 100) },
      });
      const standard = {
        branches: () => offset([branch], 1),
        services: () => offset([{ ...service, duration: 1800 }], 1),
        bookingservices: () => ({ Data: { services: [service] } }),
        bookingstaff: () => ({ Data: [staff] }),
        bookingavailability: () => {
          const day = url.searchParams.get('datetime') ?? day1;
          return {
            Data: {
              date: day,
              master_id: staff.id,
              service_ids: [service.id],
              min_duration: 1800,
              available_dates: [day1, day2],
              slots: [{ from: 32400, to: 36000, from_time: '09:00', to_time: '10:00' }],
            },
          };
        },
      };
      const result = (overrides[name] ?? standard[name])(url, offset, standard[name]);
      return result instanceof Response ? result : Response.json({ IsSuccess: true, ...result });
    },
  });
  [serveCatalog] = createCatalogServer(catalog).listeners('request');
  return calls;
}

before(async () => {
  output = await mkdtemp(join(tmpdir(), 'mydoc-web-test-'));
  demoDir = await mkdtemp(join(tmpdir(), 'mydoc-demo-test-'));
  demoDb = join(demoDir, 'review.sqlite');
  workspaces = openDemoWorkspaces(demoDb, { now: () => demoNow.valueOf() });
  [serveDemo] = createCatalogServer(null, { workspaces }).listeners('request');
  web = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, origin).pathname);
    if (path.startsWith('/api/demo/')) return serveDemo(req, res);
    if (path.startsWith('/api/booking/test-visit') && serveTestVisit) return serveTestVisit(req, res);
    if (path.startsWith('/api/booking/') && serveBooking) return serveBooking(req, res);
    if (path.startsWith('/api/')) return serveCatalog ? serveCatalog(req, res) : res.writeHead(503).end();
    const file = assets.get(path === '/' ? '/index.html' : path);
    if (!file) return res.writeHead(404).end();
    return res.writeHead(200, { 'Content-Type': file.type }).end(file.body);
  }).listen(0, '127.0.0.1');
  await once(web, 'listening');
  origin = 'http://127.0.0.1:' + web.address().port;
  await promisify(execFile)(
    process.execPath,
    [require.resolve('expo/bin/cli'), 'export', '--platform', 'web', '--max-workers', '2', '--output-dir', output],
    {
      cwd: expoRoot,
      timeout: 90_000,
      env: { ...process.env, CI: '1', EXPO_NO_TELEMETRY: '1', EXPO_PUBLIC_CATALOG_URL: origin,
        EXPO_PUBLIC_MYDOC_TEST_VISIT: '1', MYDOC_API_TOKEN: '', MYDOC_TEST_VISIT: '', MYDOC_TEST_VISIT_CODE: '',
        MYDOC_TEST_VISIT_ADDITIONAL: '', MYDOC_TEST_BOOKING: '', MYDOC_TEST_BOOKING_CODE: '', MYDOC_TEST_BOOKING_DB: '' },
    },
  );
  for await (const name of glob('**/*', { cwd: output })) {
    const type = types.get(extname(name));
    if (type) assets.set('/' + name.replaceAll('\\', '/'), { type, body: await readFile(join(output, name)) });
  }
  browser = await chromium.launch(
    process.env.MYDOC_TEST_BROWSER
      ? { executablePath: process.env.MYDOC_TEST_BROWSER }
      : process.platform === 'win32'
        ? { channel: 'msedge' }
        : {},
  );
});

after(async () => {
  if (browser) await browser.close();
  if (web) await new Promise((resolve) => web.close(resolve));
  workspaces?.close();
  if (demoDir) await rm(demoDir, { recursive: true, force: true });
  if (output) await rm(output, { recursive: true, force: true });
});

const button = (page, name) => page.getByRole('button', { name, exact: typeof name === 'string' });
const click = (page, name) => button(page, name).click();
const show = (page, text) => page.getByText(text, { exact: typeof text === 'string' }).first().waitFor();
const back = (page) => click(page, 'Назад');

async function screenshot(page, name) {
  const directory = process.env.MYDOC_SCREENSHOT_DIR;
  if (!directory) return;
  await mkdir(directory, { recursive: true });
  await page.waitForTimeout(250);
  await page.screenshot({ path: join(directory, name + '.png') });
}

test('контрольная запись: каталог, один synthetic POST, восстановление статуса и список визитов', async (t) => {
  installFixture();
  const patientCode = randomBytes(32).toString('base64url');
  const dispatchCode = randomBytes(32).toString('base64url');
  const doctorCode = randomBytes(32).toString('base64url');
  const visit = { code: patientCode, appointmentId: 18, patientId: 303, branchId: 7, staffId: 333,
    serviceId: 101, day: day1, time: '08:00', duration: 1800 };
  const config = { code: dispatchCode, file: join(demoDir, 'booking-attempts-test.sqlite'), sourceId: 57, countryId: 1,
    serviceId: 101, staffId: 333, day: day2, time: '09:00' };
  const old = { id: 18, branch_id: 7, patient_id: 303, master_id: 333, rec_status: 1,
    day: 1797015600, timefrom: 28800, timeto: 30600, details: [{ service_id: 101, detail_status: 1, duration: 1800 }] };
  const next = { ...old, id: 19, day: 1797102000, timefrom: 32400, timeto: 34200 };
  const calls = [];
  let created = false;
  let journalStaff = 333;
  const request = createMyDocRequest({ token: 'fixture-booking-token', baseUrl: 'https://fixture.invalid/api/',
    pause: async () => {}, fetcher: async (url, options) => {
      const name = url.pathname.split('/').at(-1);
      const query = Object.fromEntries(url.searchParams);
      const body = options.body ? JSON.parse(options.body) : undefined;
      calls.push({ name, method: options.method, body, query });
      const success = (Data, Pagination = null) => Response.json({ IsSuccess: true, Data, Pagination });
      if (name === 'branches') return success([branch], { Page: 1, Limit: 100, TotalCount: 1, TotalPages: 1 });
      if (name === 'bookingstaff') return success([staff]);
      if (name === 'services') return success([{ id: 101, branch_id: branch.id, duration: 1800 }]);
      if (name === 'journalpayments') {
        const payments = query.record_id === '19' && created ?
          [{ id: 210, branch_id: 7, client_id: 303, record_id: 19, status: 1, operation_type: 'income', money: 8000 }] : [];
        return success(payments, { HasMore: false, TotalCount: payments.length });
      }
      if (name === 'bookingavailability') return success({ date: day2, master_id: 333, service_ids: [101],
        min_duration: 1800, slots: [{ from: 32400, to: 36000, from_time: '09:00', to_time: '10:00' }] });
      if (name === 'appointments') {
        assert.equal(created, false);
        created = true;
        return success({ id: 19, patient_id: 303, master_id: 333, day: day2, time_from: '09:00', time_to: '09:30', duration: 1800 });
      }
      assert.equal(name, 'journal');
      const data = query.id === '18' ? [old] : created ? [{ ...next, master_id: journalStaff }] : [];
      return success(data, { HasMore: false, TotalCount: data.length });
    },
  });
  let routes;
  function start() {
    const { code: _patientCode, ...receipt } = visit;
    const { code: _bookingCode, file, ...selection } = config;
    routes = configureTestVisit(request, { MYDOC_TEST_VISIT: JSON.stringify(receipt), MYDOC_TEST_VISIT_CODE: patientCode,
      MYDOC_TEST_VISIT_DOCTOR_CODE: doctorCode, MYDOC_TEST_VISIT_PROTOCOL_DB: join(demoDir, 'new-visit-protocol.sqlite'),
      MYDOC_TEST_BOOKING: JSON.stringify(selection), MYDOC_TEST_BOOKING_CODE: dispatchCode, MYDOC_TEST_BOOKING_DB: file },
    { now: () => Date.parse('2026-12-12T00:00:00Z') });
    [serveBooking] = createCatalogServer(null, routes).listeners('request');
    serveTestVisit = serveBooking;
  }
  start();
  t.after(() => { routes.close(); serveBooking = undefined; serveTestVisit = undefined; });
  const selection = { branchId: 7, serviceId: 101, staffId: 333, day: day2, time: '09:00',
    attemptId: 'b1da8aa7-e5a6-4bed-a755-3aa8b47bb912' };
  async function submit(code, fields = selection) {
    return fetch(origin + '/api/booking/confirm', { method: 'POST',
      headers: { Authorization: 'Bearer ' + code, 'Content-Type': 'application/json' }, body: JSON.stringify(fields) });
  }
  assert.equal((await submit(patientCode)).status, 403);
  assert.equal((await submit(dispatchCode, { ...selection, branchId: 8 })).status, 403);
  assert.equal((await submit(dispatchCode, { ...selection, staffId: 334 })).status, 403);
  assert.equal((await submit(dispatchCode, { ...selection, day: day1, time: '08:00' })).status, 403);
  assert.equal(calls.length, 0);
  const page = await open(t);
  await screenshot(page, '01-login');
  async function enter(target, code = dispatchCode, heading = 'Главная') {
    await target.getByLabel('Код доступа').fill(code);
    await click(target, 'Войти');
    await show(target, heading);
  }
  await enter(page);
  await show(page, 'У вас пока нет предстоящих визитов');
  await screenshot(page, '02-patient-home');
  await click(page, 'Медкарта');
  await click(page, 'Анализы');
  await show(page, 'Результаты пока недоступны.');
  await screenshot(page, '11-empty-results');
  await click(page, 'Документы');
  await show(page, 'Документы, фото и видео пока недоступны.');
  await screenshot(page, '12-empty-documents');
  await click(page, 'Запись');
  await click(page, branch.name);
  await click(page, service.name);
  await click(page, staff.fullname);
  await show(page, 'Свободные окна');
  await click(page, '13.12.2026');
  await page.getByRole('textbox', { name: 'Время начала' }).fill('09:00');
  await back(page);
  await click(page, staff.fullname);
  assert.equal(await page.getByRole('textbox', { name: 'Время начала' }).inputValue(), '09:00');
  await screenshot(page, '03-availability');
  const readOnly = await open(t);
  await enter(readOnly, patientCode);
  await click(readOnly, 'Запись');
  await click(readOnly, branch.name);
  await click(readOnly, service.name);
  await click(readOnly, staff.fullname);
  await click(readOnly, '13.12.2026');
  await readOnly.getByRole('textbox', { name: 'Время начала' }).fill('09:00');
  await click(readOnly, 'Далее');
  await click(readOnly, 'Ввести код записи');
  await readOnly.getByLabel('Код записи пациента').fill(patientCode);
  await click(readOnly, 'Проверить код записи');
  await show(readOnly, /Этот код не даёт доступа к отправке записи/);
  assert.equal(await button(readOnly, 'Подтвердить запись').count(), 0);
  await readOnly.getByLabel('Код записи пациента').fill(dispatchCode);
  await click(readOnly, 'Проверить код записи');
  await button(readOnly, 'Подтвердить запись').waitFor();

  const guest = await open(t);
  await click(guest, 'Найти время приёма');
  await click(guest, branch.name);
  await click(guest, service.name);
  await click(guest, staff.fullname);
  await click(guest, '13.12.2026');
  await guest.getByRole('textbox', { name: 'Время начала' }).fill('09:00');
  await click(guest, 'Далее');
  assert.equal(await button(guest, 'Подтвердить запись').count(), 0);
  await screenshot(guest, '16-guest-booking-login');
  await click(guest, 'Войти для записи');
  await guest.getByLabel('Код записи пациента').fill(doctorCode);
  await click(guest, 'Проверить код записи');
  await show(guest, /Этот код не даёт доступа к отправке записи/);
  await guest.getByLabel('Код записи пациента').fill(dispatchCode);
  const beforeBookingSchedule = guest.waitForResponse((response) => response.url().endsWith('/test-visit/schedule'));
  await click(guest, 'Проверить код записи');
  await show(guest, /13\.12\.2026, 09:00/);
  await button(guest, 'Подтвердить запись').waitFor();
  const beforeBooking = await (await beforeBookingSchedule).json();
  assert.ok(!beforeBooking.visits.some(({ appointmentId }) => appointmentId === 19));
  await screenshot(guest, '04-booking-review');
  assert.equal(calls.filter(({ method }) => method === 'POST').length, 0);
  await guest.route('**/api/booking/confirm', async (route) => {
    const response = await route.fetch();
    assert.deepEqual(await response.json(), { status: 'confirmed', appointmentId: 19 });
    await route.abort('connectionreset');
  }, { times: 1 });
  await click(guest, 'Подтвердить запись');
  await show(guest, /Результат пока неизвестен/);
  await click(guest, 'Проверить статус записи');
  await show(guest, 'Запись подтверждена в журнале MyDoc. Номер визита: 19');
  await back(guest);
  await show(guest, 'Свободные окна');
  await guest.evaluate(() => window.history.forward());
  await show(guest, 'Запись подтверждена в журнале MyDoc. Номер визита: 19');
  assert.equal(await button(guest, 'Подтвердить запись').count(), 0);
  await click(guest, 'Визиты');
  await show(guest, 'Мои визиты');
  await show(guest, /13\.12\.2026, 09:00/);
  await screenshot(guest, '05-visits');
  await click(guest, /13\.12\.2026, 09:00/);
  await show(guest, 'Визит №19 · MyDoc');
  assert.equal(await button(guest, 'Добавить в календарь').count(), 0);
  const beforeVisit = new Date('2026-12-11T05:00:00Z');
  await guest.clock.setFixedTime(beforeVisit);
  await click(guest, 'Обновить визит');
  await show(guest, 'Подготовка к визиту');
  const question = guest.getByRole('textbox', { name: 'Вопрос врачу' });
  await question.fill('   ');
  assert.equal(await button(guest, 'Добавить вопрос').isEnabled(), false);
  assert.equal(await question.getAttribute('maxlength'), '160');
  await guest.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith('mydoc:visit-questions:')) {
        Storage.prototype.setItem = original;
        throw new Error('Storage unavailable');
      }
      return original.call(this, key, value);
    };
  });
  await question.fill('Где проходит приём?');
  await click(guest, 'Добавить вопрос');
  await show(guest, 'Не удалось сохранить изменения. Попробуйте ещё раз.');
  assert.equal(await question.inputValue(), 'Где проходит приём?');
  await click(guest, 'Добавить вопрос');
  await show(guest, 'Где проходит приём?');
  await question.fill('Когда прийти?');
  await click(guest, 'Добавить вопрос');
  await click(guest, 'Изменить вопрос 1');
  await question.fill('Как найти кабинет?');
  await click(guest, 'Сохранить вопрос');
  await click(guest, 'Удалить вопрос 2');
  await button(guest, 'Удалить вопрос 2').waitFor({ state: 'detached' });
  const [calendar] = await Promise.all([guest.waitForEvent('download'), click(guest, 'Добавить в календарь')]);
  const calendarText = await readFile(await calendar.path(), 'utf8');
  assert.match(calendarText, /DTSTART:20261213T040000Z\s+DTEND:20261213T043000Z/);
  assert.doesNotMatch(calendarText, /Как найти кабинет|Когда прийти/);
  const browserBack = () => guest.evaluate(() => new Promise((resolve) => {
    window.addEventListener('popstate', (event) => resolve(event.state), { once: true });
    window.history.back();
  }));
  await browserBack();
  await show(guest, 'Мои визиты');
  const dashboardHistory = await browserBack();
  const dashboardHeading = guest.getByRole('heading', { name: 'Главная', exact: true });
  await dashboardHeading.waitFor();
  const oldGuestHistory = await browserBack();
  assert.notEqual(oldGuestHistory.myDocSession, dashboardHistory.myDocSession);
  await dashboardHeading.waitFor();
  assert.equal(await button(guest, 'Подтвердить запись').count(), 0);
  await click(guest, 'Запись');
  await show(guest, 'Выберите филиал');
  await browserBack();
  await dashboardHeading.waitFor();
  await guest.reload();
  await enter(guest);
  await click(guest, 'Визиты');
  await click(guest, /12\.12\.2026, 08:00/);
  await show(guest, 'Добавьте вопросы, которые хотите задать на приёме');
  await back(guest);
  await click(guest, /13\.12\.2026, 09:00/);
  await show(guest, 'Как найти кабинет?');
  await guest.reload();
  await guest.getByLabel('Код доступа').fill(patientCode);
  await click(guest, 'Войти');
  await show(guest, 'Главная');
  await click(guest, 'Визиты');
  await click(guest, /13\.12\.2026, 09:00/);
  await show(guest, 'Добавьте вопросы, которые хотите задать на приёме');
  assert.equal(await guest.getByText('Как найти кабинет?', { exact: true }).count(), 0);
  const sameVisit = origin + '/api/booking/test-visit?branchId=7&appointmentId=19';
  const forCode = (code) => ({ headers: { Authorization: 'Bearer ' + code } });
  assert.equal((await fetch(sameVisit, forCode(patientCode))).status, 200);
  assert.equal((await fetch(sameVisit, forCode(doctorCode))).status, 200);
  const doctorSchedule = await fetch(origin + '/api/booking/test-visit/schedule', forCode(doctorCode)).then((r) => r.json());
  assert.ok(doctorSchedule.visits.some(({ appointmentId }) => appointmentId === 19));
  const firstDoctor = await open(t);
  await enter(firstDoctor, doctorCode, 'Расписание');
  await click(firstDoctor, '13.12.2026');
  await click(firstDoctor, /13\.12\.2026, 09:00/);
  await show(firstDoctor, 'Визит №19 · MyDoc');
  await click(firstDoctor, 'Заполнить протокол');
  await firstDoctor.getByLabel('Заключение', { exact: true }).fill('Протокол именно нового визита.');
  await firstDoctor.getByLabel('Рекомендации', { exact: true }).fill('Рекомендации сохранены локально.');
  await click(firstDoctor, 'Сохранить протокол');
  await show(firstDoctor, 'Заключение: Протокол именно нового визита.');
  const write = calls.filter(({ method }) => method === 'POST');
  assert.deepEqual(write, [{ name: 'appointments', method: 'POST', query: {}, body: { branch_id: 7, master_id: 333,
    service_ids: '101', day: day2, time_from: '09:00', country_id: 1, source: 57, cl_id: 303 } }]);
  assert.ok(calls.some(({ name, query }) => name === 'journal' && query.id === '19' && query.patient_id === '303'));
  routes.close();
  start();
  const doctor = await open(t);
  await doctor.getByLabel('Код доступа').fill(doctorCode);
  await click(doctor, 'Войти');
  await show(doctor, 'Расписание');
  await click(doctor, '13.12.2026');
  await click(doctor, /13\.12\.2026, 09:00/);
  await show(doctor, 'Визит №19 · MyDoc');
  assert.equal(await doctor.getByText('Мои вопросы врачу', { exact: true }).count(), 0);
  await show(doctor, 'Заключение: Протокол именно нового визита.');
  const otherScope = origin + '/api/booking/test-visit?branchId=8&appointmentId=19';
  assert.equal((await fetch(otherScope, { headers: { Authorization: 'Bearer ' + doctorCode } })).status, 403);
  const independent = await open(t);
  await independent.clock.setFixedTime(beforeVisit);
  await independent.getByLabel('Код доступа').fill(patientCode);
  await click(independent, 'Войти');
  await show(independent, 'Главная');
  await click(independent, 'Визиты');
  await click(independent, /13\.12\.2026, 09:00/);
  await show(independent, 'Визит №19 · MyDoc');
  await show(independent, 'Заключение: Протокол именно нового визита.');
  await show(independent, 'Добавьте вопросы, которые хотите задать на приёме');
  const visitUrl = origin + '/api/booking/test-visit?branchId=7&appointmentId=19';
  assert.equal((await fetch(visitUrl, { headers: { Authorization: 'Bearer ' + randomBytes(32).toString('base64url') } })).status, 401);
  journalStaff = 334;
  assert.equal((await fetch(visitUrl, { headers: { Authorization: 'Bearer ' + doctorCode } })).status, 403);
  const schedule = await fetch(origin + '/api/booking/test-visit/schedule', {
    headers: { Authorization: 'Bearer ' + doctorCode },
  });
  assert.deepEqual((await schedule.json()).visits.map(({ appointmentId }) => appointmentId), [18]);
  journalStaff = 333;
  await back(independent);
  await click(independent, 'Профиль');
  await click(independent, 'Платежи');
  await show(independent, 'Визит №19');
  await show(independent, /Платёж · 8\s000 ₸/);
  assert.ok(calls.some(({ name, query }) => name === 'journalpayments' && query.record_id === '19' &&
    query.client_id === '303' && query.branch_id === '7'));
  await submit(dispatchCode, { ...selection, patientId: 777, sourceId: 777 });
  assert.equal(calls.filter(({ method }) => method === 'POST').length, 1);
});

async function open(t, size = { width: 390, height: 844 }) {
  const page = await browser.newPage({ viewport: size, isMobile: true, hasTouch: true });
  await page.clock.setFixedTime(demoNow);
  t.after(() => page.close());
  page.setDefaultTimeout(7500);
  await page.goto(origin);
  return page;
}

async function openShared(page, code) {
  await click(page, 'Учебный режим');
  await click(page, 'Совместная проверка по коду');
  await page.getByLabel('Код учебного кабинета').fill(code);
  await click(page, 'Открыть учебный кабинет');
}

const liveTestVisit = process.env.MYDOC_TEST_VISIT && process.env.MYDOC_API_TOKEN;

test('журнал кабинета читает две страницы, закрывает отозванный доступ и маркирует старые данные', async (t) => {
  installFixture();
  const code = randomBytes(32).toString('base64url');
  const doctorCode = randomBytes(32).toString('base64url');
  const store = openTestVisitProtocols(join(demoDir, 'scoped-journal.sqlite'));
  const row = { id: 18, branch_id: 7, patient_id: 303, master_id: 333, rec_status: 1, status: 1,
    day: day1, timefrom: 28800, timeto: 30600,
    details: [{ service_id: 101, detail_status: 1, duration: 1800, cost: 12000 }] };
  const second = { ...row, id: 19, timefrom: 32400, timeto: 34200 };
  const reads = [];
  let examState = 'ready';
  const request = async (path, query) => {
    if (path === 'patient-seeing') {
      assert.deepEqual(query, { id: 51, patient_id: 303, branch_id: 7, status: 1 });
      const exam = { id: 51, patient_id: 303, branch_id: 7, status: 1, user_id: 333, create_date: 1797015600 };
      const rows = examState === 'empty' ? [] : [{ ...exam, status: examState === 'draft' ? 0 : 1 }];
      return { IsSuccess: true, Data: rows, Pagination: { TotalCount: rows.length, HasMore: false } };
    }
    if (path !== 'journal') return { IsSuccess: false };
    reads.push(query);
    const rows = query.id ? [row, second].filter(({ id }) => id === query.id) : query.cursor ? [second] : [row];
    return { IsSuccess: true, Data: rows, Pagination: query.id || query.cursor ?
      { TotalCount: query.id ? rows.length : 2, HasMore: false } :
      { TotalCount: 2, HasMore: true, NextCursor: 'page-2' } };
  };
  const testVisit = createTestVisit(request, { code, doctorCode, protocols: store, branchId: 7, staffId: 333,
    patientId: 303, appointmentId: 18, serviceId: 101, day: day1, time: '08:00', duration: 1800,
    journalDays: [day1], examIds: [51] });
  [serveTestVisit] = createCatalogServer(null, { testVisit }).listeners('request');
  t.after(() => { serveTestVisit = undefined; store.close(); });
  const schedule = origin + '/api/booking/test-visit/schedule';
  for (const accessCode of [code, doctorCode]) {
    const headers = { Authorization: 'Bearer ' + accessCode };
    const response = await fetch(schedule, { headers });
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).visits.map(({ appointmentId }) => appointmentId), [18, 19]);
    assert.equal((await fetch(schedule + '?patient_id=999', { headers })).status, 403);
  }
  assert.equal(reads.filter(({ cursor, patient_id, master_id, branch_id }) =>
    cursor === 'page-2' && patient_id === 303 && master_id === 333 && branch_id === 7).length, 2);
  const details = await fetch(origin + '/api/booking/test-visit?branchId=7&appointmentId=19', {
    headers: { Authorization: 'Bearer ' + code },
  });
  assert.equal(details.status, 200);
  const found = await details.json();
  assert.equal(found.status, 'confirmed');
  assert.equal(found.appointmentId, 19);
  const examsUrl = origin + '/api/booking/test-visit/exams';
  assert.equal((await fetch(examsUrl, { headers: { Authorization: 'Bearer ' + doctorCode } })).status, 403);
  assert.equal((await fetch(examsUrl + '?id=52', { headers: { Authorization: 'Bearer ' + code } })).status, 403);
  const page = await open(t);
  async function signIn(accessCode) {
    await page.getByLabel('Код доступа').fill(accessCode);
    await click(page, 'Войти');
  }
  await signIn(code);
  await click(page, 'Медкарта');
  await click(page, 'Осмотры');
  await show(page, 'Осмотр №51');
  await page.route('**/api/booking/test-visit/exams', (route) => route.fulfill({ json: { exams: [
    { id: 51, branchId: 7, createdAt: 1797015600 }, { id: 52, branchId: 7, createdAt: 8_640_000_000_001 },
  ] } }), { times: 1 });
  await click(page, 'Протоколы');
  await click(page, 'Осмотры');
  await show(page, 'Не удалось загрузить осмотры.');
  assert.equal(await page.getByText('Осмотр №51', { exact: true }).count(), 0);
  await click(page, 'Повторить');
  await show(page, 'Осмотр №51');
  examState = 'draft';
  await click(page, 'Протоколы');
  await click(page, 'Осмотры');
  await show(page, 'Не удалось загрузить осмотры.');
  examState = 'empty';
  await click(page, 'Повторить');
  await show(page, 'Готовых осмотров пока нет.');
  await click(page, 'Визиты');
  await click(page, /12\.12\.2026, 09:00/);
  await show(page, 'Визит №19 · MyDoc');
  await back(page);
  await page.route('**/api/booking/test-visit/schedule', (route) => route.abort('connectionreset'), { times: 1 });
  await click(page, 'Обновить');
  await show(page, /Ранее загруженные данные.*UTC\+5/);
  await show(page, /12\.12\.2026, 09:00/);
  await click(page, 'Повторить');
  await page.getByText(/Ранее загруженные данные/).waitFor({ state: 'detached' });
  await button(page, 'Обновить').waitFor();
  await page.route('**/api/booking/test-visit/schedule', (route) => route.fulfill({ status: 403 }), { times: 1 });
  await click(page, 'Обновить');
  await show(page, 'Доступ к кабинету завершён');
  assert.equal(await page.getByText(/12\.12\.2026, 09:00/).count(), 0);
  await click(page, 'Войти повторно');
  await signIn(doctorCode);
  await show(page, 'Расписание');
  await click(page, '12.12.2026');
  await page.route('**/api/booking/test-visit/schedule', (route) => route.fulfill({ status: 401 }), { times: 1 });
  await click(page, 'Обновить');
  await show(page, 'Код больше не действует.');
  assert.equal(await page.getByText(/12\.12\.2026, 09:00/).count(), 0);
});

test('кабинет врача: расписание MyDoc и отдельный протокол нового визита', async (t) => {
  const live = liveTestVisit && process.env.MYDOC_TEST_VISIT_ADDITIONAL;
  const visit = live ? JSON.parse(process.env.MYDOC_TEST_VISIT) : {
    appointmentId: 18, patientId: 303, branchId: 4, staffId: 22, serviceId: 10,
    day: '2026-12-12', time: '08:00', duration: 1800,
  };
  const next = live ? JSON.parse(process.env.MYDOC_TEST_VISIT_ADDITIONAL)[0] : {
    appointmentId: 19, serviceId: 10, day: '2026-12-13', time: '08:00', duration: 1800,
  };
  const nextDate = next.day.split('-').reverse().join('.');
  const nextLabel = nextDate + ', ' + next.time;
  const code = randomBytes(32).toString('base64url');
  const doctorCode = randomBytes(32).toString('base64url');
  const calls = [];
  const row = { id: visit.appointmentId, branch_id: visit.branchId, patient_id: visit.patientId,
    master_id: visit.staffId, rec_status: 1, status: 1, day: 1797015600, timefrom: 28800, timeto: 30600,
    details: [{ service_id: visit.serviceId, detail_status: 1, duration: 1800, cost: '15000' }] };
  const upstream = live ? createMyDocRequest({ token: process.env.MYDOC_API_TOKEN,
    baseUrl: 'https://api.my-doc.kz/api/' }) : async (route, query) => {
    const Data = route === 'journal' ? [query.id === next.appointmentId ? { ...row, id: next.appointmentId, day: 1797102000 } : row] :
      route === 'patients' ? [{ id: visit.patientId, branch_id: visit.branchId, fio: 'DO_NOT_RETURN' }] : route === 'journalpayments' ? [] :
      [{ branch_id: visit.branchId, doc_id: visit.staffId, day: query.day, time_from: 28800, time_to: 46800 },
        { branch_id: visit.branchId, doc_id: visit.staffId, day: query.day, time_from: 50400, time_to: 72000 }];
    return { IsSuccess: true, Data, Pagination: { TotalCount: Data.length, Page: 1, TotalPages: 1, HasMore: false } };
  };
  const recorder = async (...args) => { calls.push(args); return upstream(...args); };
  const filename = join(demoDir, 'doctor-allowed-visits.sqlite');
  let store = openTestVisitProtocols(filename);
  function connect() {
    const testVisit = createTestVisit(recorder, { ...visit, additional: [next], code, doctorCode, protocols: store });
    [serveTestVisit] = createCatalogServer(null, { testVisit }).listeners('request');
  }
  connect();
  t.after(() => { serveTestVisit = undefined; store.close(); });
  const endpoint = origin + '/api/booking/test-visit';
  const query = `?branchId=${visit.branchId}&appointmentId=${next.appointmentId}`;
  assert.equal((await fetch(endpoint + '/context' + query, { headers: { Authorization: 'Bearer ' + code } })).status, 403);
  assert.equal((await fetch(endpoint + '/payments', { headers: { Authorization: 'Bearer ' + doctorCode } })).status, 403);
  assert.equal((await fetch(endpoint + '/payments' + query, { headers: { Authorization: 'Bearer ' + code } })).status, 403);
  assert.equal((await fetch(endpoint + '/context?branchId=999&appointmentId=' + next.appointmentId,
    { headers: { Authorization: 'Bearer ' + doctorCode } })).status, 403);
  assert.equal((await fetch(endpoint + '?branchId=' + visit.branchId + '&appointmentId=999',
    { headers: { Authorization: 'Bearer ' + doctorCode } })).status, 403);
  assert.equal(calls.length, 0);
  async function enter(access, heading) {
    const page = await open(t);
    page.setDefaultTimeout(25_000);
    await page.getByLabel('Код доступа').fill(access);
    await click(page, 'Войти');
    await show(page, heading);
    await show(page, 'MyDoc · тестовый доступ');
    if (access === doctorCode) {
      if (!live) {
        await show(page, 'На эту дату приёмов нет');
        await screenshot(page, '13-empty-schedule');
      }
      await click(page, nextDate);
      if (!live) await show(page, 'Рабочее время: 08:00–13:00, 14:00–20:00');
      await screenshot(page, '07-doctor-schedule');
      await click(page, 'Пациенты');
      await click(page, 'Тестовая карта пациента');
      await show(page, 'Карточка пациента');
      await screenshot(page, '08-patient-card');
    } else {
      await click(page, 'Медкарта');
      await show(page, nextLabel);
      await screenshot(page, '06-medical-record');
    }
    await page.getByRole('button', { name: nextLabel }).click();
    return page;
  }
  const doctor = await enter(doctorCode, 'Расписание');
  await show(doctor, 'Протокол хранится в приложении');
  await show(doctor, /Ожидание · 15\s000 ₸/);
  assert.equal(await doctor.getByText('DO_NOT_RETURN').count(), 0);
  await click(doctor, 'Заполнить протокол');
  await doctor.getByLabel('Заключение', { exact: true }).fill('Учебный протокол выбранного визита');
  await screenshot(doctor, '09-protocol-draft');
  await doctor.route('**/api/booking/test-visit/protocol?*', async (route) => {
    assert.equal((await route.fetch()).status(), 200);
    await route.abort('connectionreset');
  }, { times: 1 });
  await click(doctor, 'Сохранить протокол');
  await show(doctor, 'Не удалось подключиться. Проверьте интернет и повторите.');
  await click(doctor, 'Повторить');
  await show(doctor, 'Заключение: Учебный протокол выбранного визита');
  await show(doctor, 'Редактировать протокол');
  store.close();
  store = openTestVisitProtocols(filename);
  connect();
  const patient = await enter(code, 'Главная');
  await show(patient, 'Заключение: Учебный протокол выбранного визита');
  await screenshot(patient, '10-saved-protocol');
  assert.equal(await button(patient, 'Редактировать протокол').count(), 0);
  const [download] = await Promise.all([patient.waitForEvent('download'), click(patient, 'Скачать протокол')]);
  assert.equal(download.suggestedFilename(), 'mydoc-training-' + next.appointmentId + '.txt');
  const text = await readFile(await download.path(), 'utf8');
  assert.match(text, /^Учебный протокол · Синтетические данные/);
  assert.ok(text.includes('Визит MyDoc №' + next.appointmentId) && text.includes('Учебный протокол выбранного визита'));
  assert.ok(!text.includes('Пациент:') && !text.includes(code) && !text.includes(doctorCode));
  assert.equal(store.read([visit.branchId, next.appointmentId, visit.patientId]).revision, 1);
  assert.equal(store.read([visit.branchId, visit.appointmentId, visit.patientId]).revision, 0);
  await back(patient);
  await click(patient, 'Профиль');
  await patient.route('**/api/booking/test-visit/payments', (route) => route.abort('connectionreset'), { times: 1 });
  await click(patient, 'Платежи');
  await show(patient, 'Нет связи с сервером платежей.');
  await patient.route('**/api/booking/test-visit/payments', (route) => route.fulfill({ status: 503 }), { times: 1 });
  await click(patient, 'Повторить');
  await show(patient, 'Не удалось прочитать платежи MyDoc.');
  await click(patient, 'Повторить');
  await show(patient, 'По этим визитам MyDoc не вернул платежей.');
  await back(patient);
  await patient.route('**/api/booking/test-visit/payments', (route) => route.fulfill({ json: { payments: [], unavailable: 1 } }),
    { times: 1 });
  await click(patient, 'Платежи');
  await show(patient, 'Часть истории платежей не удалось подтвердить.');
  assert.equal(await patient.getByText('По этим визитам MyDoc не вернул платежей.', { exact: true }).count(), 0);
  await back(patient);
  await patient.route('**/api/booking/test-visit/payments', (route) => route.fulfill({ status: 403 }), { times: 1 });
  await click(patient, 'Платежи');
  await show(patient, 'История платежей недоступна для этого кода.');
  assert.ok(calls.some(([route, query]) => route === 'worktime' && query.doc_id === visit.staffId && query.branch_id === visit.branchId));
  assert.ok(calls.every(([route, query, options]) => ['journal', 'patients', 'worktime', 'journalpayments'].includes(route) &&
    query.branch_id === visit.branchId && options === undefined));
});

for (const live of [false, true]) {
  test(`контрольный визит: ${live ? 'живое чтение MyDoc' : 'проверка доступа и серверной области'}`,
    { skip: live && !liveTestVisit }, async (t) => {
      const code = randomBytes(32).toString('base64url');
      const doctorCode = randomBytes(32).toString('base64url');
      const visit = live ? JSON.parse(process.env.MYDOC_TEST_VISIT) : {
        appointmentId: 18, patientId: 303, branchId: 4, staffId: 22, serviceId: 10,
        day: '2026-12-12', time: '08:00', duration: 1800,
      };
      const dateLabel = visit.day.split('-').reverse().join('.');
      const visitLabel = dateLabel + ', ' + visit.time;
      const visitButton = (target) => target.getByRole('button', { name: visitLabel });
      const calls = [];
      const upstream = live ? createMyDocRequest({ token: process.env.MYDOC_API_TOKEN,
        baseUrl: 'https://api.my-doc.kz/api/' }) : async () => ({ IsSuccess: true,
        Data: [{ id: 18, branch_id: 4, patient_id: 303, master_id: 22, rec_status: 1,
          day: 1797015600, timefrom: 28800, timeto: 30600,
          details: [{ service_id: 10, detail_status: 1, duration: 1800 }] }],
        Pagination: { TotalCount: 1, HasMore: false },
      });
      const filename = join(demoDir, live ? 'live-protocol.sqlite' : 'fixture-protocol.sqlite');
      let store = openTestVisitProtocols(filename);
      const recorder = async (...args) => {
        calls.push(args);
        return upstream(...args);
      };
      function connect() {
        const testVisit = createTestVisit(recorder, { ...visit, code, doctorCode, protocols: store });
        [serveTestVisit] = createCatalogServer(null, { testVisit }).listeners('request');
      }
      connect();
      t.after(() => { serveTestVisit = undefined; store.close(); });
      const endpoint = origin + '/api/booking/test-visit';
      const response = await fetch(endpoint, {
        method: 'POST', headers: { Authorization: 'Bearer ' + code },
      });
      assert.equal(response.status, 405);
      assert.equal((await fetch(endpoint + '?branchId=999&appointmentId=' + visit.appointmentId, {
        headers: { Authorization: 'Bearer ' + doctorCode },
      })).status, 403);
      assert.equal((await fetch(endpoint + '/protocol', { method: 'POST', headers: { Authorization: 'Bearer ' + code } })).status, 403);
      assert.equal((await fetch(endpoint + '/protocol?branchId=999&appointmentId=' + visit.appointmentId, {
        method: 'POST', headers: { Authorization: 'Bearer ' + doctorCode },
      })).status, 403);
      assert.equal(calls.length, 0);
      async function enter(page, access) {
        await page.getByLabel('Код доступа').fill(access);
        await click(page, 'Войти');
      }
      const page = await open(t, live ? undefined : { width: 320, height: 568 });
      await enter(page, 'A'.repeat(43));
      const input = page.getByLabel('Код доступа');
      await show(page, 'Код не подходит. Проверьте его и попробуйте ещё раз.');
      assert.equal(calls.length, 0);
      await page.route('**/api/booking/test-visit', (route) => route.abort('connectionreset'), { times: 1 });
      await input.fill(code);
      await click(page, 'Войти');
      await show(page, 'Не удалось подключиться. Проверьте интернет и повторите.');
      assert.equal(await input.inputValue(), code);
      assert.equal(calls.length, 0);
      await input.fill(code);
      await click(page, 'Войти');
      await show(page, 'Главная');
      assert.deepEqual(calls[0], ['journal', { id: visit.appointmentId, branch_id: visit.branchId, patient_id: visit.patientId }]);
      if (live && process.env.MYDOC_TEST_LIVE_CATALOG_URL) {
        const liveApi = new URL(process.env.MYDOC_TEST_LIVE_CATALOG_URL);
        const relay = async (route) => {
          const url = new URL(route.request().url());
          const upstream = await fetch(new URL(url.pathname + url.search, liveApi));
          await route.fulfill({ status: upstream.status, json: await upstream.json() });
        };
        const entries = (await (await fetch(new URL('/api/branches', liveApi))).json()).branches;
        const selectedBranch = entries.find(({ id }) => id === visit.branchId);
        const root = '/api/branches/' + selectedBranch.id + '/online-services';
        const services = (await (await fetch(new URL(root, liveApi))).json()).services;
        const selectedService = services.find(({ id }) => id === visit.serviceId);
        const staff = (await (await fetch(new URL(root + '/' + visit.serviceId + '/staff', liveApi))).json()).staff;
        const selectedDoctor = staff.find(({ id }) => id === visit.staffId);
        await page.route('**/api/branches**', relay);
        await click(page, 'Записаться на приём');
        await click(page, selectedBranch.name);
        await click(page, selectedService.name);
        await click(page, selectedDoctor.name);
        await click(page, 'Открыть подтверждённый визит MyDoc');
      } else {
        await click(page, 'Визиты');
        await visitButton(page).click();
      }
      await show(page, 'Заключение пока не добавлено');
      assert.equal(await button(page, 'Заполнить протокол').count(), 0);

      const doctor = await open(t);
      await enter(doctor, doctorCode);
      await show(doctor, 'Расписание');
      await click(doctor, dateLabel);
      await visitButton(doctor).click();
      await show(doctor, visitLabel + ' (UTC+5)');
      await back(doctor);
      await visitButton(doctor).click();
      await click(doctor, 'Заполнить протокол');
      await doctor.getByLabel('Заключение', { exact: true }).fill('Контрольный учебный текст');
      await doctor.route('**/api/booking/test-visit/protocol?*', async (route) => {
        const saved = await route.fetch();
        assert.equal(saved.status(), 200);
        await route.abort('connectionreset');
      }, { times: 1 });
      await click(doctor, 'Сохранить протокол');
      await show(doctor, 'Не удалось подключиться. Проверьте интернет и повторите.');
      assert.equal(await doctor.getByLabel('Заключение', { exact: true }).inputValue(), 'Контрольный учебный текст');
      await click(doctor, 'Повторить');
      await show(doctor, 'Заключение: Контрольный учебный текст');
      await show(doctor, 'Редактировать протокол');
      const staleWrite = await fetch(endpoint + '/protocol', { method: 'POST',
        headers: { Authorization: 'Bearer ' + doctorCode, 'Content-Type': 'application/json' },
        body: JSON.stringify({ revision: 0, fields: { complaints: '', examination: '',
          conclusion: 'Устаревшая правка', recommendations: '' } }),
      });
      assert.equal(staleWrite.status, 409);
      assert.deepEqual(await staleWrite.json(), { status: 'protocol_conflict' });
      store.close();
      store = openTestVisitProtocols(filename);
      connect();
      await click(page, 'Обновить визит');
      await show(page, 'Заключение: Контрольный учебный текст');
      assert.equal(store.read([visit.branchId, visit.appointmentId, visit.patientId]).revision, 1);
      assert.equal(store.read([999, visit.appointmentId, visit.patientId]).revision, 0);
      assert.ok(calls.every(([route, , options]) => route === 'journal' && options === undefined));
    });
}

async function bookNorth(page, time) {
  await click(page, 'Запись');
  await click(page, /Первичный приём терапевта/);
  await click(page, /Ахметов Серик Болатович/);
  await click(page, bookedDayLabel);
  await click(page, time);
  await click(page, 'Далее');
  await click(page, 'Подтвердить запись');
  await show(page, 'Детали приёма');
  await back(page);
}

async function openCatalog(page) {
  await click(page, 'Посмотреть клиники и услуги');
  await click(page, branch.name);
}

test('иллюстрация входа помещается на 320 px, ошибка каталога восстанавливается повтором', async (t) => {
  installFixture();
  const page = await open(t, { width: 320, height: 568 });
  await page.waitForFunction(() => [...document.images].some((img) =>
    img.src.includes('mydoc-sign-in') && img.complete && img.naturalWidth > 0));
  const actionBounds = await button(page, 'Войти').boundingBox();
  assert.ok(actionBounds && actionBounds.y + actionBounds.height <= 568);
  await screenshot(page, '14-login-320');
  await page.route('**/api/branches', (route) => route.abort('internetdisconnected'), { times: 1 });
  await click(page, 'Посмотреть клиники и услуги');
  await show(page, 'Нет связи с сервером каталога');
  await screenshot(page, '15-offline-catalog');
  await click(page, 'Повторить');
  await button(page, branch.name).waitFor();
});

const liveCatalog = process.env.MYDOC_TEST_LIVE_CATALOG_URL;
test('гостевые экраны читают живой каталог', { skip: !liveCatalog }, async (t) => {
  const api = new URL(liveCatalog);
  async function read(path) {
    const response = await fetch(new URL(path, api), { signal: AbortSignal.timeout(15_000) });
    assert.equal(response.status, 200);
    return response.json();
  }
  const { branches } = await read('/api/branches');
  assert.ok(branches.length >= 1);
  const clinic = branches.find((item) => item.id === 2) ?? branches[0];
  const root = '/api/branches/' + clinic.id + '/online-services';
  const { services } = await read(root);
  const onlineService = services.find((item) => item.id === 9413) ?? services[0];
  assert.ok(onlineService);
  const { staff: doctors } = await read(root + '/' + onlineService.id + '/staff');
  assert.ok(doctors.length);
  const page = await open(t);
  page.setDefaultTimeout(25_000);
  await page.route('**/api/**', async (route) => {
    assert.equal(route.request().method(), 'GET');
    const request = new URL(route.request().url());
    const response = await fetch(new URL(request.pathname + request.search, api), {
      signal: AbortSignal.timeout(15_000),
    });
    await route.fulfill({ status: response.status, json: await response.json() });
  });
  await click(page, 'Найти время приёма');
  await click(page, clinic.name);
  if (onlineService.id === 9413 && onlineService.minCost === 10000 && onlineService.maxCost === 15000) {
    await show(page, /10\s000–15\s000 ₸/);
  }
  await click(page, onlineService.name);
  const reading = page.waitForResponse((response) => /\/windows(?:\?|$)/.test(response.url()));
  await click(page, doctors[0].name);
  const response = await reading;
  assert.equal(response.status(), 200);
  const payload = await response.json();
  assert.ok(Array.isArray(payload.availability.windows));
  assert.equal(payload.availability.cost, doctors[0].cost);
  await show(page, 'Свободные окна');
  assert.equal(await button(page, 'Подтвердить запись').count(), 0);

  const second = branches.find(({ id }) => id !== clinic.id);
  assert.ok(second);
  const secondRoot = '/api/branches/' + second.id + '/online-services';
  const { services: secondServices } = await read(secondRoot);
  assert.ok(secondServices.length);
  assert.ok(secondServices.every(({ branchId }) => branchId === second.id));
  await back(page);
  await back(page);
  await back(page);
  await click(page, second.name);
  await click(page, secondServices[0].name);
  await show(page, 'Выберите врача');
  const { staff: secondStaff } = await read(secondRoot + '/' + secondServices[0].id + '/staff');
  if (secondStaff.length) {
    const secondReading = page.waitForResponse((response) => /\/windows(?:\?|$)/.test(response.url()));
    await click(page, secondStaff[0].name);
    const { availability } = await (await secondReading).json();
    assert.equal(availability.branchId, second.id);
    assert.equal(availability.serviceId, secondServices[0].id);
    assert.equal(availability.staffId, secondStaff[0].id);
    assert.equal(availability.cost, secondStaff[0].cost);
    await back(page);
  }
  await back(page);
  await back(page);
  await click(page, clinic.name);
  await button(page, onlineService.name).waitFor();
});

test('независимые кабинеты обмениваются записью и сохранённым протоколом', async (t) => {
  const codes = workspaces.create();
  const patient = await open(t);
  const doctor = await open(t);
  await openShared(patient, codes.patient);
  await openShared(doctor, codes.doctor);
  await show(doctor, 'Приёмов пока нет');
  await click(doctor, /Активная клиника: Клиника «Север»/);
  await show(doctor, 'Выберите клинику');
  await click(doctor, /Клиника «Юг»/);
  await show(doctor, /ограничен правами/);
  await click(doctor, 'Закрыть');

  await bookNorth(patient, '09:30');
  await screenshot(patient, 'patient-home');
  await click(patient, /Ближайший приём/);
  const prepQuestion = patient.getByRole('textbox', { name: 'Вопрос врачу' });
  await prepQuestion.fill('Что взять с собой?');
  await click(patient, 'Добавить вопрос');
  await show(patient, 'Что взять с собой?');
  const eventDownload = patient.waitForEvent('download');
  await click(patient, 'Добавить в календарь');
  const eventFile = await eventDownload;
  assert.equal(eventFile.suggestedFilename(), 'mydoc-appointment.ics');
  const eventText = await readFile(await eventFile.path(), 'utf8');
  assert.doesNotMatch(eventText, /Что взять с собой/);
  const event = new Map(eventText.split('\r\n').map((line) => line.split(/:(.*)/s).slice(0, 2)));
  assert.equal(event.get('SUMMARY'), 'Учебное событие');
  assert.equal(event.get('LOCATION'), north);
  assert.equal(event.get('DTSTART'), '20270101T043000Z');
  assert.equal(event.get('DTEND'), '20270101T050000Z');
  await back(patient);
  await click(patient, 'Перенести');
  await click(patient, '11:00');
  await click(patient, 'Далее');
  await click(patient, 'Подтвердить перенос');
  await show(patient, 'Детали приёма');
  await back(patient);

  await click(doctor, 'Обновить записи');
  await button(doctor, /^11:00, Сериков Азамат Нурланович/).waitFor();
  assert.equal(await button(doctor, /^09:30, Сериков Азамат Нурланович/).count(), 0);
  await screenshot(doctor, 'doctor-schedule');
  await click(doctor, /^11:00, Сериков Азамат Нурланович/);
  await click(doctor, 'Заполнить протокол');
  assert.equal(await button(doctor, 'Сохранить протокол').isEnabled(), false);
  await doctor.getByLabel('Жалобы').fill('Умеренная головная боль и слабость.');
  await doctor.getByLabel('Осмотр').fill('Состояние удовлетворительное, АД 120/80 мм рт. ст.');
  await doctor.getByLabel('Заключение').fill('Острый ринофарингит лёгкой степени.');
  await doctor.getByLabel('Рекомендации').fill('Обильное тёплое питьё, контроль температуры.');
  await screenshot(doctor, 'doctor-protocol-form');

  const otherDoctor = await open(t);
  await openShared(otherDoctor, codes.doctor);
  await click(otherDoctor, /^11:00, Сериков Азамат Нурланович/);
  await click(otherDoctor, 'Заполнить протокол');
  await otherDoctor.getByLabel('Заключение').fill('Черновик второго кабинета.');
  await click(doctor, 'Сохранить протокол');
  await show(doctor, 'Острый ринофарингит лёгкой степени.');

  await click(otherDoctor, 'Сохранить протокол');
  await show(otherDoctor, /Протокол изменился в другом кабинете/);
  assert.equal(await otherDoctor.getByLabel('Заключение').inputValue(), 'Черновик второго кабинета.');
  await click(otherDoctor, 'Сверить сохранённую версию');
  await show(otherDoctor, 'Острый ринофарингит лёгкой степени.');
  assert.equal(await button(otherDoctor, 'Сохранить протокол').isEnabled(), false);
  await click(otherDoctor, 'Продолжить со своим черновиком');
  assert.equal(await button(otherDoctor, 'Сохранить протокол').isEnabled(), true);

  await click(patient, 'Обновить данные клиники');
  await click(patient, 'Медкарта');
  await show(patient, 'Предстоящих визитов пока нет.');
  await show(patient, 'История приёмов');
  await click(patient, 'Протоколы');
  await click(patient, /Первичный приём терапевта/);
  await show(patient, 'Острый ринофарингит лёгкой степени.');
  await show(patient, 'Умеренная головная боль и слабость.');
  await screenshot(patient, 'patient-protocol');

  const downloading = patient.waitForEvent('download');
  await click(patient, 'Скачать протокол');
  const download = await downloading;
  assert.equal(download.suggestedFilename(), 'mydoc-protocol-2027-01-01-1100.txt');
  const protocol = await readFile(await download.path(), 'utf8');
  assert.match(protocol, /Синтетические данные/);
  assert.match(protocol, /Острый ринофарингит лёгкой степени\./);
  assert.match(protocol, /Осмотр: Состояние удовлетворительное/);

  await click(doctor, 'Изменить протокол');
  await doctor.getByLabel('Рекомендации').fill('Повторный осмотр через 3 дня.');
  await click(doctor, 'Сохранить протокол');
  await show(doctor, 'Повторный осмотр через 3 дня.');

  workspaces.close();
  workspaces = openDemoWorkspaces(demoDb, { now: () => demoNow.valueOf() });
  [serveDemo] = createCatalogServer(null, { workspaces }).listeners('request');
  await patient.reload();
  await openShared(patient, codes.patient);
  await click(patient, 'Медкарта');
  await click(patient, 'Протоколы');
  await click(patient, /Первичный приём терапевта/);
  await show(patient, 'Повторный осмотр через 3 дня.');

  await patient.reload();
  await openShared(patient, codes.patient);
  await bookNorth(patient, '09:30');
  await back(doctor);
  await click(doctor, 'Обновить записи');
  await button(doctor, /^09:30, Сериков Азамат Нурланович/).waitFor();
  await patient.route('**/api/demo/visits/cancel', (route) => route.abort(), { times: 1 });
  await click(patient, 'Отменить');
  await click(patient, 'Отменить приём');
  await show(patient, /Отмена не подтверждена/);
  await click(patient, 'Отменить приём');
  await show(patient, 'Запланируйте учебный приём');
  await click(doctor, 'Обновить записи');
  await button(doctor, /^09:30, Сериков Азамат Нурланович/).waitFor({ state: 'hidden' });
  await button(doctor, /^11:00, Сериков Азамат Нурланович/).waitFor();
  assert.equal(await button(doctor, /^09:30, Сериков Азамат Нурланович/).count(), 0);

  await patient.reload();
  await openShared(patient, workspaces.create().patient);
  await click(patient, 'Медкарта');
  await click(patient, 'Протоколы');
  await show(patient, 'Протоколов пока нет');
});

test('гость открывает окна напрямую со старта без входа, справочника и записи', async (t) => {
  const calledDates = Array.from({ length: 14 }, (_, index) => '2026-12-' + (12 + index));
  const calls = installFixture({
    bookingavailability: (_url, _offset, normal) => {
      const result = normal();
      result.Data.available_dates = calledDates;
      return result;
    },
  });
  const page = await open(t);
  assert.equal(await page.getByLabel('Пароль', { exact: true }).count(), 0);
  assert.equal(await page.getByLabel('Номер телефона', { exact: true }).count(), 0);
  await click(page, 'Найти время приёма');
  await click(page, branch.name);
  await click(page, service.name);
  await click(page, staff.fullname);
  const interval = page.getByText('09:00–10:00', { exact: true });
  await interval.waitFor();
  const position = await interval.boundingBox();
  assert.ok(position.y + position.height < page.viewportSize().height);
  await screenshot(page, 'guest-calendar-dates');
  await click(page, '25.12.2026');
  await page.getByLabel('Время начала').fill('09:00');
  await click(page, 'Далее');
  await show(page, 'Для отправки нужен отдельный код записи пациента.');
  assert.equal(await button(page, 'Подтвердить запись').count(), 0);
  assert.ok(calls.some(({ name, params }) => name === 'services' && params.get('id') === String(service.id)));
  assert.ok(calls.some(({ name }) => name === 'bookingavailability'));
  assert.ok(calls.every(({ method }) => method === 'GET'));
});

test('профиль показывает недоступные интеграции и переходит в роль по проверенному коду', async (t) => {
  const page = await open(t);
  await click(page, 'Учебный режим');
  await click(page, 'Азамат Сериков');
  await click(page, 'Профиль');
  await show(page, 'Оплата пока недоступна');
  await show(page, 'Отправка WhatsApp не подключена');
  assert.equal(await page.getByRole('switch').count(), 0);
  await click(page, /Совместная проверка/);
  await page.getByLabel('Код учебного кабинета').fill(workspaces.create().doctor);
  await click(page, 'Открыть учебный кабинет');
  await show(page, 'Приёмов пока нет');
  assert.equal(await button(page, 'Медкарта').count(), 0);
});

test('учебный статус приёма, документы и данные клиник доступны из обоих кабинетов', async (t) => {
  const codes = workspaces.create();
  const patient = await open(t, { width: 320, height: 600 });
  await openShared(patient, codes.patient);
  await bookNorth(patient, '09:30');
  await click(patient, 'Уведомления');
  await show(patient, 'Учебный приём запланирован');
  await click(patient, /Учебный приём запланирован/);
  await show(patient, 'Детали приёма');
  await back(patient);

  const doctor = await open(t);
  await openShared(doctor, codes.doctor);
  await click(doctor, /^09:30, Сериков Азамат Нурланович/);
  await click(doctor, 'Завершить учебный приём');
  await show(doctor, 'Завершён');
  await back(doctor);
  await button(doctor, /^09:30, .*Завершён/).waitFor();

  workspaces.close();
  workspaces = openDemoWorkspaces(demoDb, { now: () => demoNow.valueOf() });
  [serveDemo] = createCatalogServer(null, { workspaces }).listeners('request');
  await patient.reload();
  await openShared(patient, codes.patient);
  await click(patient, 'Медкарта');
  await show(patient, 'Предстоящих визитов пока нет.');
  await show(patient, 'История приёмов');
  await click(patient, 'Анализы');
  await click(patient, /Общий анализ крови/);
  const downloading = patient.waitForEvent('download');
  await click(patient, 'Скачать учебный анализ');
  const download = await downloading;
  assert.equal(download.suggestedFilename(), 'lab-oak-training.txt');
  assert.match(await readFile(await download.path(), 'utf8'), /^Учебный пример анализа · Синтетические данные/);
  await click(patient, 'Закрыть');
  await click(patient, 'Медиа');
  await click(patient, /Открыть учебное изображение/);
  await show(patient, 'Иллюстрация приложения без данных пациента.');
  await click(patient, 'Профиль');
  await click(patient, /Платежи и бонусы/);
  await show(patient, '300 бонусов');
  await back(patient);
  await click(patient, /Активная клиника: Сменить/);
  await click(patient, /Клиника «Юг»/);
  await click(patient, /Платежи и бонусы/);
  await show(patient, '120 бонусов');
  await show(patient, 'Для этого филиала учебных платежей нет.');
  assert.equal(await patient.getByText('300 бонусов', { exact: true }).count(), 0);
  assert.ok(await patient.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
});

test('обе роли видят один визит, занятые слоты и разграничение прав клиник', async (t) => {
  const calls = installFixture();
  const page = await open(t, { width: 390, height: 844 });
  assert.equal(await page.locator('html').getAttribute('lang'), 'ru');

  await click(page, 'Учебный режим');
  await click(page, 'Азамат Сериков');
  await bookNorth(page, '11:00');
  await bookNorth(page, '09:30');
  await show(page, 'Ближайший приём');
  await show(page, /09:30/);

  await click(page, 'Профиль');
  await click(page, 'Выйти');

  // Проверка ограничения прав врача Каримовой А.С. (доступ только к Клинике «Север»)
  await click(page, 'Учебный режим');
  await click(page, 'Др. Каримова А.С. (Педиатр)');
  await click(page, /Активная клиника: Клиника «Север»/);
  await click(page, /Клиника «Юг»/);
  await show(page, /ограничен правами/);
  await click(page, 'Закрыть');
  await click(page, 'Профиль');
  await click(page, 'Выйти');

  await click(page, 'Учебный режим');
  await click(page, 'Др. Ахметов С.Б. (Терапевт)');
  await show(page, 'Расписание');
  const doctorRows = page.getByRole('button', { name: /Сериков Азамат Нурланович/ });
  assert.match(await doctorRows.nth(0).getAttribute('aria-label'), /^09:30/);
  assert.match(await doctorRows.nth(1).getAttribute('aria-label'), /^11:00/);
  await click(page, /^09:30, Сериков Азамат Нурланович/);
  await click(page, 'Заполнить протокол');
  const draft = page.getByLabel('Заключение');
  await draft.fill('Контрольное заключение терапевта.');
  page.once('dialog', (dialog) => dialog.dismiss());
  await back(page);
  assert.equal(await draft.inputValue(), 'Контрольное заключение терапевта.');

  await page.evaluate(() => {
    const save = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'mydoc:synthetic-visits:v1') {
        Storage.prototype.setItem = save;
        throw new Error('Control storage failure');
      }
      return save.call(this, key, value);
    };
  });
  await click(page, 'Сохранить протокол');
  await show(page, /Не удалось сохранить протокол/);
  assert.equal(await draft.inputValue(), 'Контрольное заключение терапевта.');
  await click(page, 'Сохранить протокол');
  await back(page);
  assert.match(await doctorRows.nth(0).getAttribute('aria-label'), /Протокол готов/);
  assert.match(await doctorRows.nth(1).getAttribute('aria-label'), /Ожидает приёма/);

  await click(page, /Активная клиника: Клиника «Север»/);
  await click(page, /Клиника «Юг»/);
  await show(page, 'Приёмов пока нет');
  assert.deepEqual(calls, []);
});

test('прежний локальный протокол открывается как заключение и сохраняет прежний текст', async (t) => {
  const page = await open(t);
  await page.evaluate(() =>
    localStorage.setItem(
      'mydoc:synthetic-visits:v1',
      JSON.stringify([
        { id: 'north-09:30', clinicId: 'north', time: '09:30', protocol: 'Раннее заключение терапевта.' },
        { id: 'north-11:00', clinicId: 'north', time: '11:00' },
      ]),
    ),
  );
  await page.reload();
  await click(page, 'Учебный режим');
  await click(page, 'Др. Ахметов С.Б. (Терапевт)');
  await click(page, /^09:30, Сериков Азамат Нурланович/);
  await click(page, 'Изменить протокол');
  assert.equal(await page.getByLabel('Заключение').inputValue(), 'Раннее заключение терапевта.');
  await page.getByLabel('Осмотр').fill('Дополненный осмотр пациента.');
  await click(page, 'Сохранить протокол');
  await show(page, 'Раннее заключение терапевта.');
  await page.reload();
  await click(page, 'Учебный режим');
  await click(page, 'Азамат Сериков');
  await show(page, 'Запланируйте учебный приём');
  await click(page, 'Медкарта');
  await click(page, 'Протоколы');
  await click(page, /Первичный приём терапевта/);
  await show(page, 'Раннее заключение терапевта.');
  await show(page, 'Дополненный осмотр пациента.');
});

test('постраничный каталог загружается, а отказ доступа удаляет снимок', async (t) => {
  const rows = Array.from({ length: 101 }, (_, index) => ({
    id: index + 101,
    name: 'Контрольная услуга ' + (index + 1),
    branch_id: branch.id,
  }));
  const calls = installFixture({
    services: (url, offset) => {
      const start = (Number(url.searchParams.get('page')) - 1) * 100;
      return offset(rows.slice(start, start + 100), rows.length);
    },
  });
  const page = await open(t);
  await openCatalog(page);
  await show(page, 'Всего услуг: 101');
  await show(page, 'Показано 100 из 101');
  assert.deepEqual(
    calls.filter(({ name }) => name === 'services').map(({ params }) => params.get('page')),
    ['1'],
  );
  await click(page, 'Загрузить ещё услуги');
  await show(page, 'Показано 101 из 101');
  await show(page, 'Контрольная услуга 101');
  assert.equal(await button(page, 'Загрузить ещё услуги').count(), 0);
  assert.deepEqual(
    calls.filter(({ name }) => name === 'services').map(({ params }) => params.get('page')),
    ['1', '2'],
  );

  installFixture({ services: () => Response.json({ IsSuccess: false }, { status: 403 }) });
  await click(page, 'Обновить список');
  await show(page, 'Выбор больше недоступен');
  assert.equal(await page.getByText(/^Контрольная услуга \d+$/).count(), 0);
});

test('при сбое открытый каталог очищает снимок по истечении пяти минут', async (t) => {
  installFixture();
  const page = await open(t);
  await page.clock.install();
  await openCatalog(page);
  await show(page, service.name);

  installFixture({ services: () => Response.json({ IsSuccess: false }, { status: 502 }) });
  await click(page, 'Обновить список');
  await show(page, 'MyDoc не ответил на запрос каталога');
  await show(page, service.name);
  await page.clock.fastForward(6 * 60_000);
  await page.getByText(service.name, { exact: true }).waitFor({ state: 'hidden' });
  await button(page, 'Повторить').waitFor();
});

test('смена дат и повторная проверка учитывают новые длительность и окна', async (t) => {
  let changed = false;
  installFixture({
    services: (_url, offset) => offset([{ ...service, duration: changed ? 3600 : 1800 }], 1),
    bookingavailability: (url, _offset, standard) => {
      const payload = standard();
      if (url.searchParams.get('datetime') === day2) {
        payload.Data.slots = [];
        payload.Data.available_dates = [];
      }
      return payload;
    },
  });
  const page = await open(t);
  await openCatalog(page);
  await click(page, 'Проверить онлайн-доступность');
  await click(page, service.name);
  await click(page, staff.fullname);
  await click(page, '13.12.2026');
  await show(page, 'MyDoc не вернул свободных окон для этого врача и услуги.');
  await click(page, '12.12.2026');
  const input = page.getByRole('textbox', { name: 'Время начала' });
  await input.fill('09:31');
  assert.equal(await button(page, 'Далее').isEnabled(), false);
  await input.fill('09:30');
  assert.equal(await button(page, 'Далее').isEnabled(), true);
  changed = true;
  await click(page, 'Далее');
  await show(page, 'Приём больше не помещается в свободное окно. Вернитесь и выберите другое время.');
  await show(page, 'Для отправки нужен отдельный код записи пациента.');
  await page.goBack();
  await show(page, 'Свободные окна');
  await show(page, 'Длительность приёма: 60 мин');
  assert.equal(await input.inputValue(), '09:30');
  assert.equal(await button(page, 'Далее').isEnabled(), false);
});

test('открытая проверка времени скрывает истёкшую цену и окно до нового чтения', async (t) => {
  installFixture();
  const page = await open(t);
  await page.clock.install();
  await openCatalog(page);
  await click(page, 'Проверить онлайн-доступность');
  await click(page, service.name);
  await click(page, staff.fullname);
  await page.getByRole('textbox', { name: 'Время начала' }).fill('09:30');
  await click(page, 'Далее');
  await show(page, 'По последнему ответу MyDoc приём помещается в свободное окно.');
  await page.clock.fastForward(60_000);
  await show(page, 'Цена и свободные окна могли измениться');
  assert.equal(await page.getByText('По последнему ответу MyDoc приём помещается в свободное окно.').count(), 0);
  await click(page, 'Повторить');
  await show(page, 'По последнему ответу MyDoc приём помещается в свободное окно.');
});
