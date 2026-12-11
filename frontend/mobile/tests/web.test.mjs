import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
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
import { createCatalog } from '../../../backend/catalog.mjs';
import { createCatalogServer } from '../../../backend/server.mjs';
import { openDemoWorkspaces } from '../../../backend/demo-workspaces.mjs';
import { demoVisitId, formatDemoDay } from '../demo.ts';

const require = createRequire(import.meta.url);
const expoRoot = fileURLToPath(new URL('..', import.meta.url));
const types = new Map([
  ['.html', 'text/html; charset=utf-8'], ['.js', 'text/javascript'],
  ['.ttf', 'font/ttf'], ['.ico', 'image/x-icon'],
]);
const assets = new Map();
let browser;
let web;
let output;
let origin;
let serveCatalog;
let workspaces;
let serveDemo;

const day1 = '2026-12-12';
const day2 = '2026-12-13';
const demoNow = new Date('2026-12-31T18:59:00Z');
const bookedDay = '2027-01-01';
const bookedDayLabel = formatDemoDay(bookedDay);
const northVisitId = demoVisitId('north', bookedDay, '09:30');
const north = 'Клиника «Север»';
const city = 'Клиника «Город»';
const branch = { id: 7, name: 'Контрольный филиал' };
const service = { id: 101, name: 'Контрольная услуга', branch_id: 7 };
const staff = { id: 333, fullname: 'Контрольный специалист', duration: 1800 };

function installFixture(overrides = {}) {
  const calls = [];
  const catalog = createCatalog({
    baseUrl: 'https://mydoc-fixture.invalid/api/', token: 'fixture-only',
    pause: async () => {},
    fetcher: async (url, { method }) => {
      const name = url.pathname.split('/').at(-1);
      calls.push({ name, params: new URLSearchParams(url.search), method });
      assert.equal(method, 'GET');
      const page = Number(url.searchParams.get('page'));
      const offset = (rows, count) => ({
        Data: rows, Pagination: { Page: page, Limit: 100, TotalCount: count, TotalPages: Math.ceil(count / 100) },
      });
      const standard = {
        branches: () => offset([branch], 1),
        services: () => offset([service], 1),
        bookingservices: () => ({ Data: { services: [service] } }),
        bookingstaff: () => ({ Data: [staff] }),
        bookingavailability: () => {
          const day = url.searchParams.get('datetime') ?? day1;
          return { Data: {
            date: day, master_id: staff.id, service_ids: [service.id], min_duration: 1800,
            available_dates: [day1, day2],
            slots: [{ from: 32400, to: 36000, from_time: '09:00', to_time: '10:00' }],
          } };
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
  workspaces = openDemoWorkspaces(':memory:', { now: () => demoNow.valueOf() });
  [serveDemo] = createCatalogServer(null, { workspaces }).listeners('request');
  web = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, origin).pathname);
    if (path.startsWith('/api/demo/')) return serveDemo(req, res);
    if (path.startsWith('/api/')) return serveCatalog(req, res);
    const file = assets.get(path === '/' ? '/index.html' : path);
    if (!file) return res.writeHead(404).end();
    return res.writeHead(200, { 'Content-Type': file.type }).end(file.body);
  }).listen(0, '127.0.0.1');
  await once(web, 'listening');
  origin = 'http://127.0.0.1:' + web.address().port;
  await promisify(execFile)(process.execPath, [
    require.resolve('expo/bin/cli'), 'export', '--platform', 'web', '--max-workers', '2', '--output-dir', output,
  ], { cwd: expoRoot, timeout: 90_000, env: {
    ...process.env, CI: '1', EXPO_NO_TELEMETRY: '1', EXPO_PUBLIC_CATALOG_URL: origin, MYDOC_API_TOKEN: '',
  } });
  for await (const name of glob('**/*', { cwd: output })) {
    const type = types.get(extname(name));
    if (type) assets.set('/' + name.replaceAll('\\', '/'), { type, body: await readFile(join(output, name)) });
  }
  browser = await chromium.launch(process.env.MYDOC_TEST_BROWSER
    ? { executablePath: process.env.MYDOC_TEST_BROWSER }
    : process.platform === 'win32' ? { channel: 'msedge' } : {});
});

