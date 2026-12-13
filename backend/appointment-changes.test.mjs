import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAppointmentChange } from './appointment-changes.mjs';

const grant = { appointmentId: 19, patientId: 303, branchId: 7, staffId: 333, serviceId: 101,
  day: '2026-12-12', time: '09:00', duration: 1800, expectedStatus: 1 };
const target = { day: '2026-12-13', time: '10:00', quotedCost: 12000 };
const row = { id: 19, patient_id: 303, branch_id: 7, master_id: 333, status: 1, rec_status: 1,
  day: grant.day, timefrom: 32400, timeto: 34200,
  details: [{ service_id: 101, detail_status: 1, duration: 1800 }] };
const complete = (Data) => ({ IsSuccess: true, Data, Pagination: { TotalCount: Data.length, HasMore: false } });
const tester = { role: 'patient', patientId: 303, branchIds: [7] };

function fixture(operation, mutate, { current = row, availability, allow = tester } = {}) {
  let saved = { ...current };
  let dispatched = false;
  const writes = [];
  const config = {
    grant: { ...grant, operation, target },
    now: () => Date.parse('2026-12-11T00:00:00Z'),
    authorize: async (session) => session === 'patient' ? allow : { ...allow, role: 'doctor' },
    claimDispatch: async () => {
      if (dispatched) return false;
      dispatched = true;
      return true;
    },
    catalog: { windows: async () => ({ date: target.day, durationSeconds: 1800, cost: 12000,
      windows: [{ startSeconds: 36000, endSeconds: 37800 }], ...availability }) },
    request: async (path, params, options) => {
      if (path === 'journal') {
        assert.equal(params.patient_id, 303);
        assert.equal(params.branch_id, 7);
        return complete(saved.rec_status === 0 && params.rec_status !== 0 ? [] : [saved]);
      }
      writes.push([path, params, options]);
      return mutate((next) => { saved = { ...saved, ...next }; });
    },
  };
  return { open: () => createAppointmentChange(config), writes };
}

test('перенос подтверждается журналом после потери ответа без повторного PATCH', async () => {
  const { open, writes } = fixture('move', (save) => {
    save({ day: target.day, timefrom: 36000, timeto: 37800 });
    throw new Error('Lost response');
  });
  assert.deepEqual(await open().confirm('patient'), { status: 'confirmed' });
  assert.deepEqual(await open().confirm('patient'), { status: 'confirmed' });
  assert.equal(writes.length, 1);
  assert.deepEqual(writes[0], ['appointments/19', {}, {
    method: 'PATCH', body: { day: target.day, time_from: target.time, master_id: 333, service_ids: '101' },
    acceptRejection: true,
  }]);
});

test('отмена перечитывает удалённую запись, а неизвестный результат блокирует повтор', async () => {
  const cancelled = fixture('cancel', (save) => { save({ rec_status: 0 }); return { IsSuccess: true }; });
  assert.deepEqual(await cancelled.open().confirm('patient'), { status: 'confirmed' });
  assert.deepEqual(await cancelled.open().check('patient'), { status: 'confirmed' });
  assert.deepEqual(cancelled.writes, [['appointments/19', { branch_id: 7 }, { method: 'DELETE', acceptRejection: true }]]);
  const uncertain = fixture('cancel', () => { throw new Error('Lost response'); });
  assert.deepEqual(await uncertain.open().confirm('patient'), { status: 'unknown' });
  assert.deepEqual(await uncertain.open().confirm('patient'), { status: 'unknown' });
  assert.equal(uncertain.writes.length, 1);
});

test('права, статус, длительность, цена и занятое окно защищают от отправки', async () => {
  const denied = [
    [{ current: { ...row, patient_id: 304 } }, 'patient', 'forbidden'],
    [{ current: { ...row, branch_id: 8 } }, 'patient', 'forbidden'],
    [{ current: { ...row, status: 2 } }, 'patient', 'conflict'],
    [{ availability: { durationSeconds: 1801 } }, 'patient', 'conflict'],
    [{ availability: { windows: [] } }, 'patient', 'conflict'],
    [{ availability: { cost: 13000 } }, 'patient', 'price_changed'],
    [{}, 'doctor', 'forbidden'],
  ];
  for (const [options, session, status] of denied) {
    const { open, writes } = fixture('move', () => { throw new Error('Unexpected write'); }, options);
    assert.deepEqual(await open().confirm(session), { status });
    assert.equal(writes.length, 0);
  }
  const rejected = fixture('move', () => ({ IsSuccess: false }));
  assert.deepEqual(await rejected.open().confirm('patient'), { status: 'rejected' });
  assert.equal(rejected.writes.length, 1);
});
