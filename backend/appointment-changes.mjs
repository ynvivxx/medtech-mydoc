import { completeJournal, journalMatches } from './booking.mjs';
import { isDate } from './catalog.mjs';

const validId = (value) => Number.isSafeInteger(value) && value > 0;
const validTime = (value) => typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
const unknown = Object.freeze({ status: 'unknown' });

// The caller must provide a server-owned grant for one operation and a persistent dispatch claim.
export function createAppointmentChange({ request, catalog, authorize, claimDispatch, grant, now = Date.now }) {
  const { appointmentId, patientId, branchId, staffId, serviceId, day, time, duration, expectedStatus, target } = grant;
  if (![appointmentId, patientId, branchId, staffId, serviceId, duration, expectedStatus].every(validId) ||
      !isDate(day) || !validTime(time) || duration > 86_400 ||
      !['cancel', 'move'].includes(grant.operation) ||
      (grant.operation === 'move' && (!target || !isDate(target.day) || !validTime(target.time) ||
        (target.day === day && target.time === time))) || typeof claimDispatch !== 'function') {
    throw new Error('Invalid appointment change grant');
  }
  const moving = grant.operation === 'move';
  const query = { id: appointmentId, branch_id: branchId, patient_id: patientId };
  const visitMatch = { branch_id: branchId, cl_id: patientId, master_id: staffId, service_ids: String(serviceId) };
  const before = { ...visitMatch, day, time_from: time };
  const after = moving ? { ...visitMatch, day: target.day, time_from: target.time } : null;
  const endpoint = 'appointments/' + appointmentId;
  const startsAt = Date.parse(day + 'T' + time + ':00+05:00');

  async function read() {
    let result = await request('journal', query);
    if (!moving && completeJournal(result) && result.Data.length === 0) {
      result = await request('journal', { ...query, rec_status: 0 });
    }
    if (!completeJournal(result) || result.Data.length !== 1) return unknown;
    const [row] = result.Data;
    if (row.id !== appointmentId || row.branch_id !== branchId || row.patient_id !== patientId) return { status: 'forbidden' };
    if (moving && journalMatches(row, after, duration)) return { status: 'confirmed' };
    if (!moving && row.rec_status === 0 && journalMatches({ ...row, rec_status: 1 }, before, duration)) {
      return { status: 'confirmed' };
    }
    return row.status === expectedStatus && journalMatches(row, before, duration) ?
      { status: 'unchanged' } : { status: 'conflict' };
  }

  async function allowed(session) {
    const actor = await authorize(session);
    return actor?.role === 'patient' && actor.patientId === patientId && actor.branchIds?.includes(branchId);
  }

  return {
    async check(session) {
      try { return await allowed(session) ? await read() : { status: 'forbidden' }; }
      catch { return unknown; }
    },
    async confirm(session) {
      try {
        if (!await allowed(session)) return { status: 'forbidden' };
        const current = await read();
        if (current.status !== 'unchanged') return current;
        if (startsAt <= now()) return { status: 'conflict' };
        if (moving) {
          const { day, time } = target;
          const [hours, minutes] = time.split(':').map(Number);
          const start = hours * 3600 + minutes * 60;
          const availability = await catalog.windows(branchId, serviceId, staffId, day);
          if (Date.parse(day + 'T' + time + ':00+05:00') <= now() || availability?.date !== day ||
              availability.durationSeconds !== duration ||
              !availability.windows.some((window) => start >= window.startSeconds && start + duration <= window.endSeconds)) {
            return { status: 'conflict' };
          }
          if (target.quotedCost !== (availability.cost ?? null)) return { status: 'price_changed' };
        }
        if (!await claimDispatch()) return unknown;
        let rejected = false;
        try {
          const result = await request(endpoint, moving ? {} : { branch_id: branchId }, {
            method: moving ? 'PATCH' : 'DELETE',
            ...(moving ? { body: { day: target.day, time_from: target.time, master_id: staffId, service_ids: String(serviceId) } } : {}),
            acceptRejection: true,
          });
          rejected = result?.IsSuccess === false;
        } catch {
          // The upstream may have received the change. Reconcile before reporting status.
        }
        const refreshed = await read();
        if (refreshed.status === 'confirmed') return refreshed;
        return rejected && refreshed.status === 'unchanged' ? { status: 'rejected' } : unknown;
      } catch {
        return unknown;
      }
    },
  };
}