after(async () => {
  if (browser) await browser.close();
  if (web) await new Promise((resolve) => web.close(resolve));
  workspaces?.close();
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
  await page.screenshot({ path: join(directory, name + '.png') });
}

async function open(t, size = { width: 390, height: 844 }) {
  const page = await browser.newPage({ viewport: size, isMobile: true, hasTouch: true });
  await page.clock.setFixedTime(demoNow);
  t.after(() => page.close());
  page.setDefaultTimeout(6500);
  await page.goto(origin);
  return page;
}

async function openDemo(page, role) {
  await click(page, 'Учебные кабинеты');
  await click(page, role);
}

async function openShared(page, code) {
  await click(page, 'Учебные кабинеты');
  await click(page, 'Совместная проверка');
  await page.getByLabel('Код учебного кабинета').fill(code);
  await click(page, 'Открыть учебный кабинет');
}

test('независимые кабинеты обмениваются записью и сохранённым протоколом', async (t) => {
  const codes = workspaces.create();
  const patient = await open(t);
  const doctor = await open(t);
  await openShared(patient, codes.patient);
  await openShared(doctor, codes.doctor);
  await show(doctor, 'Приёмов пока нет');
  await click(doctor, north);
  await show(doctor, 'Выберите клинику');
  assert.equal(await button(doctor, city).count(), 0);
  await back(doctor);
  await bookNorth(patient, '09:30');
  await screenshot(patient, 'patient-home');
  await click(patient, 'Открыть визит');
  const eventDownload = patient.waitForEvent('download');
  await click(patient, 'Добавить в календарь');
  const eventFile = await eventDownload;
  assert.equal(eventFile.suggestedFilename(), 'mydoc-demo-event.ics');
  const eventText = await readFile(await eventFile.path(), 'utf8');
  const event = new Map(eventText.split('\r\n').map((line) => line.split(/:(.*)/s).slice(0, 2)));
  assert.equal(event.get('SUMMARY'), 'Учебное событие');
  assert.equal(event.get('LOCATION'), north);
  assert.equal(event.get('DTSTART'), '20270101T043000Z');
  assert.equal(event.get('DTEND'), '20270101T050000Z');
  assert.doesNotMatch(eventText, /Учебный пациент|Учебный врач|Консультация|DESCRIPTION|ATTENDEE/);
  await back(patient);
  await click(doctor, 'Обновить записи');
  await button(doctor, /^09:30, Учебный пациент/).waitFor();
  await screenshot(doctor, 'doctor-schedule');
  await click(doctor, /^09:30, Учебный пациент/);
  await click(doctor, 'Заполнить протокол');
  assert.equal(await button(doctor, 'Сохранить протокол').isEnabled(), false);
  await doctor.getByLabel('Жалобы').fill('Учебные жалобы.');
  await doctor.getByLabel('Осмотр').fill('Учебное описание осмотра.');
  await doctor.getByLabel('Заключение').fill('Учебная запись из другого кабинета.');
  await doctor.getByLabel('Рекомендации').fill('Учебные рекомендации.');
  await screenshot(doctor, 'doctor-protocol-form');
  const otherDoctor = await open(t);
  await openShared(otherDoctor, codes.doctor);
  await click(otherDoctor, /^09:30, Учебный пациент/);
  await click(otherDoctor, 'Заполнить протокол');
  await otherDoctor.getByLabel('Заключение').fill('Черновик второго кабинета.');
  await click(doctor, 'Сохранить протокол');
  await show(doctor, 'Учебная запись из другого кабинета.');
  await click(otherDoctor, 'Сохранить протокол');
  await show(otherDoctor, /Протокол изменился в другом кабинете/);
  assert.equal(await otherDoctor.getByLabel('Заключение').inputValue(), 'Черновик второго кабинета.');
  await click(otherDoctor, 'Сверить сохранённую версию');
  await show(otherDoctor, 'Учебная запись из другого кабинета.');
  assert.equal(await button(otherDoctor, 'Сохранить протокол').isEnabled(), false);
  await click(otherDoctor, 'Продолжить со своим черновиком');
  assert.equal(await button(otherDoctor, 'Сохранить протокол').isEnabled(), true);
  await click(patient, 'Обновить записи');
  await click(patient, 'Записи');
  await show(patient, 'Предстоящих визитов пока нет.');
  await show(patient, 'История приёмов');
  await click(patient, 'Документы');
  await click(patient, 'Учебный протокол · 09:30');
  await show(patient, 'Учебная запись ' + northVisitId);
  await show(patient, 'Учебная запись из другого кабинета.');
  await show(patient, 'Учебные жалобы.');
  await show(patient, 'Учебное описание осмотра.');
  await show(patient, 'Учебные рекомендации.');
  await screenshot(patient, 'patient-protocol');
  const downloading = patient.waitForEvent('download');
  await click(patient, 'Сохранить учебный протокол');
  const download = await downloading;
  assert.equal(download.suggestedFilename(), 'mydoc-demo-north-2027-01-01-0930.txt');
  const protocol = await readFile(await download.path(), 'utf8');
  assert.match(protocol, /Синтетические данные/);
  assert.ok(protocol.includes('Учебный визит: ' + northVisitId));
  assert.match(protocol, /Учебная запись из другого кабинета\./);
  assert.match(protocol, /Осмотр: Учебное описание осмотра\./);
  await click(doctor, 'Изменить протокол');
  await doctor.getByLabel('Рекомендации').fill('Обновлённые учебные рекомендации.');
  await click(doctor, 'Сохранить протокол');
  await show(doctor, 'Обновлённые учебные рекомендации.');
  await patient.reload();
  await openShared(patient, codes.patient);
  await click(patient, 'Документы');
  await click(patient, 'Учебный протокол · 09:30');
  await show(patient, 'Обновлённые учебные рекомендации.');
  await patient.reload();
  await openShared(patient, workspaces.create().patient);
  await click(patient, 'Документы');
  await show(patient, 'В этой клинике пока нет сохранённых учебных протоколов.');
});

async function bookNorth(page, time) {
  for (const name of ['Записаться на учебный приём', north, 'Консультация терапевта', 'Учебный врач А',
    bookedDayLabel, time, 'Подтвердить учебную запись']) await click(page, name);
  await show(page, 'Учебная запись ' + demoVisitId('north', bookedDay, time));
  await back(page);
}

async function openCatalog(page) {
  await click(page, 'Открыть каталог услуг');
  await click(page, branch.name);
}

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
  await click(page, 'Проверить выбранное время');
  await show(page, 'Визит не создан. Для отправки записи нужен подтверждённый вход пациента.');
  assert.equal(await button(page, 'Подтвердить запись').count(), 0);
  assert.equal(calls.some(({ name }) => name === 'services'), false);
  assert.ok(calls.some(({ name }) => name === 'bookingavailability'));
  assert.ok(calls.every(({ method }) => method === 'GET'));
});

