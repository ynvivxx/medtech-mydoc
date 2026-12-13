import { createMyDocRequest, isDate } from './catalog.mjs';

const id = (value) => Number.isSafeInteger(value) && value > 0;

// Private reader. A future gateway must supply a verified MyDoc session and the actor's real scopes.
export function createRoleReader(options) {
  if (typeof options.authorize !== 'function') throw new Error('Нужен подтверждённый контракт сессии MyDoc.');
  const request = options.request ?? createMyDocRequest(options);
  const maxPages = options.maxPages ?? 100;
  if (!id(maxPages)) throw new Error('Лимит страниц журнала должен быть целым положительным числом.');

  return {
    async patientExam(session, { branchId, examId } = {}) {
      if (!id(branchId) || !id(examId)) return { status: 'invalid' };
      try {
        const actor = await options.authorize(session, branchId);
        if (actor?.role !== 'patient' || !id(actor.patientId) ||
            !Array.isArray(actor.branchIds) || !actor.branchIds.includes(branchId)) {
          return { status: 'forbidden' };
        }
        const response = await request('patient-seeing', {
          id: examId, patient_id: actor.patientId, branch_id: branchId, status: 1,
        });
        const rows = response?.Data;
        const pagination = response?.Pagination;
        if (response?.IsSuccess !== true || !Array.isArray(rows) ||
            pagination?.HasMore !== false || pagination.TotalCount !== rows.length || rows.length > 1) {
          return { status: 'unavailable' };
        }
        if (!rows.length) return { status: 'not_found' };
        const exam = rows[0];
        if (exam?.id !== examId || exam.patient_id !== actor.patientId || exam.branch_id !== branchId ||
            exam.status !== 1 || !id(exam.user_id) || !id(exam.create_date)) {
          return { status: 'unavailable' };
        }
        // The published contract does not link the exam to a visit or define details.data.
        return { status: 'ready', exam: { id: examId, branchId, doctorId: exam.user_id, createdAt: exam.create_date } };
      } catch {
        return { status: 'unavailable' };
      }
    },

    async appointments(session, { branchId, day } = {}) {
      if (!id(branchId) || !isDate(day)) return { status: 'invalid' };
      let actor;
      try {
        actor = await options.authorize(session, branchId);
      } catch {
        return { status: 'unavailable' };
      }
      if (!Array.isArray(actor?.branchIds) || !actor.branchIds.includes(branchId)) return { status: 'forbidden' };
      const scope = actor.role === 'patient' && id(actor.patientId) ? { patient_id: actor.patientId } :
        actor.role === 'doctor' && id(actor.staffId) ? { master_id: actor.staffId } : null;
      if (!scope) return { status: 'forbidden' };

      const appointments = [];
      const ids = new Set();
      const cursors = new Set();
      const from = Date.parse(day + 'T00:00:00+05:00') / 1000;
      let cursor;
      let expectedCount;
      try {
        for (let page = 0; page < maxPages; page++) {
          const response = await request('journal', {
            branch_id: branchId, day, rec_status: 1, ...scope, ...(cursor ? { cursor } : {}),
          });
          const rows = response?.Data;
          const pagination = response?.Pagination;
          if (response?.IsSuccess === false || !Array.isArray(rows) || typeof pagination?.HasMore !== 'boolean') {
            return { status: 'unavailable' };
          }
          const total = pagination.TotalCount;
          if (!Number.isSafeInteger(total) || total < 0 || (expectedCount !== undefined && total !== expectedCount)) {
            return { status: 'incomplete' };
          }
          expectedCount = total;
          if (appointments.length + rows.length > total) return { status: 'incomplete' };
          for (const row of rows) {
            const rowDay = row?.day;
            const reportedTime = row?.timefrom;
            const sameDay = rowDay === day || rowDay === from;
            const timeFrom = sameDay && Number.isSafeInteger(reportedTime) && reportedTime >= 0 && reportedTime < 86_400
              ? from + reportedTime : reportedTime;
            if (!id(row?.id) || ids.has(row.id) || row.branch_id !== branchId || row.rec_status !== 1 ||
                (scope.patient_id !== undefined && row.patient_id !== scope.patient_id) ||
                (scope.master_id !== undefined && row.master_id !== scope.master_id) ||
                (rowDay !== undefined && !sameDay) ||
                !Number.isSafeInteger(timeFrom) || timeFrom < from || timeFrom >= from + 86_400) {
              return { status: 'unavailable' };
            }
            ids.add(row.id);
            appointments.push({ id: row.id, branchId, timeFrom,
              status: Number.isSafeInteger(row.status) ? row.status : null });
          }
          if (!pagination.HasMore) {
            if (appointments.length !== total) return { status: 'incomplete' };
            appointments.sort((a, b) => a.timeFrom - b.timeFrom || a.id - b.id);
            return { status: 'ready', appointments };
          }
          if (!rows.length || appointments.length === total) return { status: 'incomplete' };
          cursor = pagination.NextCursor;
          if (typeof cursor !== 'string' || !cursor || cursors.has(cursor)) return { status: 'unavailable' };
          cursors.add(cursor);
        }
      } catch {
        return { status: 'unavailable' };
      }
      return { status: 'limit_exceeded' };
    },
  };
}
