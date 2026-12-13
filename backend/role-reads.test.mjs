import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRoleReader } from './role-reads.mjs';

const day = '2026-12-12';
const time = Date.parse(day + 'T10:30:00+05:00') / 1000;
const row = { id: 81, branch_id: 4, patient_id: 303, master_id: 22,
  rec_status: 1, timefrom: time, status: 1, comment: 'Не передавать', token: 'Не передавать' };

test('читает только метаданные готового осмотра из разрешённой карты', async () => {
  const exam = { id: 55, patient_id: 303, user_id: 22, branch_id: 4, create_date: time, status: 1,
    token: 'Не передавать', details: [{ data: 'Не передавать' }] };
  const calls = [];
  let response = { IsSuccess: true, Data: [exam], Pagination: { TotalCount: 1, HasMore: false } };
  const reader = createRoleReader({
    authorize: async (session) => ({ role: session, patientId: 303, branchIds: [4] }),
    request: async (path, query) => {
      calls.push([path, query]);
      return response;
    },
  });
  const selection = { branchId: 4, examId: 55, patientId: 999 };
  assert.deepEqual(await reader.patientExam('doctor', selection), { status: 'forbidden' });
  assert.deepEqual(await reader.patientExam('patient', { ...selection, branchId: 5 }), { status: 'forbidden' });
  assert.equal(calls.length, 0);
  assert.deepEqual(await reader.patientExam('patient', selection), {
    status: 'ready', exam: { id: 55, branchId: 4, doctorId: 22, createdAt: time },
  });
  assert.deepEqual(calls, [['patient-seeing', { id: 55, patient_id: 303, branch_id: 4, status: 1 }]]);

  for (const mismatch of [{ id: 56 }, { patient_id: 999 }, { branch_id: 5 }, { status: 0 }]) {
    response.Data = [{ ...exam, ...mismatch }];
    assert.deepEqual(await reader.patientExam('patient', selection), { status: 'unavailable' });
  }
  for (const createdAt of [0, -1, '1797015600', 8_640_000_000_001]) {
    response.Data = [{ ...exam, create_date: createdAt }];
    assert.deepEqual(await reader.patientExam('patient', selection), { status: 'unavailable' });
  }
  response.Data = [{ ...exam, create_date: 8_640_000_000_000 }];
  assert.equal((await reader.patientExam('patient', selection)).status, 'ready');
  response = { IsSuccess: true, Data: [], Pagination: { TotalCount: 0, HasMore: false } };
  assert.deepEqual(await reader.patientExam('patient', selection), { status: 'not_found' });
  response.IsSuccess = false;
  assert.deepEqual(await reader.patientExam('patient', selection), { status: 'unavailable' });
});

test('читает один день с серверной областью пациента или врача', async () => {
  const calls = [];
  const reader = createRoleReader({
    authorize: async (session) => session === 'patient' ? { role: 'patient', patientId: 303, branchIds: [4] } :
      session === 'doctor' ? { role: 'doctor', staffId: 22, branchIds: [4] } : null,
    request: async (path, query) => {
      calls.push([path, query]);
      return { IsSuccess: true, Data: [row], Pagination: { TotalCount: 1, HasMore: false } };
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
        ? { IsSuccess: true, Data: [{ ...row, id: 82, master_id: 23 }], Pagination: { TotalCount: 2, HasMore: false } }
        : { IsSuccess: true, Data: [row], Pagination: { TotalCount: 2, HasMore: true, NextCursor: 'page-2' } };
    },
  });
  assert.deepEqual(await reader.appointments('doctor', { day, branchId: 4 }), { status: 'unavailable' });
  assert.equal(calls[1][1].cursor, 'page-2');
});

test('приводит секунды внутри дня к Unix-времени и отклоняет чужой день или бизнес-отказ', async () => {
  const midnight = Date.parse(day + 'T00:00:00+05:00') / 1000;
  let response = { IsSuccess: true, Data: [{ ...row, day: midnight, timefrom: 37_800 }],
    Pagination: { TotalCount: 1, HasMore: false } };
  const reader = createRoleReader({
    authorize: async () => ({ role: 'patient', patientId: 303, branchIds: [4] }),
    request: async () => response,
  });
  const read = () => reader.appointments('patient', { day, branchId: 4 });
  assert.deepEqual(await read(), { status: 'ready', appointments: [{ id: 81, branchId: 4, timeFrom: time, status: 1 }] });
  response.Data[0].day = midnight + 86_400;
  assert.deepEqual(await read(), { status: 'unavailable' });
  response.Data[0].day = day;
  response.IsSuccess = false;
  assert.deepEqual(await read(), { status: 'unavailable' });
});