test('обе роли видят один учебный визит, занятые слоты и границы клиники', async (t) => {
  const calls = installFixture();
  const page = await open(t, { width: 320, height: 568 });
  assert.equal(await page.locator('html').getAttribute('lang'), 'ru');
  await openDemo(page, 'Я пациент');
  await bookNorth(page, '11:00');
  await bookNorth(page, '09:30');
  await show(page, 'Ближайший учебный визит');
  await show(page, bookedDayLabel + ', 09:30');

  await click(page, 'Записаться на учебный приём');
  await click(page, city);
  await back(page);
  await back(page);
  await button(page, north).waitFor();
  await button(page, 'Открыть визит').waitFor();
  await back(page);

  await click(page, 'Я врач');
  await page.goBack();
  await button(page, 'Я врач').waitFor();
  await page.goForward();
  await show(page, 'Расписание врача');
  const doctorRows = page.getByRole('button', { name: /Учебный пациент.*Протокол/ });
  assert.match(await doctorRows.nth(0).getAttribute('aria-label'), /^09:30/);
  assert.match(await doctorRows.nth(1).getAttribute('aria-label'), /^11:00/);
  await click(page, /^09:30, Учебный пациент/);
  await show(page, 'Учебная запись ' + northVisitId);
  await click(page, 'Заполнить протокол');
  const draft = page.getByLabel('Заключение');
  await draft.fill('Контрольный протокол одного визита.');
  page.once('dialog', (dialog) => dialog.dismiss());
  await back(page);
  assert.equal(await draft.inputValue(), 'Контрольный протокол одного визита.');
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
  await show(page, 'Не удалось сохранить протокол. Текст можно отправить повторно.');
  assert.equal(await draft.inputValue(), 'Контрольный протокол одного визита.');
  await click(page, 'Сохранить протокол');
  await back(page);
  assert.match(await doctorRows.nth(0).getAttribute('aria-label'), /Протокол заполнен/);
  assert.match(await doctorRows.nth(1).getAttribute('aria-label'), /Протокол ожидается/);
  await click(page, /^11:00, Учебный пациент/);
  await show(page, 'История обращений');
  await button(page, /^09:30, 1 января/).waitFor();
  await click(page, 'Заполнить протокол');
  await draft.fill('Черновик, который можно удалить.');
  page.once('dialog', (dialog) => dialog.accept());
  await page.goBack();
  await show(page, 'Расписание врача');
  await click(page, /^11:00, Учебный пациент/);
  await click(page, 'Заполнить протокол');
  assert.equal(await draft.inputValue(), '');
  await back(page);
  await click(page, north);
  await click(page, city);
  await show(page, 'Приёмов пока нет');

  await back(page);
  await click(page, 'Я пациент');
  await click(page, city);
  await click(page, north);
  await click(page, 'Записи');
  await click(page, /^09:30, 1 января/);
  await show(page, 'Учебная запись ' + northVisitId);
  await show(page, 'Контрольный протокол одного визита.');
  assert.equal(await button(page, 'Изменить протокол').count(), 0);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);

  await page.reload();
  await openDemo(page, 'Я пациент');
  await click(page, 'Документы');
  await click(page, 'Учебный протокол · 09:30');
  await show(page, 'Учебная запись ' + northVisitId);
  await show(page, 'Контрольный протокол одного визита.');
  await back(page);
  await back(page);
  await click(page, north);
  await click(page, city);
  await click(page, 'Профиль');
  await click(page, 'Платежи и уведомления');
  await show(page, 'Оплата через Kaspi и WebKassa и бонусы недоступны в учебном кабинете.');
  await show(page, 'Учебные визиты не отправляют сообщения в WhatsApp и push-уведомления.');
  await back(page);
  await click(page, 'Документы');
  await show(page, 'В этой клинике пока нет сохранённых учебных протоколов.');
  await back(page);
  await click(page, city);
  await click(page, north);
  await click(page, 'Открыть визит');

  await back(page);
  for (const name of ['Записаться на учебный приём', north, 'Консультация терапевта', 'Учебный врач А', bookedDayLabel]) {
    await click(page, name);
  }
  await show(page, 'На этот день свободных учебных окон нет.');
  assert.deepEqual(calls, []);
});

