import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRoleReader } from './role-reads.mjs';

const day = '2026-12-12';
const time = Date.parse(day + 'T10:30:00+05:00') / 1000;
const row = { id: 81, branch_id: 4, patient_id: 303, master_id: 22,
  rec_status: 1, timefrom: time, status: 1, comment: 'Не передавать', token: 'Не передавать' };

test('читает один день с серверной областью пациента или врача', async () => {
  const calls = [];
  const reader = createRoleReader({
    authorize: async (session) => session === 'patient' ? { role: 'patient', patientId: 303, branchIds: [4] } :
      session === 'doctor' ? { role: 'doctor', staffId: 22, branchIds: [4] } : null,
    request: async (path, query) => {
      calls.push([path, query]);
      return { Data: [row], Pagination: { HasMore: false } };
    },
  });
  for (const session of ['patient', 'doctor']) {
    const result = await reader.appointments(session, { day, branchId: 4, patientId: 999 });
    assert.deepEqual(result, { status: 'ready', appointments: [{ id: 81, branchId: 4, timeFrom: time, status: 1 }] });
  }
  assert.equal((await reader.appointments('doctor', { day, branchId: 5 })).status, 'forbidden');
  assert.equal((await reader.appointments('anonymous', { day, branchId: 4 })).status, 'forbidden');
  assert.deepEqual(calls, [
    ['journal', { branch_id: 4, day, rec_status: 1, patient_id: 303 }],
    ['journal', { branch_id: 4, day, rec_status: 1, master_id: 22 }],
  ]);
});

test('не возвращает часть журнала, если следующая страница выходит за рамки прав', async () => {
  const calls = [];
  const reader = createRoleReader({
    authorize: async () => ({ role: 'doctor', staffId: 22, branchIds: [4] }),
    request: async (path, query) => {
      calls.push([path, query]);
      return query.cursor
        ? { Data: [{ ...row, id: 82, master_id: 23 }], Pagination: { HasMore: false } }
        : { Data: [row], Pagination: { HasMore: true, NextCursor: 'page-2' } };
    },
  });
  assert.deepEqual(await reader.appointments('doctor', { day, branchId: 4 }), { status: 'unavailable' });
  assert.equal(calls[1][1].cursor, 'page-2');
});
