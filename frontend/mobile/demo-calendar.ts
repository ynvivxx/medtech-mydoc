import { Platform } from 'react-native';
import { demoVisitStart, isUpcomingDemoVisit } from './demo';
import type { Clinic, Visit } from './demo';
import { exportTextFile } from './file-export';
import { getServiceById } from './src/data/clinicalData';

const title = 'Учебное событие';
const stamp = (date: Date) => date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
const escapeText = (value: string) => value.replace(/\\/g, '\\\\').replace(/[;,]/g, '\\$&').replace(/\r?\n/g, '\\n');

export async function openDemoCalendar(clinic: Clinic, visit: Visit) {
  if (visit.clinicId !== clinic.id || !isUpcomingDemoVisit(visit) || !clinic.slots.some((time) => time === visit.time)) {
    throw new Error('Missing scheduled visit');
  }
  const start = new Date(demoVisitStart(visit));
  const end = new Date(start.valueOf() + getServiceById(visit.serviceId).durationMinutes * 60_000);
  const location = clinic.name;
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

  const uid = ['mydoc', clinic.id, visit.day, visit.time.replace(':', '')].join('-') + '@mydoc.kz';
  const event = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//MyDoc//Calendar//EN',
    'BEGIN:VEVENT',
    'UID:' + uid,
    'DTSTAMP:' + stamp(new Date()),
    'DTSTART:' + stamp(start),
    'DTEND:' + stamp(end),
    'SUMMARY:' + title,
    'LOCATION:' + escapeText(location),
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');
  await exportTextFile('mydoc-appointment.ics', event, {
    mimeType: 'text/calendar', UTI: 'com.apple.ical.ics', dialogTitle: 'Событие календаря',
  });
}
