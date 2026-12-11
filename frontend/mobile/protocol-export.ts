import type { Clinic, Visit } from './demo';
import { demoPatient, demoProtocolFields, formatDemoDay, visitProtocol } from './demo';
import { exportTextFile } from './file-export';

export async function exportDemoProtocol(clinic: Clinic, visit: Visit) {
  const protocol = visitProtocol(visit);
  if (!protocol || visit.clinicId !== clinic.id) throw new Error('Missing demo protocol');
  const filename = 'mydoc-demo-' + visit.id.replace(/[^a-zA-Z0-9-]/g, '') + '.txt';
  const text = [
    'Учебный протокол MyDoc',
    'Синтетические данные',
    clinic.name + ' · ' + clinic.branch,
    formatDemoDay(visit.day) + ', ' + visit.time,
    clinic.service + ' · ' + clinic.doctor,
    'Пациент: ' + demoPatient,
    'Учебный визит: ' + visit.id,
    '',
    ...demoProtocolFields.filter(({ key }) => protocol[key]).map(({ key, label }) => label + ': ' + protocol[key]),
  ].join('\n');

  await exportTextFile(filename, text, { mimeType: 'text/plain', UTI: 'public.plain-text', dialogTitle: 'Учебный протокол' });
}
