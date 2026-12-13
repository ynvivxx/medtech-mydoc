import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { completeJournal, createBooking, journalMatches } from './booking.mjs';
import { createSqliteBookingAttempts } from './booking-attempts.mjs';
import { createBookingHttp } from './booking-http.mjs';
import { isDate } from './catalog.mjs';

const validCode = /^[A-Za-z0-9_-]{43}$/;
const digest = (value) => createHash('sha256').update(value).digest();
const positiveId = (value) => Number.isSafeInteger(value) && value > 0;

export function openTestBooking(request, visit, config, { now = Date.now } = {}) {
  const { code, file, sourceId, countryId, serviceId, staffId, day, time } = config;
  const { branchId, patientId } = visit;
  if (!validCode.test(code ?? '') || code === visit.code || code === visit.doctorCode ||
      ![branchId, patientId, sourceId, countryId, serviceId, staffId].every(positiveId) || !isDate(day) ||
      !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time ?? '') || (day === visit.day && time === visit.time)) {
    throw new Error('Invalid authorized test booking configuration');
  }
  const proof = digest(code);
  const matchesCode = (value) => validCode.test(value ?? '') && timingSafeEqual(proof, digest(value));
  const selection = { branchId, serviceId, staffId, day, time };
  const attempts = createSqliteBookingAttempts(file);
  const startsAt = Date.parse(day + 'T' + time + ':00+05:00');
  const booking = createBooking({ request, attempts, requireQuote: true,
    authorize: (session, _branch, input) => matchesCode(session) &&
      Object.entries(selection).every(([key, value]) => input[key] === value)
      ? { role: 'patient', patientId, countryId, sourceId, branchIds: [branchId] } : null,
    async beforeWrite(body, duration) {
      if (attempts.hasDispatched()) return 'write_limit';
      if (startsAt <= now()) return 'conflict';
      const journal = await request('journal', { branch_id: branchId, patient_id: patientId,
        master_id: staffId, day, rec_status: 1 });
      if (!completeJournal(journal)) return 'unavailable';
      if (journal.Data.some((row) => journalMatches(row, body, duration)) || startsAt <= now()) return 'conflict';
      return attempts.claimDispatch() ? null : 'write_limit';
    },
  });
  return {
    http: createBookingHttp(booking),
    matchesCode,
    async state(session) {
      const result = await booking.reconcile(session, { ...selection, attemptId: randomUUID() });
      return { ...selection, canSubmit: !attempts.hasDispatched() && startsAt > now() && result.status === 'no_attempt',
        status: result.status, ...(result.status === 'confirmed' ? { appointmentId: result.appointmentId } : {}) };
    },
    async confirmedVisit({ assignedStaffId, appointmentId } = {}) {
      if (assignedStaffId !== undefined && assignedStaffId !== staffId) return null;
      const result = await booking.reconcile(code, { ...selection, attemptId: randomUUID() });
      if (result.status !== 'confirmed' ||
          (appointmentId !== undefined && result.appointmentId !== appointmentId)) return null;
      appointmentId = result.appointmentId;
      const journal = await request('journal', { id: appointmentId, branch_id: branchId, patient_id: patientId });
      const row = journal?.Data?.[0];
      const detail = row?.details?.find(({ detail_status }) => detail_status === 1);
      if (!completeJournal(journal) || journal.Data.length !== 1 || row?.id !== appointmentId ||
          !journalMatches(row, { branch_id: branchId, cl_id: patientId, master_id: staffId,
            service_ids: String(serviceId), day, time_from: time }, detail?.duration)) return null;
      return { ...selection, appointmentId, duration: detail.duration, journalStatus: row.status, journalCost: detail.cost };
    },
    close: () => attempts.close(),
  };
}
