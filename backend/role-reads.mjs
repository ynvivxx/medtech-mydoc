import { createMyDocRequest, isDate, myDocPrice, MyDocHttpError } from './catalog.mjs';
import { journalMatches } from './booking.mjs';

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
            exam.status !== 1 || !id(exam.user_id) || !id(exam.create_date) ||
            !Number.isFinite(new Date(exam.create_date * 1000).getTime())) {
          return { status: 'unavailable' };
        }
        // The published contract does not link the exam to a visit or define details.data.
        return { status: 'ready', exam: { id: examId, branchId, doctorId: exam.user_id, createdAt: exam.create_date } };
      } catch (error) {
        if (error instanceof MyDocHttpError && [401, 403, 404, 405].includes(error.status)) {
          return { status: 'forbidden' };
        }
        return { status: 'unavailable' };
      }
    },

    async appointments(session, { branchId, day, appointmentId } = {}) {
      if (!id(branchId) || !isDate(day) || (appointmentId !== undefined && !id(appointmentId))) return { status: 'invalid' };
      let actor;
      try {
        actor = await options.authorize(session, branchId);
      } catch {
        return { status: 'unavailable' };
      }
      if (!Array.isArray(actor?.branchIds) || !actor.branchIds.includes(branchId)) return { status: 'forbidden' };
      if (options.visitDetails && (!id(actor.patientId) || !id(actor.staffId) ||
        !['patient', 'doctor'].includes(actor.role))) return { status: 'forbidden' };
      const scope = options.visitDetails ? { patient_id: actor.patientId, master_id: actor.staffId } :
        actor.role === 'patient' && id(actor.patientId) ? { patient_id: actor.patientId } :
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
            ...(appointmentId === undefined ? {} : { id: appointmentId }),
          });
          const rows = response?.Data;
          const pagination = response?.Pagination;
          if (response?.IsSuccess !== true || !Array.isArray(rows) || typeof pagination?.HasMore !== 'boolean') {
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
                (appointmentId !== undefined && row.id !== appointmentId) ||
                (scope.patient_id !== undefined && row.patient_id !== scope.patient_id) ||
                (scope.master_id !== undefined && row.master_id !== scope.master_id) ||
                (rowDay !== undefined && !sameDay) ||
                !Number.isSafeInteger(timeFrom) || timeFrom < from || timeFrom >= from + 86_400) {
              return { status: 'unavailable' };
            }
            ids.add(row.id);
            const details = options.visitDetails && detailedVisit(row, day, timeFrom, branchId, scope);
            if (options.visitDetails && !details) return { status: 'incomplete' };
            appointments.push({ id: row.id, branchId, timeFrom, ...(details || {}),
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
      } catch (error) {
        if (error instanceof MyDocHttpError && [401, 403].includes(error.status)) return { status: 'forbidden' };
        return { status: 'unavailable' };
      }
      return { status: 'limit_exceeded' };
    },
  };
}

function detailedVisit(row, day, timeFrom, branchId, scope) {
  if (!id(scope.patient_id) || !id(scope.master_id) || timeFrom % 60 !== 0) return null;
  const time = new Date((timeFrom + 18_000) * 1000).toISOString().slice(11, 16);
  const service = Array.isArray(row.details) && row.details.find((detail) => detail?.detail_status === 1);
  if (!id(service?.service_id) || !journalMatches(row, { day, time_from: time, branch_id: branchId,
    cl_id: scope.patient_id, master_id: scope.master_id, service_ids: String(service.service_id) }, service.duration)) return null;
  return { appointmentId: row.id, day, time, serviceId: service.service_id, staffId: scope.master_id,
    duration: service.duration, journalStatus: Number.isSafeInteger(row.status) ? row.status : undefined,
    journalCost: myDocPrice(service.cost) };
}
