import type { Clinic, Visit } from './demo';
import { demoPatient, demoProtocolFields, formatDemoDay, visitProtocol } from './demo';
import { getDoctorById, getServiceById } from './src/data/clinicalData';
import { exportTextFile } from './file-export';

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
    ...demoProtocolFields.filter(({ key }) => protocol[key]).map(({ key, label }) => label + ': ' + protocol[key]),
  ].join('\n');

  await exportTextFile(filename, text, { mimeType: 'text/plain', UTI: 'public.plain-text', dialogTitle: 'Протокол приёма' });
}
