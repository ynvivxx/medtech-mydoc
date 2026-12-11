export const clinics = [
  { id: 'north', name: 'Клиника «Север»', branch: 'Центральный филиал', service: 'Консультация терапевта', doctor: 'Учебный врач А', slots: ['09:30', '11:00'], durationMinutes: 30 },
  { id: 'city', name: 'Клиника «Город»', branch: 'Восточный филиал', service: 'УЗИ', doctor: 'Учебный врач Б', slots: ['14:00', '15:30'], durationMinutes: 20 },
] as const;

export const legacyDemoDay = '2026-12-10';
const clinicOffsetMs = 5 * 60 * 60_000;
const dayMs = 24 * 60 * 60_000;
const demoDayFormat = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
});
export const demoPatient = 'Учебный пациент';
export const protocolFieldLimit = 1500;
export const demoProtocolFields = [
  { key: 'complaints', label: 'Жалобы' },
  { key: 'examination', label: 'Осмотр' },
  { key: 'conclusion', label: 'Заключение' },
  { key: 'recommendations', label: 'Рекомендации' },
] as const;
export type DemoProtocol = Record<(typeof demoProtocolFields)[number]['key'], string>;

export type Clinic = (typeof clinics)[number];
export type Visit = {
  id: string;
  clinicId: Clinic['id'];
  day: string;
  time: string;
  protocol?: string;
  protocolFields?: DemoProtocol;
  revision?: number;
};

export function isDemoDay(day: unknown): day is string {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const utc = new Date(day + 'T12:00:00Z');
  return Number.isFinite(utc.valueOf()) && utc.toISOString().slice(0, 10) === day;
}

export function formatDemoDay(day: string) {
  return demoDayFormat.format(new Date(day + 'T12:00:00Z'));
}

export function upcomingDemoDays(now = Date.now()) {
  const clinicClock = new Date(now + clinicOffsetMs);
  const midnight = Date.parse(clinicClock.toISOString().slice(0, 10) + 'T00:00:00Z');
  return [1, 2, 3].map((offset) => new Date(midnight + offset * dayMs).toISOString().slice(0, 10));
}

export function demoVisitId(clinicId: Clinic['id'], day: string, time: string) {
  return day === legacyDemoDay ? clinicId + '-' + time : clinicId + '-' + day + '-' + time;
}

export function demoVisitStart(visit: Pick<Visit, 'day' | 'time'>) {
  return Date.parse(visit.day + 'T' + visit.time + ':00+05:00');
}

export function isUpcomingDemoVisit(visit: Visit, now = Date.now()) {
  return !visitProtocol(visit) && demoVisitStart(visit) > now;
}

export function compareDemoVisits(left: Visit, right: Visit) {
  return left.day.localeCompare(right.day) || left.time.localeCompare(right.time);
}

export function emptyDemoProtocol(): DemoProtocol {
  return { complaints: '', examination: '', conclusion: '', recommendations: '' };
}

export function parseDemoProtocol(input: unknown): DemoProtocol | null {
  if (!input || typeof input !== 'object') return null;
  const fields = emptyDemoProtocol();
  for (const { key } of demoProtocolFields) {
    const value = (input as Partial<DemoProtocol>)[key];
    if (typeof value !== 'string' || value.length > protocolFieldLimit) return null;
    fields[key] = value.trim();
  }
  return fields.conclusion ? fields : null;
}

export function visitProtocol(visit: Visit): DemoProtocol | null {
  if (visit.protocolFields) return visit.protocolFields;
  return visit.protocol?.trim() ? { ...emptyDemoProtocol(), conclusion: visit.protocol } : null;
}

export function visitsForClinic(visits: readonly Visit[], clinic: Clinic) {
  return visits.filter((visit) => visit.clinicId === clinic.id);
}

export function freeSlots(visits: readonly Visit[], clinic: Clinic, day: string) {
  if (!upcomingDemoDays().includes(day)) return [];
  const occupied = visitsForClinic(visits, clinic).filter((visit) => visit.day === day);
  return clinic.slots.filter((time) => occupied.every((visit) => visit.time !== time));
}

export function bookVisit(visits: readonly Visit[], clinic: Clinic, day: string, time: string) {
  if (!freeSlots(visits, clinic, day).some((slot) => slot === time)) return visits;
  return [...visits, { id: demoVisitId(clinic.id, day, time), clinicId: clinic.id, day, time }];
}

export function saveProtocol(
  visits: readonly Visit[],
  clinic: Clinic,
  visitId: string,
  draft: DemoProtocol,
) {
  const protocolFields = parseDemoProtocol(draft);
  if (!protocolFields) return visits;
  return visits.map((visit) =>
    visit.id === visitId && visit.clinicId === clinic.id ? { ...visit, protocolFields } : visit,
  );
}
