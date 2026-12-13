import type { Clinic, DemoProtocol, Visit } from './demo';
import { demoPatient, demoProtocolFields, formatDemoDay, visitProtocol } from './demo';
import { getDoctorById, getServiceById } from './src/data/clinicalData';
import { exportTextFile } from './file-export';

function protocolLines(protocol: DemoProtocol) {
  return demoProtocolFields.filter(({ key }) => protocol[key]).map(({ key, label }) => label + ': ' + protocol[key]);
}

export async function exportTestVisitProtocol(visit: { appointmentId: number; day: string; time: string }, protocol: DemoProtocol) {
  const text = [
    'Учебный протокол · Синтетические данные',
    'Визит MyDoc №' + visit.appointmentId,
    formatDemoDay(visit.day) + ', ' + visit.time + ' (UTC+5)',
    '',
    ...protocolLines(protocol),
  ].join('\n');
  await exportTextFile('mydoc-training-' + visit.appointmentId + '.txt', text,
    { mimeType: 'text/plain', UTI: 'public.plain-text', dialogTitle: 'Учебный протокол' });
}

export async function exportDemoProtocol(clinic: Clinic, visit: Visit) {
  const protocol = visitProtocol(visit);
  if (!protocol || visit.clinicId !== clinic.id) throw new Error('Missing protocol');
  const service = visit.serviceId ? getServiceById(visit.serviceId).title : clinic.service;
  const doctor = visit.doctorId ? getDoctorById(visit.doctorId).fullName : clinic.doctor;
  const filename = 'mydoc-protocol-' + visit.day + '-' + visit.time.replace(':', '') + '.txt';
  const text = [
    'Учебный протокол · Синтетические данные',
    clinic.name + ' · ' + clinic.branch,
    formatDemoDay(visit.day) + ', ' + visit.time,
    service + ' · ' + doctor,
    'Пациент: ' + demoPatient,
    '',
    ...protocolLines(protocol),
  ].join('\n');

  await exportTextFile(filename, text, { mimeType: 'text/plain', UTI: 'public.plain-text', dialogTitle: 'Протокол приёма' });
}
