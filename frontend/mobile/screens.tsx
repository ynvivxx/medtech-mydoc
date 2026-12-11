import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { clinics, demoDay, demoPatient } from './demo';
import type { Clinic, Visit } from './demo';
import { colors, radius, spacing } from './theme';
import { Action, Icon, LinkCard, Page, Symbol, ui } from './ui';

export type Role = 'patient' | 'doctor';

export function DemoRoles({ onRole, onBack }: { onRole: (role: Role) => void; onBack: () => void }) {
  return (
    <Page title="Учебные кабинеты" onBack={onBack}>
      <LinkCard title="Я пациент" description="Запись на приём и просмотр визитов" icon="person-outline" onPress={() => onRole('patient')} />
      <LinkCard title="Я врач" description="Расписание приёмов и заполнение протоколов" icon="medkit-outline" onPress={() => onRole('doctor')} />
      <Text style={ui.muted}>Дата учебного сценария: {demoDay}. Вымышленные записи и протоколы доступны до перезапуска приложения.</Text>
    </Page>
  );
}

export function DoctorHome({ clinic, visits, onBack, onClinic, onOpen }: {
  clinic: Clinic;
  visits: readonly Visit[];
  onBack: () => void;
  onClinic: () => void;
  onOpen: (id: string) => void;
}) {
  return (
    <Page title="Расписание врача" onBack={onBack}>
      <LinkCard title={clinic.name} description={clinic.branch} icon="business-outline" onPress={onClinic} />
      <View style={demoUi.dateBar}>
        <Icon name="calendar-outline" />
        <View style={ui.linkText}>
          <Text accessibilityRole="header" style={ui.heading}>{demoDay}</Text>
          <Text style={ui.muted}>{clinic.doctor}</Text>
        </View>
      </View>
      {visits.length ? <AppointmentRows visits={visits} clinic={clinic} doctor onOpen={onOpen} /> : (
        <View style={ui.card}>
          <Symbol name="time-outline" />
          <Text style={ui.heading}>Приёмов пока нет</Text>
          <Text style={ui.muted}>Здесь появятся учебные приёмы этой клиники.</Text>
        </View>
      )}
    </Page>
  );
}

export function ClinicPicker({ onSelect, onBack, booking = false }: {
  onSelect: (clinic: Clinic) => void;
  onBack: () => void;
  booking?: boolean;
}) {
  return (
    <Page title="Выберите клинику" onBack={onBack}>
      {booking && <BookingProgress step={1} />}
      {clinics.map((clinic) => (
        <LinkCard key={clinic.id} title={clinic.name} description={clinic.branch}
          icon="business-outline" onPress={() => onSelect(clinic)} />
      ))}
    </Page>
  );
}

export type DemoBookingStep = 'service' | 'doctor' | 'date' | 'time' | 'review';

const bookingTitles: Record<DemoBookingStep, string> = {
  service: 'Выберите услугу',
  doctor: 'Выберите врача',
  date: 'Выберите дату',
  time: 'Выберите время',
  review: 'Проверьте запись',
};

const bookingSteps: Record<DemoBookingStep, number> = { service: 2, doctor: 3, date: 4, time: 5, review: 6 };

function BookingProgress({ step }: { step: number }) {
  return (
    <View style={ui.intro}>
      <Text style={ui.caption}>Шаг {step} из 6</Text>
      <View style={demoUi.progress}>
        {Array.from({ length: 6 }, (_, index) => (
          <View key={index} style={[demoUi.segment, index < step && demoUi.segmentComplete]} />
        ))}
      </View>
    </View>
  );
}

