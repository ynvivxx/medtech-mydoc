export const clinics = [
  {
    id: 'north',
    name: 'Клиника «Север»',
    branch: 'Центральный филиал',
    service: 'Первичный приём терапевта',
    doctor: 'Ахметов Серик Болатович',
    slots: ['09:00', '09:30', '10:30', '11:00', '14:00', '15:30', '16:00', '17:30', '18:00'],
    durationMinutes: 30,
  },
  {
    id: 'city',
    name: 'Клиника «Юг»',
    branch: 'Диагностик Плюс',
    service: 'УЗИ органов брюшной полости',
    doctor: 'Нургалиева Дана Ерлановна',
    slots: ['09:30', '10:30', '11:00', '14:00', '15:30', '16:30', '17:30'],
    durationMinutes: 20,
  },
] as const;

export const legacyDemoDay = '2026-12-10';
const clinicOffsetMs = 5 * 60 * 60_000;
const dayMs = 24 * 60 * 60_000;
const demoDayFormat = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});
const shortDayFormat = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});

export const demoPatient = 'Сериков Азамат Нурланович';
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
  patientName?: string;
  serviceId?: string;
  doctorId?: string;
  protocol?: string;
  protocolFields?: DemoProtocol;
  revision?: number;
  completed?: boolean;
};

export function isDemoDay(day: unknown): day is string {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const utc = new Date(day + 'T12:00:00Z');
  return Number.isFinite(utc.valueOf()) && utc.toISOString().slice(0, 10) === day;
}

export function formatDemoDay(day: string) {
  return demoDayFormat.format(new Date(day + 'T12:00:00Z'));
}

export function formatShortDemoDay(day: string) {
  return shortDayFormat.format(new Date(day + 'T12:00:00Z')).replace('.', '');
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
  return !visit.completed && !visitProtocol(visit) && demoVisitStart(visit) > now;
}

export function completeDemoVisit(visits: readonly Visit[], clinic: Clinic, visitId: string) {
  return visits.map((visit) => visit.id === visitId && visit.clinicId === clinic.id
    ? { ...visit, completed: true } : visit);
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

export function bookVisit(
  visits: readonly Visit[],
  clinic: Clinic,
  day: string,
  time: string,
  meta?: { serviceId?: string; doctorId?: string },
) {
  if (!freeSlots(visits, clinic, day).some((slot) => slot === time)) return visits;
  return [
    ...visits,
    {
      id: demoVisitId(clinic.id, day, time),
      clinicId: clinic.id,
      day,
      time,
      ...(meta?.serviceId ? { serviceId: meta.serviceId } : {}),
      ...(meta?.doctorId ? { doctorId: meta.doctorId } : {}),
    },
  ];
}

export function cancelVisit(visits: readonly Visit[], clinic: Clinic, visitId: string) {
  const target = visits.find((visit) => visit.id === visitId && visit.clinicId === clinic.id);
  return target && isUpcomingDemoVisit(target) ? visits.filter((visit) => visit !== target) : visits;
}

export function rescheduleVisit(
  visits: readonly Visit[],
  clinic: Clinic,
  visitId: string,
  newDay: string,
  newTime: string,
) {
  const target = visits.find((visit) => visit.id === visitId && visit.clinicId === clinic.id);
  if (!target || !isUpcomingDemoVisit(target)) return visits;
  const withoutTarget = visits.filter((visit) => !(visit.id === visitId && visit.clinicId === clinic.id));
  if (!freeSlots(withoutTarget, clinic, newDay).some((slot) => slot === newTime)) return visits;
  return [
    ...withoutTarget,
    {
      ...target,
      id: demoVisitId(clinic.id, newDay, newTime),
      day: newDay,
      time: newTime,
    },
  ];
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
