import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { clinics, compareDemoVisits, demoPatient, demoProtocolFields, emptyDemoProtocol, formatDemoDay,
  isUpcomingDemoVisit, parseDemoProtocol, protocolFieldLimit, visitProtocol } from './demo';
import type { Clinic, DemoProtocol, Visit } from './demo';
import { colors, radius, spacing } from './theme';
import { Action, Icon, LinkCard, Page, Symbol, ui } from './ui';
import { exportDemoProtocol } from './protocol-export';
import { openDemoCalendar } from './demo-calendar';

export type Role = 'patient' | 'doctor';

export function DemoRoles({ onRole, onShared, onBack }: {
  onRole: (role: Role) => void; onShared: () => void; onBack: () => void;
}) {
  return (
    <Page title="Учебные кабинеты" onBack={onBack}>
      <LinkCard title="Я пациент" description="Запись на приём и просмотр визитов" icon="person-outline" onPress={() => onRole('patient')} />
      <LinkCard title="Я врач" description="Расписание приёмов и заполнение протоколов" icon="medkit-outline" onPress={() => onRole('doctor')} />
      <LinkCard title="Совместная проверка" description="Два устройства с отдельными кодами доступа"
        icon="sync-outline" onPress={onShared} />
      <Text style={ui.muted}>При выборе роли без кода данные хранятся на этом устройстве.</Text>
    </Page>
  );
}

export type DemoSyncState = { saving: boolean; refreshError: boolean; onRefresh: () => void };

export function DemoSync({ saving, refreshError, onRefresh }: DemoSyncState) {
  return <>
    <Action label={saving ? 'Обновляем…' : 'Обновить записи'} icon="refresh-outline"
      variant="subtle" disabled={saving} onPress={onRefresh} />
    {refreshError && <Text accessibilityRole="alert" style={ui.body}>Не удалось обновить. Показаны последние загруженные данные.</Text>}
  </>;
}

