import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createCatalogServer } from './server.mjs';
import { openTestBooking } from './test-booking.mjs';

async function fixture(t, existing) {
  const directory = mkdtempSync(join(tmpdir(), 'mydoc-controlled-booking-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const author = randomBytes(32).toString('base64url');
  const visit = { branchId: 7, patientId: 303, day: '2026-12-11', time: '09:00' };
  const dates = { day: '2026-12-12', time: '09:00' };
  const config = { code: author, file: join(directory, 'attempts.sqlite'), sourceId: 57, countryId: 1,
    serviceId: 101, staffId: 333, ...dates };
  let postCount = 0;
  const request = async (route, params, options) => {
    const success = (Data, Pagination = null) => ({ IsSuccess: true, Data, Pagination });
    if (route === 'branches') return success([{ id: 7, name: 'Филиал' }], { Page: 1, Limit: 100, TotalCount: 1, TotalPages: 1 });
    if (route === 'bookingstaff') return success([{ id: 333, fullname: 'Врач', duration: 1800 }]);
    if (route === 'services') return success([{ id: 101, branch_id: 7, duration: 1800 }]);
    if (route === 'bookingavailability') return success({ date: params.datetime, master_id: 333, service_ids: [101],
      min_duration: 1800, slots: [{ from: 32400, to: 39600, from_time: '09:00', to_time: '11:00' }] });
    if (route === 'journal') {
      const data = existing ? [{ id: 99, branch_id: 7, patient_id: 303, master_id: 333, rec_status: 1,
        day: 1797015600, timefrom: 32400, timeto: 34200,
        details: [{ service_id: 101, duration: 1800, detail_status: 1 }] }] : [];
      return success(data, { HasMore: false, TotalCount: data.length });
    }
    assert.equal(route, 'appointments');
    assert.equal(options.body.cl_id, 303);
    postCount++;
    return { IsSuccess: false, Data: null, Error: 'Выбранное время уже занято. Выберите другое.' };
  };
  async function open(overrides = {}) {
    const selected = { ...config, ...overrides };
    const booking = openTestBooking(request, visit, selected, { now: () => Date.parse('2026-12-12T00:00:00Z') });
    const server = createCatalogServer(null, { booking: booking.http }).listen(0, '127.0.0.1');
    await once(server, 'listening');
    return {
      async confirm(quote = { quotedCost: null }) {
        const response = await fetch(`http://127.0.0.1:${server.address().port}/api/booking/confirm`, {
          method: 'POST', headers: { Authorization: 'Bearer ' + author, 'Content-Type': 'application/json' },
          body: JSON.stringify({ branchId: 7, serviceId: 101, staffId: 333, day: selected.day,
            time: selected.time, attemptId: randomUUID(), patientId: 999, ...quote }),
        });
        return response.json();
      },
      async close() {
        await new Promise((resolve) => server.close(resolve));
        booking.close();
      },
    };
  }
  return { open, posts: () => postCount };
}

test('контрольная запись проверяет существующий визит до отправки', async (t) => {
  const f = await fixture(t, true);
  const instance = await f.open();
  try {
    assert.deepEqual(await instance.confirm(), { status: 'conflict' });
    assert.equal(f.posts(), 0);
  } finally { await instance.close(); }
});

test('лимит одной отправки сохраняется после отказа MyDoc, смены времени и перезапуска', async (t) => {
  const f = await fixture(t, false);
  const first = await f.open();
  try {
    assert.deepEqual(await first.confirm(), { status: 'conflict' });
    assert.equal(f.posts(), 1);
  } finally { await first.close(); }
  const restarted = await f.open({ time: '09:30' });
  try {
    assert.deepEqual(await restarted.confirm(), { status: 'write_limit' });
    assert.equal(f.posts(), 1);
  } finally { await restarted.close(); }
});

test('контрольная запись требует явную цену и отклоняет устаревшую до расхода разрешения', async (t) => {
  const f = await fixture(t, false);
  const instance = await f.open();
  try {
    assert.deepEqual(await instance.confirm({}), { status: 'invalid' });
    assert.deepEqual(await instance.confirm({ quotedCost: 10_000 }), { status: 'price_changed' });
    assert.equal(f.posts(), 0);
    assert.deepEqual(await instance.confirm(), { status: 'conflict' });
    assert.equal(f.posts(), 1);
  } finally { await instance.close(); }
});
