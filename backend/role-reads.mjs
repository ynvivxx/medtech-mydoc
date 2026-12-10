import { createMyDocRequest, isDate } from './catalog.mjs';

const id = (value) => Number.isSafeInteger(value) && value > 0;

// Private reader. A future gateway must supply a verified MyDoc session and the actor's real scopes.
export function createRoleReader(options) {
  if (typeof options.authorize !== 'function') throw new Error('Нужен подтверждённый контракт сессии MyDoc.');
  const request = options.request ?? createMyDocRequest(options);

  return {
    async appointments(session, { branchId, day } = {}) {
      if (!id(branchId) || !isDate(day)) return { status: 'invalid' };
      const actor = await options.authorize(session, branchId);
      if (!actor?.branchIds?.includes(branchId)) return { status: 'forbidden' };
      const scope = actor.role === 'patient' && id(actor.patientId) ? { patient_id: actor.patientId } :
        actor.role === 'doctor' && id(actor.staffId) ? { master_id: actor.staffId } : null;
      if (!scope) return { status: 'forbidden' };

      const appointments = [];
      const ids = new Set();
      const cursors = new Set();
      const from = Date.parse(day + 'T00:00:00+05:00') / 1000;
      let cursor;
      try {
        for (let page = 0; page < 20; page++) {
          const response = await request('journal', {
            branch_id: branchId, day, rec_status: 1, ...scope, ...(cursor ? { cursor } : {}),
          });
          if (!Array.isArray(response.Data)) return { status: 'unavailable' };
          for (const row of response.Data) {
            if (!id(row?.id) || ids.has(row.id) || row.branch_id !== branchId || row.rec_status !== 1 ||
                (scope.patient_id !== undefined && row.patient_id !== scope.patient_id) ||
                (scope.master_id !== undefined && row.master_id !== scope.master_id) ||
                !Number.isSafeInteger(row.timefrom) || row.timefrom < from || row.timefrom >= from + 86_400) {
              return { status: 'unavailable' };
            }
            ids.add(row.id);
            appointments.push({ id: row.id, branchId, timeFrom: row.timefrom,
              status: Number.isSafeInteger(row.status) ? row.status : null });
          }
          if (response.Pagination?.HasMore === false) {
            appointments.sort((a, b) => a.timeFrom - b.timeFrom || a.id - b.id);
            return { status: 'ready', appointments };
          }
          cursor = response.Pagination?.NextCursor;
          if (response.Pagination?.HasMore !== true || typeof cursor !== 'string' ||
              !cursor || cursors.has(cursor)) return { status: 'unavailable' };
          cursors.add(cursor);
        }
      } catch {
        return { status: 'unavailable' };
      }
      return { status: 'unavailable' };
    },
  };
}
