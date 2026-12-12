import AsyncStorage from '@react-native-async-storage/async-storage';
import { clinics, demoVisitId, isDemoDay, legacyDemoDay, parseDemoProtocol } from './demo';
import type { Visit } from './demo';

const storageKey = 'mydoc:synthetic-visits:v1';

export async function loadDemoVisits(): Promise<Visit[]> {
  const raw = await AsyncStorage.getItem(storageKey);
  if (raw === null) return [];
  const stored: unknown = JSON.parse(raw);
  if (!Array.isArray(stored)) throw new Error('Invalid demo visits');
  const visits: Visit[] = [];
  const ids = new Set<string>();
  for (const item of stored) {
    const clinic = clinics.find((entry) => entry.id === item?.clinicId);
    const day = item?.day === undefined ? legacyDemoDay : item.day;
    const protocolFields = item?.protocolFields === undefined ? undefined : parseDemoProtocol(item.protocolFields);
    if (
      !clinic ||
      !isDemoDay(day) ||
      protocolFields === null ||
      !clinic.slots.some((slot) => slot === item.time) ||
      item.id !== demoVisitId(clinic.id, day, item.time) ||
      ids.has(item.id) ||
      (item.protocol !== undefined && typeof item.protocol !== 'string') ||
      (item.completed !== undefined && typeof item.completed !== 'boolean') ||
      (item.patientName !== undefined && typeof item.patientName !== 'string') ||
      (item.serviceId !== undefined && typeof item.serviceId !== 'string') ||
      (item.doctorId !== undefined && typeof item.doctorId !== 'string')
    ) {
      throw new Error('Invalid demo visit');
    }
    ids.add(item.id);
    visits.push({
      id: item.id,
      clinicId: clinic.id,
      day,
      time: item.time,
      patientName: item.patientName,
      serviceId: item.serviceId,
      doctorId: item.doctorId,
      protocol: item.protocol,
      protocolFields,
      completed: item.completed,
    });
  }
  return visits;
}

export function persistDemoVisits(visits: readonly Visit[]) {
  return AsyncStorage.setItem(storageKey, JSON.stringify(visits));
}