export function DoctorHome({ clinic, visits, sync, onBack, onClinic, onOpen }: {
  clinic: Clinic;
  visits: readonly Visit[];
  sync?: DemoSyncState;
  onBack: () => void;
  onClinic: () => void;
  onOpen: (id: string) => void;
}) {
  return (
    <Page title="Расписание врача" onBack={onBack}>
      <LinkCard title={clinic.name} description={clinic.branch} icon="business-outline" onPress={onClinic} />
      {sync && <DemoSync {...sync} />}
      <View style={demoUi.dateBar}>
        <Icon name="calendar-outline" />
        <View style={ui.linkText}>
          <Text accessibilityRole="header" style={ui.heading}>Приёмы клиники</Text>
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

export function ClinicPicker({ onSelect, onBack, booking = false, availableClinics = clinics }: {
  onSelect: (clinic: Clinic) => void;
  onBack: () => void;
  booking?: boolean;
  availableClinics?: readonly Clinic[];
}) {
  return (
    <Page title="Выберите клинику" onBack={onBack}>
      {booking && <BookingProgress step={1} />}
      {availableClinics.map((clinic) => (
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

export function Booking({ clinic, slots, step, day, days, time, saving, saveError, onNext, onDay, onTime, onBook, onBack }: {
  clinic: Clinic;
  slots: readonly string[];
  step: DemoBookingStep;
  time?: string;
  day?: string;
  days: readonly string[];
  saving: boolean;
  saveError: boolean;
  onNext: () => void;
  onDay: (day: string) => void;
  onTime: (time: string) => void;
  onBook: (time: string) => void;
  onBack: () => void;
}) {
  const availableDay = !!day && days.includes(day);
  const canBook = availableDay && time !== undefined && slots.includes(time);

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
          {days.map((date) => <Action key={date} label={formatDemoDay(date)} icon="calendar-outline"
            onPress={() => onDay(date)} />)}
        </>
      )}
      {step === 'time' && (
        <>
          <Text style={ui.body}>{day && formatDemoDay(day)} · {clinic.doctor} · UTC+5</Text>
          {slots.length === 0 && <Text style={ui.muted}>{availableDay
            ? 'На этот день свободных учебных окон нет.'
            : 'День вышел из учебного расписания. Вернитесь и выберите другую дату.'}</Text>}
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
              <Text accessibilityRole="header" style={ui.heading}>{day && formatDemoDay(day)}, {time}</Text>
            </View>
            <Text style={ui.body}>{clinic.service}</Text>
            <Text style={ui.muted}>{clinic.doctor}</Text>
          </View>
          {canBook ? <Action label={saving ? 'Сохраняем запись…' : 'Подтвердить учебную запись'}
            icon="checkmark" variant="primary" disabled={saving} onPress={() => onBook(time)} /> :
            <Text style={ui.muted}>{availableDay
              ? 'Время уже занято. Вернитесь и выберите другое.'
              : 'День вышел из учебного расписания. Вернитесь и выберите другую дату.'}</Text>}
          {saveError && <Text accessibilityRole="alert" style={ui.body}>Не удалось сохранить запись. Попробуйте ещё раз.</Text>}
          <Text style={ui.muted}>Учебная запись доступна в расписании врача.</Text>
        </>
      )}
    </Page>
  );
}

export function VisitList({ clinic, visits, sync, onOpen, onBook, onClinic, onBack }: {
  clinic: Clinic;
  visits: readonly Visit[];
  sync?: DemoSyncState;
  onOpen: (id: string) => void;
  onBook: () => void;
  onClinic: () => void;
  onBack: () => void;
}) {
  const now = Date.now();
  const upcoming = visits.filter((visit) => isUpcomingDemoVisit(visit, now));
  const completed = visits.filter((visit) => !isUpcomingDemoVisit(visit, now));
  return (
    <Page title="Мои визиты" onBack={onBack}>
      <LinkCard title={clinic.name} description={clinic.branch} icon="business-outline" onPress={onClinic} />
      {sync && <DemoSync {...sync} />}
      {visits.length === 0 ? (
        <View style={ui.card}>
          <Symbol name="calendar-outline" />
          <Text style={ui.heading}>Пока нет записей</Text>
          <Text style={ui.muted}>После записи визит появится здесь.</Text>
          <Action label="Записаться на учебный приём" icon="add" variant="primary" onPress={onBook} />
        </View>
      ) : (
        <>
          <Text accessibilityRole="header" style={ui.heading}>Предстоящие</Text>
          {upcoming.length ? <AppointmentRows visits={upcoming} clinic={clinic} onOpen={onOpen} />
            : <Text style={ui.muted}>Предстоящих визитов пока нет.</Text>}
          <Text accessibilityRole="header" style={ui.heading}>История приёмов</Text>
          {completed.length ? <AppointmentRows visits={completed} clinic={clinic} onOpen={onOpen} />
            : <Text style={ui.muted}>Завершённые учебные визиты появятся после публикации протокола.</Text>}
        </>
      )}
    </Page>
  );
}

function protocolStatus(visit: Visit) {
  return visitProtocol(visit) ? 'Протокол заполнен' : 'Протокол ожидается';
}

function ProtocolStatus({ visit }: { visit: Visit }) {
  return (
    <Text style={[demoUi.status, !visitProtocol(visit) && demoUi.waiting]}>{protocolStatus(visit)}</Text>
  );
}

function AppointmentRows({ clinic, visits, doctor = false, onOpen }: {
  clinic: Clinic;
  visits: readonly Visit[];
  doctor?: boolean;
  onOpen: (id: string) => void;
}) {
  const scheduled = [...visits].sort(compareDemoVisits);
  return (
    <View style={demoUi.group}>
      {scheduled.map((visit, index) => (
        <Pressable key={visit.id} accessibilityRole="button"
          accessibilityLabel={[visit.time, doctor ? demoPatient : formatDemoDay(visit.day), clinic.service, protocolStatus(visit)].join(', ')}
          onPress={() => onOpen(visit.id)}
          style={({ pressed }) => [demoUi.row, index > 0 && demoUi.separator, pressed && ui.rowPressed]}>
          <View style={demoUi.time}><Text style={demoUi.timeText}>{visit.time}</Text></View>
          <View style={ui.linkText}>
            <Text style={demoUi.rowTitle}>{doctor ? demoPatient : clinic.service}</Text>
            <Text style={ui.caption}>{formatDemoDay(visit.day)}</Text>
            <Text style={ui.muted}>{doctor ? clinic.service : clinic.doctor}</Text>
            <ProtocolStatus visit={visit} />
          </View>
          <Icon name="chevron-forward" size={16} color={colors.muted} />
        </Pressable>
      ))}
    </View>
  );
}

export function DemoDocuments({ clinic, visits, role, sync, onOpen, onBack }: {
  clinic: Clinic;
  visits: readonly Visit[];
  role: Role;
  sync?: DemoSyncState;
  onOpen: (id: string) => void;
  onBack: () => void;
}) {
  const documents = visits.flatMap((visit) => {
    const protocol = visitProtocol(visit);
    return protocol ? [{ visit, conclusion: protocol.conclusion }] : [];
  }).sort((left, right) => compareDemoVisits(right.visit, left.visit));
  return (
    <Page title={role === 'doctor' ? 'Протоколы' : 'Документы'} subtitle={clinic.name + ' · ' + clinic.branch} onBack={onBack}>
      {sync && <DemoSync {...sync} />}
      {documents.length > 0 && <Text accessibilityRole="header" style={ui.heading}>Заключения по визитам</Text>}
      {documents.length ? documents.map(({ visit, conclusion }) => (
        <LinkCard key={visit.id} title={'Учебный протокол · ' + visit.time}
          description={formatDemoDay(visit.day) + ' · ' + clinic.service + '\n' + (conclusion.length > 100 ? conclusion.slice(0, 97) + '…' : conclusion)}
          icon="document-text-outline" onPress={() => onOpen(visit.id)} />
      )) : <Text style={ui.body}>В этой клинике пока нет сохранённых учебных протоколов.</Text>}
      <Text accessibilityRole="header" style={ui.heading}>Анализы и материалы исследований</Text>
      <Text style={ui.muted}>Результаты анализов, файлы, фото и видео из MyDoc пока недоступны.</Text>
    </Page>
  );
}

export function DemoClinicOptions({ clinic, onBack }: { clinic: Clinic; onBack: () => void }) {
  return (
    <Page title="Платежи и уведомления" subtitle={clinic.name + ' · ' + clinic.branch} onBack={onBack}>
      <Text accessibilityRole="header" style={ui.heading}>Платежи и бонусы</Text>
      <Text style={ui.muted}>Оплата через Kaspi и WebKassa и бонусы недоступны в учебном кабинете.</Text>
      <Text accessibilityRole="header" style={ui.heading}>Уведомления</Text>
      <Text style={ui.muted}>Учебные визиты не отправляют сообщения в WhatsApp и push-уведомления.</Text>
    </Page>
  );
}

export function VisitDetails({ role, clinic, visit, history, saving, onSave, onReload, onHistory, onBack, onDraftDirty }: {
  role: Role;
  clinic: Clinic;
  visit: Visit;
  history: readonly Visit[];
  saving: boolean;
  onSave: (draft: DemoProtocol, revision?: number) => Promise<boolean | 'conflict'>;
  onReload?: () => Promise<boolean>;
  onHistory: (id: string) => void;
  onBack: () => void;
  onDraftDirty: (dirty: boolean) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(emptyDemoProtocol);
  const [baseRevision, setBaseRevision] = useState<number>();
  const [saveError, setSaveError] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [comparison, setComparison] = useState<'ready' | 'failed'>();
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState(false);
  const [openingCalendar, setOpeningCalendar] = useState(false);
  const [calendarError, setCalendarError] = useState(false);
  const doctor = role === 'doctor';
  const saved = visitProtocol(visit);
  const validDraft = parseDemoProtocol(draft);
  const previousVisits = history.filter((item) => !isUpcomingDemoVisit(item));
  const upcoming = isUpcomingDemoVisit(visit);
  return (
    <Page title="Детали визита" subtitle={clinic.name + ' · ' + clinic.branch} onBack={onBack}>
      <View style={ui.card}>
        <View style={ui.inline}>
          <Icon name="calendar-outline" />
          <Text style={ui.heading}>{formatDemoDay(visit.day)}, {visit.time}</Text>
        </View>
        <Text style={ui.body}>{clinic.service} · {clinic.doctor}</Text>
        <ProtocolStatus visit={visit} />
        <Text style={ui.muted}>Учебная запись {visit.id}</Text>
        {!doctor && !upcoming && !saved && <Text style={ui.muted}>Дата учебного визита уже прошла.</Text>}
        {!doctor && upcoming && <>
          <Action label="Добавить в календарь" icon="calendar-outline" disabled={openingCalendar}
            onPress={async () => {
              setOpeningCalendar(true);
              setCalendarError(false);
              try {
                await openDemoCalendar(clinic, visit);
              } catch {
                setCalendarError(true);
              } finally {
                setOpeningCalendar(false);
              }
            }} />
          <Text style={ui.muted}>Учебная дата · время клиники UTC+5</Text>
          {calendarError && <Text accessibilityRole="alert" style={ui.body}>Не удалось открыть календарь или файл события.</Text>}
        </>}
      </View>
      {doctor && !editing && (
        <View style={ui.card}>
          <Text accessibilityRole="header" style={ui.heading}>Карточка пациента</Text>
          <Text style={ui.body}>{demoPatient}</Text>
          <Text accessibilityRole="header" style={ui.heading}>История обращений</Text>
          {previousVisits.length ? <AppointmentRows clinic={clinic} visits={previousVisits} onOpen={onHistory} />
            : <Text style={ui.body}>В этой клинике пока нет других завершённых визитов.</Text>}
        </View>
      )}
      <View style={ui.card}>
        <Text accessibilityRole="header" style={ui.heading}>Учебный протокол</Text>
        {editing ? (
          <>
            <Text style={ui.muted}>{saved
              ? 'Учебная форма. Изменения появятся у пациента после сохранения.'
              : 'Учебная форма. Сохранение завершит визит и откроет протокол пациенту.'}</Text>
            {demoProtocolFields.map(({ key, label }) => (
              <View key={key} style={ui.intro}>
                <Text style={ui.body}>{label}{key === 'conclusion' ? ' *' : ''}</Text>
                <TextInput accessibilityLabel={label} multiline editable={!saving} value={draft[key]}
                  maxLength={protocolFieldLimit} style={[ui.input, ui.multiline]}
                  onChangeText={(text) => {
                    const next = { ...draft, [key]: text };
                    setDraft(next);
                    onDraftDirty(demoProtocolFields.some(({ key: field }) => next[field].trim() !== (saved?.[field]?.trim() ?? '')));
                  }} />
              </View>
            ))}
            {saveError && <Text accessibilityRole="alert" style={ui.body}>
              Не удалось сохранить протокол. Текст можно отправить повторно.
            </Text>}
            {conflict && <>
              <Text accessibilityRole="alert" style={ui.body}>Протокол изменился в другом кабинете. Ваш черновик сохранён в форме.</Text>
              {comparison === 'failed' && <Text style={ui.muted}>Не удалось загрузить сохранённую версию.</Text>}
              {comparison === 'ready' ? <>
                <Text style={ui.heading}>Сохранённая версия</Text>
                {saved && <ProtocolFields protocol={saved} />}
                <Action label="Продолжить со своим черновиком" disabled={saving} onPress={() => {
                  setBaseRevision(visit.revision);
                  setComparison(undefined);
                  setConflict(false);
                }} />
              </> : onReload && <Action label="Сверить сохранённую версию" disabled={saving}
                onPress={async () => setComparison(await onReload() ? 'ready' : 'failed')} />}
            </>}
            <Action label={saving ? 'Сохраняем протокол…' : 'Сохранить протокол'} variant="primary"
              disabled={saving || conflict || !validDraft} onPress={async () => {
              if (!validDraft || conflict) return;
              setSaveError(false);
              const outcome = await onSave(validDraft, baseRevision);
              if (outcome !== true) {
                if (outcome === 'conflict') {
                  setConflict(true);
                  setComparison(undefined);
                } else setSaveError(true);
                return;
              }
              onDraftDirty(false);
              setEditing(false);
            }} />
            <Action label="Отменить правку" variant="subtle" disabled={saving} onPress={() => {
              onDraftDirty(false);
              setEditing(false);
            }} />
          </>
        ) : (
          <>
            {saved ? <ProtocolFields protocol={saved} /> : <Text style={ui.body}>Протокол ещё не заполнен.</Text>}
            {!doctor && !!saved && <>
              {exportError && <Text accessibilityRole="alert" style={ui.body}>
                Не удалось открыть учебный файл. Попробуйте ещё раз.
              </Text>}
              <Action label="Сохранить учебный протокол" icon="download-outline" disabled={exporting}
                onPress={async () => {
                  setExporting(true);
                  setExportError(false);
                  try {
                    await exportDemoProtocol(clinic, visit);
                  } catch {
                    setExportError(true);
                  } finally {
                    setExporting(false);
                  }
                }} />
            </>}
            {doctor && <Action label={saved ? 'Изменить протокол' : 'Заполнить протокол'} variant="primary" onPress={() => {
              setDraft(saved ?? emptyDemoProtocol());
              setBaseRevision(visit.revision);
              setSaveError(false);
              setConflict(false);
              setComparison(undefined);
              setEditing(true);
            }} />}
          </>
        )}
      </View>
    </Page>
  );
}

function ProtocolFields({ protocol }: { protocol: DemoProtocol }) {
  return <>{demoProtocolFields.filter(({ key }) => protocol[key]).map(({ key, label }) => (
    <View key={key} style={ui.intro}>
      <Text accessibilityRole="header" style={ui.caption}>{label}</Text>
      <Text selectable style={ui.body}>{protocol[key]}</Text>
    </View>
  ))}</>;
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
