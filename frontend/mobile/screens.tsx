import { useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { clinics, demoDay, demoPatient } from './demo';
import type { Clinic, Visit } from './demo';
import { Action, LinkCard, Page, colors, ui } from './ui';

export type Role = 'patient' | 'doctor';

export function Welcome({ onRole }: { onRole: (role: Role) => void }) {
  return (
    <Page title="Кабинет MyDoc" subtitle="Выберите, как хотите открыть приложение.">
      <LinkCard title="Я пациент" description="Записаться к врачу и посмотреть свои визиты" onPress={() => onRole('patient')} />
      <LinkCard title="Я врач" description="Открыть расписание и заполнить протокол приёма" onPress={() => onRole('doctor')} />
      <Text style={ui.muted}>Здесь используются вымышленные данные. Записи сохраняются до перезапуска приложения.</Text>
    </Page>
  );
}

export function Dashboard({ role, clinic, count, onBack, onClinic, onBook, onList }: {
  role: Role;
  clinic: Clinic;
  count: number;
  onBack: () => void;
  onClinic: () => void;
  onBook: () => void;
  onList: () => void;
}) {
  const patient = role === 'patient';
  return (
    <Page title={patient ? 'Кабинет пациента' : 'Кабинет врача'} subtitle={clinic.name + ' · ' + clinic.branch} onBack={onBack}>
      {patient ? (
        <Action label="Записаться к врачу" variant="primary" onPress={onBook} />
      ) : (
        <Action label="Открыть расписание" variant="primary" onPress={onList} />
      )}
      {patient && <LinkCard title="Мои визиты" description={count ? 'Посмотреть записи и протоколы' : 'Здесь появятся ваши записи'} onPress={onList} />}
      {!patient && (
        <View style={ui.card}>
          <Text style={ui.heading}>{demoDay}</Text>
          <Text style={ui.muted}>{count ? 'В расписании есть записи' : 'В расписании пока нет записей'}</Text>
        </View>
      )}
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

export function Booking({ clinic, slots, onBook, onClinic, onBack }: {
  clinic: Clinic;
  slots: readonly string[];
  onBook: (time: string) => void;
  onClinic: () => void;
  onBack: () => void;
}) {
  const [selected, setSelected] = useState<string>();
  const canBook = selected !== undefined && slots.includes(selected);
  return (
    <Page title="Запись к врачу" subtitle={clinic.name + ' · ' + clinic.branch} onBack={onBack}>
      <View style={ui.card}>
        <Text style={ui.heading}>{clinic.service}</Text>
        <Text style={ui.muted}>{clinic.doctor} · {demoDay}</Text>
      </View>
      <Text style={ui.heading}>{slots.length ? 'Выберите время' : 'Свободных окон нет'}</Text>
      {slots.length > 0 && (
        <>
          <View style={ui.row}>
            {slots.map((time) => <Action key={time} label={time} selected={selected === time} onPress={() => setSelected(time)} />)}
          </View>
          <Action label="Подтвердить учебную запись" variant="primary" disabled={!canBook} onPress={() => {
            if (canBook) onBook(selected);
          }} />
        </>
      )}
      <Action label="Сменить клинику" variant="subtle" onPress={onClinic} />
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
  return (
    <Page title={patient ? 'Мои визиты' : 'Расписание'} subtitle={clinic.name + ' · ' + clinic.branch} onBack={onBack}>
      {visits.length === 0 ? (
        <View style={ui.card}>
          <Text style={ui.heading}>Пока нет записей</Text>
          <Text style={ui.muted}>{patient ? 'После записи визит появится здесь.' : 'Здесь появятся учебные записи пациентов в этой клинике.'}</Text>
          {patient && <Action label="Записаться к врачу" variant="primary" onPress={onBook} />}
        </View>
      ) : visits.map((visit) => (
        <LinkCard key={visit.id} title={demoDay + ', ' + visit.time}
          description={(patient ? clinic.service : demoPatient) + (visit.protocol ? ' · Протокол заполнен' : '')}
          onPress={() => onOpen(visit.id)} />
      ))}
      <Action label="Сменить клинику" variant="subtle" onPress={onClinic} />
    </Page>
  );
}

export function VisitDetails({ role, clinic, visit, onSave, onBack }: {
  role: Role;
  clinic: Clinic;
  visit: Visit;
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
        {doctor && <Text style={ui.body}>{demoPatient}</Text>}
        <Text style={ui.muted}>Учебная запись {visit.id}</Text>
      </View>
      <View style={ui.card}>
        <Text style={ui.heading}>Учебный протокол</Text>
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