export function Booking({ clinic, slots, step, time, onNext, onTime, onBook, onBack }: {
  clinic: Clinic;
  slots: readonly string[];
  step: DemoBookingStep;
  time?: string;
  onNext: () => void;
  onTime: (time: string) => void;
  onBook: (time: string) => void;
  onBack: () => void;
}) {
  const canBook = time !== undefined && slots.includes(time);

  return (
    <Page title={bookingTitles[step]} subtitle={clinic.name + ' · ' + clinic.branch} onBack={onBack}>
      <BookingProgress step={bookingSteps[step]} />
      {step === 'service' && <Action label={clinic.service} icon="medical-outline" variant="primary" onPress={onNext} />}
      {step === 'doctor' && (
        <>
          <Text style={ui.body}>{clinic.service}</Text>
          <Action label={clinic.doctor} icon="person-outline" variant="primary" onPress={onNext} />
        </>
      )}
      {step === 'date' && (
        <>
          <Text style={ui.body}>{clinic.service} · {clinic.doctor}</Text>
          <Action label={demoDay} icon="calendar-outline" variant="primary" onPress={onNext} />
        </>
      )}
      {step === 'time' && (
        <>
          <Text style={ui.body}>{demoDay} · {clinic.doctor}</Text>
          {slots.length === 0 && <Text style={ui.muted}>На этот день свободных учебных окон нет.</Text>}
          <View style={ui.row}>
            {slots.map((slot) => <Action key={slot} label={slot} icon="time-outline" onPress={() => onTime(slot)} />)}
          </View>
        </>
      )}
      {step === 'review' && (
        <>
          <View style={ui.card}>
            <View style={ui.inline}>
              <Icon name="calendar-outline" />
              <Text accessibilityRole="header" style={ui.heading}>{demoDay}, {time}</Text>
            </View>
            <Text style={ui.body}>{clinic.service}</Text>
            <Text style={ui.muted}>{clinic.doctor}</Text>
          </View>
          {canBook ? <Action label="Подтвердить учебную запись" icon="checkmark" variant="primary" onPress={() => onBook(time)} /> :
            <Text style={ui.muted}>Время уже занято. Вернитесь и выберите другое.</Text>}
          <Text style={ui.muted}>Запись сохранится в этом запуске приложения.</Text>
        </>
      )}
    </Page>
  );
}

export function VisitList({ clinic, visits, onOpen, onBook, onClinic, onBack }: {
  clinic: Clinic;
  visits: readonly Visit[];
  onOpen: (id: string) => void;
  onBook: () => void;
  onClinic: () => void;
  onBack: () => void;
}) {
  return (
    <Page title="Мои визиты" onBack={onBack}>
      <LinkCard title={clinic.name} description={clinic.branch} icon="business-outline" onPress={onClinic} />
      {visits.length === 0 ? (
        <View style={ui.card}>
          <Symbol name="calendar-outline" />
          <Text style={ui.heading}>Пока нет записей</Text>
          <Text style={ui.muted}>После записи визит появится здесь.</Text>
          <Action label="Записаться на учебный приём" icon="add" variant="primary" onPress={onBook} />
        </View>
      ) : (
        <>
          <Text accessibilityRole="header" style={ui.heading}>{demoDay}</Text>
          <AppointmentRows visits={visits} clinic={clinic} onOpen={onOpen} />
        </>
      )}
    </Page>
  );
}

function protocolStatus(visit: Visit) {
  return visit.protocol ? 'Протокол заполнен' : 'Протокол ожидается';
}

function ProtocolStatus({ visit }: { visit: Visit }) {
  return (
    <Text style={[demoUi.status, !visit.protocol && demoUi.waiting]}>{protocolStatus(visit)}</Text>
  );
}

function AppointmentRows({ clinic, visits, doctor = false, onOpen }: {
  clinic: Clinic;
  visits: readonly Visit[];
  doctor?: boolean;
  onOpen: (id: string) => void;
}) {
  const scheduled = [...visits].sort((a, b) => a.time.localeCompare(b.time));
  return (
    <View style={demoUi.group}>
      {scheduled.map((visit, index) => (
        <Pressable key={visit.id} accessibilityRole="button"
          accessibilityLabel={[visit.time, doctor ? demoPatient : demoDay, clinic.service, protocolStatus(visit)].join(', ')}
          onPress={() => onOpen(visit.id)}
          style={({ pressed }) => [demoUi.row, index > 0 && demoUi.separator, pressed && ui.rowPressed]}>
          <View style={demoUi.time}><Text style={demoUi.timeText}>{visit.time}</Text></View>
          <View style={ui.linkText}>
            <Text style={demoUi.rowTitle}>{doctor ? demoPatient : clinic.service}</Text>
            <Text style={ui.muted}>{doctor ? clinic.service : clinic.doctor}</Text>
            <ProtocolStatus visit={visit} />
          </View>
          <Icon name="chevron-forward" size={16} color={colors.muted} />
        </Pressable>
      ))}
    </View>
  );
}

