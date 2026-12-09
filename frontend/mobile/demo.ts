export const clinics = [
  { id: 'north', name: 'Клиника «Север»', branch: 'Центральный филиал', service: 'Консультация терапевта', doctor: 'Учебный врач А', slots: ['09:30', '11:00'] },
  { id: 'city', name: 'Клиника «Город»', branch: 'Восточный филиал', service: 'УЗИ', doctor: 'Учебный врач Б', slots: ['14:00', '15:30'] },
] as const;

export const demoDay = '10 декабря';
export const demoPatient = 'Учебный пациент';

export type Clinic = (typeof clinics)[number];
export type Visit = {
  id: string;
  clinicId: Clinic['id'];
  time: string;
  protocol?: string;
};

export function visitsForClinic(visits: readonly Visit[], clinic: Clinic) {
  return visits.filter((visit) => visit.clinicId === clinic.id);
}

export function freeSlots(visits: readonly Visit[], clinic: Clinic) {
  const occupied = visitsForClinic(visits, clinic);
  return clinic.slots.filter((time) => occupied.every((visit) => visit.time !== time));
}

export function bookVisit(visits: readonly Visit[], clinic: Clinic, time: string) {
  if (!freeSlots(visits, clinic).some((slot) => slot === time)) return visits;
  return [...visits, { id: clinic.id + '-' + time, clinicId: clinic.id, time }];
}

export function saveProtocol(
  visits: readonly Visit[],
  clinic: Clinic,
  visitId: string,
  draft: string,
) {
  const protocol = draft.trim();
  if (!protocol) return visits;
  return visits.map((visit) =>
    visit.id === visitId && visit.clinicId === clinic.id ? { ...visit, protocol } : visit,
  );
}
