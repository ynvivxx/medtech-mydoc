import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { clinics, demoDay, demoPatient } from './demo';
import type { Clinic, Visit } from './demo';
import { colors, radius, spacing } from './theme';
import { Action, LinkCard, Page, ui } from './ui';

export type Role = 'patient' | 'doctor';

export function DemoRoles({ onRole, onBack }: { onRole: (role: Role) => void; onBack: () => void }) {
  return (
    <Page title="Учебные кабинеты" subtitle="Выберите роль для учебного сценария." onBack={onBack}>
      <LinkCard title="Я пациент" description="Записаться к врачу и посмотреть свои визиты" onPress={() => onRole('patient')} />
      <LinkCard title="Я врач" description="Открыть расписание и заполнить протокол приёма" onPress={() => onRole('doctor')} />
      <Text style={ui.muted}>Данные вымышлены. Учебные записи и протоколы хранятся до перезапуска и не передаются в MyDoc.</Text>
    </Page>
  );
}

export function DoctorHome({ clinic, count, onBack, onClinic, onList }: {
  clinic: Clinic;
  count: number;
  onBack: () => void;
  onClinic: () => void;
  onList: () => void;
}) {
  return (
    <Page title="Кабинет врача" subtitle={clinic.name + ' · ' + clinic.branch} onBack={onBack}>
      <Action label="Открыть расписание" variant="primary" onPress={onList} />
      <View style={ui.card}>
        <Text style={ui.heading}>{demoDay}</Text>
        <Text style={ui.muted}>{count ? 'В расписании есть записи' : 'В расписании пока нет записей'}</Text>
      </View>
      <Action label="Сменить клинику" variant="subtle" onPress={onClinic} />
    </Page>
  );
}

export function ClinicPicker({ onSelect, onBack }: {
  onSelect: (clinic: Clinic) => void;
  onBack: () => void;
}) {
  return (
    <Page title="Выберите клинику" onBack={onBack}>
      {clinics.map((clinic) => (
        <LinkCard key={clinic.id} title={clinic.name} description={clinic.branch} onPress={() => onSelect(clinic)} />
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
      {step === 'service' && <Action label={clinic.service} variant="primary" onPress={onNext} />}
      {step === 'doctor' && (
        <>
          <Text style={ui.body}>{clinic.service}</Text>
          <Action label={clinic.doctor} variant="primary" onPress={onNext} />
        </>
      )}
      {step === 'date' && (
        <>
          <Text style={ui.body}>{clinic.service} · {clinic.doctor}</Text>
          <Action label={demoDay} variant="primary" onPress={onNext} />
        </>
      )}
      {step === 'time' && (
        <>
          <Text style={ui.body}>{demoDay} · {clinic.doctor}</Text>
          {slots.length === 0 && <Text style={ui.muted}>На этот день свободных учебных окон нет.</Text>}
          <View style={ui.row}>
            {slots.map((slot) => <Action key={slot} label={slot} onPress={() => onTime(slot)} />)}
          </View>
        </>
      )}
      {step === 'review' && (
        <>
          <View style={ui.card}>
            <Text accessibilityRole="header" style={ui.heading}>{demoDay}, {time}</Text>
            <Text style={ui.body}>{clinic.service}</Text>
            <Text style={ui.muted}>{clinic.doctor}</Text>
          </View>
          {canBook ? <Action label="Подтвердить учебную запись" variant="primary" onPress={() => onBook(time)} /> :
            <Text style={ui.muted}>Время уже занято. Вернитесь и выберите другое.</Text>}
          <Text style={ui.muted}>Запись сохранится в этом запуске приложения.</Text>
        </>
      )}
    </Page>
  );
}

export function VisitList({ role, clinic, visits, onOpen, onBook, onClinic, onBack }: {
  role: Role;
  clinic: Clinic;
  visits: readonly Visit[];
  onOpen: (id: string) => void;
  onBook: () => void;
  onClinic: () => void;
  onBack: () => void;
}) {
  const patient = role === 'patient';
  const scheduled = [...visits].sort((a, b) => a.time.localeCompare(b.time));
  return (
    <Page title={patient ? 'Мои визиты' : 'Расписание'} subtitle={clinic.name + ' · ' + clinic.branch} onBack={onBack}>
      {!patient && <Text accessibilityRole="header" style={ui.heading}>{demoDay} · {clinic.doctor}</Text>}
      {visits.length === 0 ? (
        <View style={ui.card}>
          <Text style={ui.heading}>Пока нет записей</Text>
          <Text style={ui.muted}>{patient ? 'После записи визит появится здесь.' : 'Здесь появятся учебные записи пациентов в этой клинике.'}</Text>
          {patient && <Action label="Записаться на учебный приём" variant="primary" onPress={onBook} />}
        </View>
      ) : (
        <View style={demoUi.group}>
          {scheduled.map((visit, index) => (
            <Pressable key={visit.id} accessibilityRole="button"
              accessibilityLabel={patient ? demoDay + ', ' + visit.time : visit.time + ' · ' + demoPatient}
              onPress={() => onOpen(visit.id)}
              style={({ pressed }) => [demoUi.row, index > 0 && demoUi.separator, pressed && ui.rowPressed]}>
              <Text style={ui.heading}>{visit.time}</Text>
              <Text style={ui.body}>{patient ? clinic.service : demoPatient}</Text>
              <Text style={ui.muted}>{visit.protocol ? 'Протокол заполнен' : 'Протокол ожидается'}</Text>
            </Pressable>
          ))}
        </View>
      )}
      <Action label="Сменить клинику" variant="subtle" onPress={onClinic} />
    </Page>
  );
}

export function VisitDetails({ role, clinic, visit, history, onSave, onBack }: {
  role: Role;
  clinic: Clinic;
  visit: Visit;
  history: readonly Visit[];
  onSave: (draft: string) => void;
  onBack: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const doctor = role === 'doctor';
  return (
    <Page title="Детали визита" subtitle={clinic.name + ' · ' + clinic.branch} onBack={onBack}>
      <View style={ui.card}>
        <Text style={ui.heading}>{demoDay}, {visit.time}</Text>
        <Text style={ui.body}>{clinic.service} · {clinic.doctor}</Text>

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
            <TextInput accessibilityLabel="Текст учебного протокола" multiline value={draft} onChangeText={setDraft}
              placeholder="Введите учебную заметку" placeholderTextColor={colors.muted} style={ui.input} />
            <Action label="Сохранить протокол" variant="primary" disabled={!draft.trim()} onPress={() => {
              if (!draft.trim()) return;
              onSave(draft);
              setEditing(false);
            }} />
            <Action label="Отменить правку" variant="subtle" onPress={() => setEditing(false)} />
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
  group: { backgroundColor: colors.surface, borderRadius: radius.md, overflow: 'hidden' },
  row: { padding: spacing.md, gap: spacing.xs },
  separator: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
});
