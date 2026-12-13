import { Platform } from 'react-native';
import { demoVisitStart, isUpcomingDemoVisit } from './demo';
import type { Clinic, Visit } from './demo';
import { exportTextFile } from './file-export';
import { getServiceById } from './src/data/clinicalData';

const stamp = (date: Date) => date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
const escapeText = (value: string) => value.replace(/\\/g, '\\\\').replace(/[;,]/g, '\\$&').replace(/\r\n|\r|\n/g, '\\n');

// RFC 5545 counts octets, not JavaScript characters. Continuation whitespace is included.
export function foldCalendarLine(line: string) {
  const parts: string[] = [];
  let current = '';
  let bytes = 0;
  for (const char of line) {
    const point = char.codePointAt(0)!;
    const size = point <= 0x7f ? 1 : point <= 0x7ff ? 2 : point <= 0xffff ? 3 : 4;
    if (bytes + size > 75) {
      parts.push(current);
      current = ' ';
      bytes = 1;
    }
    current += char;
    bytes += size;
  }
  parts.push(current);
  return parts.join('\r\n');
}

export async function openDemoCalendar(clinic: Clinic, visit: Visit) {
  if (visit.clinicId !== clinic.id || !isUpcomingDemoVisit(visit) || !clinic.slots.some((time) => time === visit.time)) {
    throw new Error('Missing scheduled visit');
  }
  const start = demoVisitStart(visit);
  const duration = getServiceById(visit.serviceId).durationMinutes * 60;
  const id = [clinic.id, visit.day, visit.time.replace(':', '')].join('-');
  await openVisitCalendar(start, duration, id, clinic.name, 'Учебное событие');
}

export async function openVisitCalendar(startAt: number, duration: number, id: string, location: string, title = 'Приём') {
  if (!Number.isFinite(startAt) || startAt <= Date.now() || !Number.isSafeInteger(duration) || duration <= 0) {
    throw new Error('Missing future visit');
  }
  const start = new Date(startAt);
  const end = new Date(startAt + duration * 1000);
  if (Platform.OS === 'android') {
    try {
      const { startActivityAsync } = await import('expo-intent-launcher');
      await startActivityAsync('android.intent.action.INSERT', {
        data: 'content://com.android.calendar/events',
        extra: { title, eventLocation: location, beginTime: start.valueOf(), endTime: end.valueOf() },
      });
      return;
    } catch {
      // Calendar apps may not provide an insert activity. Offer the same event as a file.
    }
  }

  if (!/^[A-Za-z0-9_-]+$/.test(id)) throw new Error('Invalid calendar event ID');
  const uid = 'mydoc-' + id + '@mydoc.kz';
  const event = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//MyDoc//Calendar//EN',
    'BEGIN:VEVENT',
    'UID:' + uid,
    'DTSTAMP:' + stamp(new Date()),
    'DTSTART:' + stamp(start),
    'DTEND:' + stamp(end),
    'SUMMARY:' + escapeText(title),
    'LOCATION:' + escapeText(location),
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].map(foldCalendarLine).join('\r\n');
  await exportTextFile('mydoc-appointment.ics', event, {
    mimeType: 'text/calendar', UTI: 'com.apple.ical.ics', dialogTitle: 'Событие календаря',
  });
}