test('проверяет полноту журнала по общему числу записей на всех страницах', async () => {
  const authorize = async () => ({ role: 'doctor', staffId: 22, branchIds: [4] });
  const results = [
    [[{ IsSuccess: true, Data: [row], Pagination: { TotalCount: 2, HasMore: false } }], 'incomplete'],
    [[{ IsSuccess: true, Data: [], Pagination: { TotalCount: 0, HasMore: false } }], 'ready'],
    [[{ IsSuccess: true, Data: [row], Pagination: { HasMore: false } }], 'incomplete'],
    [[{ IsSuccess: true, Data: [row], Pagination: { TotalCount: 1, HasMore: true, NextCursor: '2' } }], 'incomplete'],
    [[
      { IsSuccess: true, Data: [row], Pagination: { TotalCount: 2, HasMore: true, NextCursor: '2' } },
      { IsSuccess: true, Data: [{ ...row, id: 82 }], Pagination: { TotalCount: 3, HasMore: false } },
    ], 'incomplete'],
  ];
  for (const [pages, status] of results) {
    const reader = createRoleReader({ authorize, request: async () => pages.shift() });
    const result = await reader.appointments('doctor', { day, branchId: 4 });
    assert.deepEqual(result, status === 'ready' ? { status, appointments: [] } : { status });
  }
});

test('читает и сортирует 21 страницу, а исчерпание заданного лимита показывает отдельно', async () => {
  const authorize = async () => ({ role: 'doctor', staffId: 22, branchIds: [4] });
  let count = 0;
  const request = async (path, { cursor }) => {
    assert.equal(path, 'journal');
    const page = ++count;
    assert.equal(cursor, page === 1 ? undefined : String(page));
    return {
      IsSuccess: true,
      Data: Array.from({ length: 50 }, (_, index) => ({
        ...row,
        id: (page - 1) * 50 + index + 1,
        timefrom: time - page,
      })),
      Pagination: { TotalCount: 1050, HasMore: page < 21, NextCursor: page < 21 ? String(page + 1) : null },
    };
  };
  const reader = createRoleReader({ authorize, request });
  const schedule = await reader.appointments('doctor', { day, branchId: 4 });
  assert.equal(schedule.status, 'ready');
  assert.equal(schedule.appointments.length, 1050);
  assert.equal(schedule.appointments[0].id, 1001);
  assert.equal(schedule.appointments.at(-1).id, 50);
  assert.equal(count, 21);
  count = 0;
  const bounded = createRoleReader({ authorize, request, maxPages: 2 });
  assert.deepEqual(await bounded.appointments('doctor', { day, branchId: 4 }), { status: 'limit_exceeded' });
  assert.equal(count, 2);
});

test('при сбое проверки роли журнал не запрашивается', async () => {
  const reader = createRoleReader({
    authorize: async () => { throw new Error('Недоступна сессия'); },
    request: async () => assert.fail('Запрос в МИС без проверенной сессии'),
  });
  assert.deepEqual(await reader.appointments('doctor', { day, branchId: 4 }), { status: 'unavailable' });
});

test('пустой журнал требует явного подтверждения MyDoc', async () => {
  const empty = { Data: [], Pagination: { TotalCount: 0, HasMore: false } };
  let reply = { ...empty, IsSuccess: true };
  const reader = createRoleReader({ authorize: async () => ({ role: 'patient', patientId: 303, branchIds: [4] }),
    request: async () => reply });
  const read = () => reader.appointments('patient', { day, branchId: 4 });
  assert.deepEqual(await read(), { status: 'ready', appointments: [] });
  for (const malformed of [empty, { ...empty, IsSuccess: false }, { ...empty, IsSuccess: true, Data: {} },
    { ...empty, IsSuccess: true, Pagination: null }]) {
    reply = malformed;
    assert.deepEqual(await read(), { status: 'unavailable' });
  }
});