export function VisitDetails({ role, clinic, visit, history, onSave, onBack, onDraftDirty }: {
  role: Role;
  clinic: Clinic;
  visit: Visit;
  history: readonly Visit[];
  onSave: (draft: string) => void;
  onBack: () => void;
  onDraftDirty: (dirty: boolean) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const doctor = role === 'doctor';
  return (
    <Page title="Детали визита" subtitle={clinic.name + ' · ' + clinic.branch} onBack={onBack}>
      <View style={ui.card}>
        <View style={ui.inline}>
          <Icon name="calendar-outline" />
          <Text style={ui.heading}>{demoDay}, {visit.time}</Text>
        </View>
        <Text style={ui.body}>{clinic.service} · {clinic.doctor}</Text>
        <ProtocolStatus visit={visit} />
        <Text style={ui.muted}>Учебная запись {visit.id}</Text>
      </View>
      {doctor && (
        <View style={ui.card}>
          <Text accessibilityRole="header" style={ui.heading}>Карточка пациента</Text>
          <Text style={ui.body}>{demoPatient}</Text>
          <Text style={ui.muted}>Другие учебные визиты в этой клинике</Text>
          {history.length ? history.map((item) => (
            <Text key={item.id} style={ui.body}>{demoDay}, {item.time} · {item.id}</Text>
          )) : <Text style={ui.body}>Других визитов пока нет.</Text>}
        </View>
      )}
      <View style={ui.card}>
        <Text accessibilityRole="header" style={ui.heading}>Учебный протокол</Text>
        {editing ? (
          <>
            <Text style={ui.body}>Текст протокола</Text>
            <TextInput accessibilityLabel="Текст учебного протокола" multiline value={draft} onChangeText={(text) => {
              setDraft(text);
              onDraftDirty(text.trim() !== (visit.protocol ?? ''));
            }}
              placeholder="Введите учебную заметку" placeholderTextColor={colors.muted} style={[ui.input, ui.multiline]} />
            <Action label="Сохранить протокол" variant="primary" disabled={!draft.trim()} onPress={() => {
              if (!draft.trim()) return;
              onSave(draft);
              onDraftDirty(false);
              setEditing(false);
            }} />
            <Action label="Отменить правку" variant="subtle" onPress={() => {
              onDraftDirty(false);
              setEditing(false);
            }} />
          </>
        ) : (
          <>
            <Text style={ui.body}>{visit.protocol ?? 'Протокол ещё не заполнен.'}</Text>
            {doctor && <Action label={visit.protocol ? 'Изменить протокол' : 'Заполнить протокол'} variant="primary" onPress={() => {
              setDraft(visit.protocol ?? '');
              setEditing(true);
            }} />}
          </>
        )}
      </View>
    </Page>
  );
}
const demoUi = StyleSheet.create({
  group: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'flex-start', padding: spacing.md, gap: spacing.base },
  rowTitle: { ...ui.body, fontWeight: '700' },
  separator: { borderTopWidth: 1, borderTopColor: colors.border },
  dateBar: { flexDirection: 'row', alignItems: 'center', gap: spacing.base, paddingHorizontal: spacing.xs },
  time: { backgroundColor: colors.tint, borderRadius: radius.sm, paddingVertical: spacing.sm, paddingHorizontal: spacing.sm },
  timeText: { fontSize: 16, lineHeight: 22, fontWeight: '700', color: colors.green, fontVariant: ['tabular-nums'] },
  status: { ...ui.caption, flexShrink: 1, alignSelf: 'flex-start', backgroundColor: colors.tint, borderRadius: radius.sm, paddingVertical: spacing.xs, paddingHorizontal: spacing.sm },
  waiting: { color: colors.waiting, backgroundColor: colors.waitingBackground },
  progress: { flexDirection: 'row', gap: spacing.xs },
  segment: { flex: 1, height: 4, borderRadius: radius.pill, backgroundColor: colors.border },
  segmentComplete: { backgroundColor: colors.green },
});