test('прежний локальный протокол открывается как заключение и сохраняет прежний текст', async (t) => {
  const page = await open(t);
  await page.evaluate(() => localStorage.setItem('mydoc:synthetic-visits:v1', JSON.stringify([
    { id: 'north-09:30', clinicId: 'north', time: '09:30', protocol: 'Раннее учебное заключение.' },
    { id: 'north-11:00', clinicId: 'north', time: '11:00' },
  ])));
  await page.reload();
  await openDemo(page, 'Я врач');
  await click(page, /^09:30, Учебный пациент/);
  await click(page, 'Изменить протокол');
  assert.equal(await page.getByLabel('Заключение').inputValue(), 'Раннее учебное заключение.');
  await page.getByLabel('Осмотр').fill('Новый учебный раздел.');
  await click(page, 'Сохранить протокол');
  await show(page, 'Раннее учебное заключение.');
  await page.reload();
  await openDemo(page, 'Я пациент');
  await show(page, 'Нет предстоящих визитов');
  await click(page, 'Записи');
  await click(page, /^11:00, 10 декабря/);
  await show(page, 'Учебная запись north-11:00');
  await show(page, 'Дата учебного визита уже прошла.');
  assert.equal(await button(page, 'Добавить в календарь').count(), 0);
  await back(page);
  await click(page, 'Документы');
  await click(page, 'Учебный протокол · 09:30');
  await show(page, 'Раннее учебное заключение.');
  await show(page, 'Новый учебный раздел.');
});

test('постраничный каталог загружается, а отказ доступа удаляет снимок', async (t) => {
  const rows = Array.from({ length: 101 }, (_, index) => ({
    id: index + 101, name: 'Контрольная услуга ' + (index + 1), branch_id: branch.id,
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
  assert.deepEqual(calls.filter(({ name }) => name === 'services').map(({ params }) => params.get('page')), ['1']);
  await click(page, 'Загрузить ещё услуги');
  await show(page, 'Показано 101 из 101');
  await show(page, 'Контрольная услуга 101');
  assert.equal(await button(page, 'Загрузить ещё услуги').count(), 0);
  assert.deepEqual(calls.filter(({ name }) => name === 'services').map(({ params }) => params.get('page')), ['1', '2']);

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
    bookingavailability: (url, _offset, standard) => {
      const payload = standard();
      if (url.searchParams.get('datetime') === day2) {
        payload.Data.slots = [];
        payload.Data.available_dates = [];
      }
      if (changed) payload.Data.min_duration = 3600;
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
  assert.equal(await button(page, 'Проверить выбранное время').isEnabled(), false);
  await input.fill('09:30');
  assert.equal(await button(page, 'Проверить выбранное время').isEnabled(), true);
  changed = true;
  await click(page, 'Проверить выбранное время');
  await show(page, 'Приём больше не помещается в свободное окно. Вернитесь и выберите другое время.');
  await show(page, 'Визит не создан. Для отправки записи нужен подтверждённый вход пациента.');
  await page.goBack();
  await show(page, 'Свободные окна');
  await show(page, 'Длительность приёма: 60 мин');
  assert.equal(await input.inputValue(), '09:30');
  assert.equal(await button(page, 'Проверить выбранное время').isEnabled(), false);
});
