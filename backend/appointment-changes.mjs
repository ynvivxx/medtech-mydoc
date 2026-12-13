import { completeJournal, journalMatches } from './booking.mjs';
import { createCatalog, isDate, myDocPrice } from './catalog.mjs';

const id = (value) => Number.isSafeInteger(value) && value > 0;
const clock = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const editableStatuses = new Set([1, 4, 5]);

function timestamp(day, time) {
  return Date.parse(day + 'T' + time + ':00+05:00');
}

function startsAt(row) {
  if (!Number.isSafeInteger(row.timefrom) || row.timefrom < 0) return NaN;
  const midnight = isDate(row.day) ? timestamp(row.day, '00:00') / 1000 : row.day;
  if (Number.isSafeInteger(midnight) && row.timefrom < 86_400) return (midnight + row.timefrom) * 1000;
  return row.timefrom >= 86_400 ? row.timefrom * 1000 : NaN;
}

// Deliberately private. The caller must own and atomically consume a separate, approved mutation grant.
export function createAppointmentChanges({ request, authorize, claimWrite, now = Date.now }) {
  if (![request, authorize, claimWrite].every((value) => typeof value === 'function')) {
    throw new Error('Appointment changes require a private resolver and an atomic approval grant');
  }
  const catalog = createCatalog({ request });

  async function read(s, recStatus) {
    const result = await request('journal', { id: s.appointmentId, branch_id: s.branchId, patient_id: s.patientId,
      ...(recStatus === undefined ? {} : { rec_status: recStatus }) });
    if (!completeJournal(result) || result.Data.length > 1) throw new Error('Appointment could not be verified');
    const row = result.Data[0];
    if (row && (row.id !== s.appointmentId || row.branch_id !== s.branchId || row.patient_id !== s.patientId ||
        ![0, 1].includes(row.rec_status) || (recStatus !== undefined && row.rec_status !== recStatus))) {
      throw new Error('Appointment scope could not be verified');
    }
    return row;
  }

  async function change(session, input, operation) {
    if (!input || ![input.appointmentId, input.branchId].every(id)) return { status: 'invalid' };
    const { appointmentId, branchId } = input;
    let sent = false;
    try {
      const actor = await authorize(session, { operation, appointmentId, branchId });
      if (actor?.role !== 'patient' || !id(actor.patientId) || !Array.isArray(actor.branchIds) ||
          !actor.branchIds.includes(branchId)) return { status: 'forbidden' };
      const scope = { appointmentId, branchId, patientId: actor.patientId };
      const active = await read(scope);
      if (!active) {
        return operation === 'cancel' && await read(scope, 0) ? { status: 'cancelled', appointmentId } : { status: 'unavailable' };
      }
      if (active.rec_status === 0) return operation === 'cancel' ? { status: 'cancelled', appointmentId } : { status: 'conflict' };
      const originalStart = startsAt(active);
      if (!editableStatuses.has(active.status) || !Number.isFinite(originalStart) || originalStart <= now()) {
        return { status: 'conflict' };
      }

      let expected;
      let duration;
      if (operation === 'move') {
        const { staffId, serviceId, day, time, quotedCost } = input;
        if (![staffId, serviceId].every(id) || !isDate(day) || typeof time !== 'string' || !clock.test(time) ||
            (quotedCost !== null && (typeof quotedCost !== 'number' || myDocPrice(quotedCost) === undefined))) {
          return { status: 'invalid' };
        }
        const newStart = timestamp(day, time);
        if (newStart <= now()) return { status: 'conflict' };
        const availability = await catalog.windows(branchId, serviceId, staffId, day);
        if (!availability || availability.date !== day) return { status: 'conflict' };
        duration = availability.durationSeconds;
        if (!id(duration)) return { status: 'duration_unavailable' };
        const start = (newStart - timestamp(day, '00:00')) / 1000;
        if (!availability.windows.some(({ startSeconds, endSeconds }) => start >= startSeconds && start + duration <= endSeconds)) {
          return { status: 'conflict' };
        }
        if (quotedCost !== (availability.cost ?? null)) return { status: 'price_changed' };
        expected = { day, time_from: time, master_id: staffId, service_ids: String(serviceId) };
      }
      if (originalStart <= now() || (expected && timestamp(expected.day, expected.time_from) <= now())) {
        return { status: 'conflict' };
      }
      if (!await claimWrite(actor, { operation, ...scope, selection: expected })) return { status: 'write_limit' };
      sent = true;
      const target = 'appointments/' + appointmentId;
      try {
        if (operation === 'cancel') await request(target, { branch_id: branchId }, { method: 'DELETE' });
        else await request(target, {}, { method: 'PATCH', body: expected });
      } catch {
        // The journal can confirm the change even if the mutation response was lost.
      }
      const confirmed = await read(scope, operation === 'cancel' ? 0 : 1);
      if (operation === 'cancel' && confirmed) return { status: 'cancelled', appointmentId };
      if (operation === 'move' && journalMatches(confirmed, { ...expected, branch_id: branchId, cl_id: scope.patientId }, duration)) {
        return { status: 'moved', appointmentId };
      }
      return { status: 'unknown' };
    } catch {
      return { status: sent ? 'unknown' : 'unavailable' };
    }
  }

  return {
    cancel: (session, input) => change(session, input, 'cancel'),
    move: (session, input) => change(session, input, 'move'),
  };
}
