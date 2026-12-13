import { fetch } from 'expo/fetch';
import { useCallback, useEffect, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { AnimatedSegment, EmptyStateView, LiquidGlassSurface, StatusBadge } from './src/components/ui';
import { CARBON_THEME, SPACING, TYPOGRAPHY } from './src/theme/tokens';
import { formatMyDocMoney } from './mydoc-price';
import { MyDocExams } from './mydoc-exams';
import {
  clock, journalStatuses, readMyDocContext, readMyDocSchedule, TestVisitError, timeLabel, visitStartsAt,
  type ScheduledVisit, type Schedule, type TestVisitSession, type VisitContext,
} from './test-visit';
import { Action, Icon, Page, ui } from './ui';

type Name = { id: number; name: string };
type Names = { clinic?: string; services: Name[]; doctors: Name[] };
const noNames: Names = { services: [], doctors: [] };
const base = process.env.EXPO_PUBLIC_CATALOG_URL?.replace(/\/+$/, '');

async function readNames(path: string, field: string, signal: AbortSignal): Promise<Name[]> {
  const response = await fetch(base + path, { signal, redirect: 'error' });
  if (!response.ok) return [];
  const value = (await response.json())[field];
  return Array.isArray(value) ? value.filter((item) => typeof item?.name === 'string' &&
    item.name.trim() && Number.isSafeInteger(item.id)) : [];
}

export function useMyDocCabinet(session?: TestVisitSession) {
  const code = session?.code;
  const branchId = session?.receipt.branchId;
  const staffId = session?.receipt.staffId;
  const [cycle, refresh] = useState(0);
  const reload = useCallback(() => refresh((value) => value + 1), []);
  const [cached, setCached] = useState<{ code: string; result: Schedule; readAt: number }>();
  const [names, setNames] = useState<{ code: string; value: Names }>();
  const [status, setStatus] = useState<{ code: string; phase: 'loading' | 'ready' | 'network' | 'error' | 'expired' | 'forbidden' }>();
  const [catalogCycle, reloadCatalog] = useState(0);

  useEffect(() => {
    if (!code) {
      setCached(undefined);
      setNames(undefined);
      setStatus(undefined);
      return;
    }
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') reload();
    });
    return () => subscription.remove();
  }, [code, reload]);

  useEffect(() => {
    if (!code || !session) return;
    const controller = new AbortController();
    const timeout = setTimeout(() => {
      setStatus({ code, phase: 'network' });
      controller.abort();
    }, 25_000);
    setStatus({ code, phase: 'loading' });
    void readMyDocSchedule(session, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      setCached({ code, result, readAt: Date.now() });
      setStatus({ code, phase: 'ready' });
    }).catch((failure) => {
      if (controller.signal.aborted) return;
      const reason = failure instanceof TestVisitError ? failure.reason : undefined;
      if (reason === 'code' || reason === 'forbidden') {
        setCached(undefined);
        setNames(undefined);
      }
      setStatus({ code, phase: reason === 'code' ? 'expired' : reason === 'forbidden' ? 'forbidden' :
        failure instanceof TypeError ? 'network' : 'error' });
    }).finally(() => clearTimeout(timeout));
    return () => { clearTimeout(timeout); controller.abort(); };
  }, [code, cycle]);

  const scopedSchedule = cached?.code === code ? cached?.result : undefined;
  const serviceIds = [...new Set(scopedSchedule?.visits.map(({ serviceId }) => serviceId) ?? [])].sort().join(',');
  useEffect(() => {
    if (!code || !branchId || !base) return;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 22_000);
    const root = '/api/branches/' + branchId;
    const services = serviceIds ? readNames(root + '/services', 'services', controller.signal) : Promise.resolve([]);
    const doctors = serviceIds ? Promise.all(serviceIds.split(',').map((id) =>
      readNames(root + '/online-services/' + id + '/staff', 'staff', controller.signal).catch(() => []))) : Promise.resolve([]);
    void Promise.all([
      readNames('/api/branches', 'branches', controller.signal).catch(() => []),
      services.catch(() => []),
      doctors,
    ]).then(([branches, confirmedServices, scopedDoctors]) => {
      if (controller.signal.aborted) return;
      setNames({ code, value: { clinic: branches.find(({ id }) => id === branchId)?.name,
        services: confirmedServices, doctors: scopedDoctors.flat().filter(({ id }) => id === staffId) } });
    }).finally(() => clearTimeout(timeout));
    return () => { clearTimeout(timeout); controller.abort(); };
  }, [code, branchId, staffId, serviceIds, catalogCycle]);

  return {
    schedule: scopedSchedule,
    readAt: cached?.code === code ? cached?.readAt : undefined,
    names: names?.code === code ? names?.value ?? noNames : noNames,
    phase: status?.code === code ? status?.phase ?? 'loading' : 'loading',
    refreshRevision: cycle,
    refresh: () => { reload(); reloadCatalog((value) => value + 1); },
  } as const;
}

type CabinetData = ReturnType<typeof useMyDocCabinet>;
type Section = 'home' | 'visits' | 'documents' | 'schedule' | 'patients' | 'card' | 'profile' | 'limits';
export type CabinetRecordTab = 'protocols' | 'exams' | 'labs' | 'files';

export function MyDocCabinet({ data, session, section, onOpenVisit, onBooking, onVisits, onRecords, onPayments,
  onCard, onLogout, onLimits, onBack, scheduleDay, onScheduleDay, recordTab, onRecordTab }: {
  data: CabinetData; session: TestVisitSession; section: Section;
  scheduleDay: string; onScheduleDay: (day: string) => void;
  recordTab: CabinetRecordTab; onRecordTab: (tab: CabinetRecordTab) => void;
  onOpenVisit: (visit: ScheduledVisit) => void;
  onBooking: () => void; onVisits: () => void; onRecords: () => void; onPayments: () => void;
  onCard: () => void; onLogout: () => void; onLimits: () => void; onBack: () => void;
}) {
  const doctor = session.receipt.role === 'doctor';
  const clinic = data.names.clinic ?? 'Клиника MyDoc';
  const visits = data.schedule?.visits ?? [];
  const days = [...new Set(visits.map(({ day }) => day))];
  const clinicDay = new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10);
  const day = scheduleDay || clinicDay;
  const dayVisits = visits.filter((visit) => visit.day === day);
  const dayVisit = dayVisits[0];
  const upcoming = visits.filter((visit) => visitStartsAt(visit) >= Date.now());
  const past = visits.filter((visit) => visitStartsAt(visit) < Date.now()).reverse();
  const protocols = [...visits].reverse().filter(({ hasLocalProtocol }) => hasLocalProtocol);
  const ready = data.phase === 'ready';
  const partial = !!data.schedule?.unavailable;
  const accessLost = data.phase === 'expired' || data.phase === 'forbidden';
  const unavailable = data.phase === 'error' || data.phase === 'network' || accessLost;
  const problem = data.phase === 'expired' ? 'Доступ завершён. Войдите повторно.' :
    data.phase === 'forbidden' ? 'Визиты недоступны для текущего кода.' :
    data.phase === 'network' ? 'Нет связи с сервером визитов.' :
    partial && !unavailable ? 'Часть визитов не удалось подтвердить.' :
    doctor ? 'Не удалось загрузить расписание' : 'Не удалось загрузить визиты';
  const { receipt, code } = session;
  const [context, setContext] = useState<{ key: string; result?: VisitContext }>();
  const contextVisit = section === 'schedule' ? dayVisit : section === 'card' ? visits[0] : undefined;
  const contextKey = ready && contextVisit && receipt.scheduleEnabled ? [code, contextVisit.branchId, contextVisit.appointmentId].join('/') : undefined;
  useEffect(() => {
    if (!contextKey || !contextVisit || !doctor) return;
    const controller = new AbortController();
    const timeout = setTimeout(() => { controller.abort(); setContext({ key: contextKey }); }, 20_000);
    void readMyDocContext(code, contextVisit, controller.signal).then((result) => {
      if (!controller.signal.aborted) setContext({ key: contextKey, result });
    }).catch(() => {
      if (!controller.signal.aborted) setContext({ key: contextKey });
    }).finally(() => clearTimeout(timeout));
    return () => { clearTimeout(timeout); controller.abort(); };
  }, [contextKey, doctor, data.refreshRevision]);
  const currentContext = context?.key === contextKey ? context?.result : undefined;

  const row = (visit: ScheduledVisit, document = false) => {
    const service = data.names.services.find(({ id }) => id === visit.serviceId)?.name;
    const staff = data.names.doctors.find(({ id }) => id === visit.staffId)?.name;
    const details = [doctor ? 'Тестовый пациент' : staff, clinic, journalStatuses[visit.journalStatus ?? 0],
      formatMyDocMoney(visit.journalCost)].filter(Boolean).join(' · ');
    return <Pressable key={visit.appointmentId} accessibilityRole="button" onPress={() => onOpenVisit(visit)}
      style={({ pressed }) => [styles.visit, pressed && { opacity: 0.7 }]}>
      <View style={styles.visitIcon}><Icon name={document ? 'document-text-outline' : 'calendar-outline'} size={17} /></View>
      <View style={styles.visitText}>
        <Text style={styles.visitDate}>{timeLabel(visit).replace(' (UTC+5)', '')}</Text>
        <Text style={styles.visitTitle}>{service ?? 'Приём'}</Text>
        <Text style={ui.muted}>{details}</Text>
      </View>
      <Icon name="chevron-forward" size={15} color={CARBON_THEME.textSecondary} />
    </Pressable>;
  };
  const title = { home: 'Главная', visits: 'Мои визиты', documents: 'Медкарта', schedule: 'Расписание',
    patients: 'Пациенты', card: 'Карточка пациента', profile: 'Профиль', limits: 'О тестовом доступе' }[section];

  return <Page title={title} badge="" bottomTabs onBack={section === 'card' || section === 'limits' ? onBack : undefined}>
    {!ready && visits.length > 0 && data.readAt !== undefined && <Text accessibilityLiveRegion="polite" style={ui.muted}>
      { 'Ранее загруженные данные · ' + new Intl.DateTimeFormat('ru-KZ', {
        timeZone: 'Asia/Almaty', dateStyle: 'short', timeStyle: 'short',
      }).format(data.readAt) + ' (UTC+5). Визиты могли измениться.' }
    </Text>}
    {section === 'home' && <>
      <View style={ui.inline}><Icon name="business-outline" size={16} /><Text style={ui.muted}>Клиника визитов · {clinic}</Text></View>
      {upcoming[0] ? <LiquidGlassSurface variant="glass" radius={20}>
        <View style={styles.hero}>
          <Text style={ui.heading}>Ближайший приём</Text>
          {row(upcoming[0])}
          <Action label="Подробнее" onPress={() => onOpenVisit(upcoming[0])} />
        </View>
      </LiquidGlassSurface> : ready && !partial && <EmptyStateView compact icon="calendar-outline"
        title="У вас пока нет предстоящих визитов" />}
      <Action label="Записаться на приём" variant="primary" onPress={onBooking} />
      <View style={ui.row}>
        <Action label="Мои визиты" onPress={onVisits} />
        <Action label="Открыть медкарту" onPress={onRecords} />
        <Action label="Платежи" onPress={onPayments} />
      </View>
    </>}
    {section === 'visits' && <>
      <Text style={ui.muted}>Показаны визиты, разрешённые для этого кода.</Text>
      <Text style={ui.heading}>Предстоящие</Text>
      {upcoming.map((visit) => row(visit))}
      {ready && !partial && !upcoming.length && <EmptyStateView compact icon="calendar-outline" title="Предстоящих визитов нет." />}
      <Text style={ui.heading}>Прошедшие</Text>
      {past.map((visit) => row(visit))}
      {ready && !partial && !past.length && <EmptyStateView compact icon="time-outline" title="Прошедших визитов нет." />}
    </>}
    {section === 'documents' && <>
      <AnimatedSegment options={[{ key: 'protocols', label: 'Протоколы' }, { key: 'exams', label: 'Осмотры' }, { key: 'labs', label: 'Анализы' },
        { key: 'files', label: 'Документы' }]} value={recordTab} onChange={onRecordTab} />
      {recordTab === 'protocols' ? <>
        {protocols.map((visit) => row(visit, true))}
        {ready && !partial && !protocols.length && <EmptyStateView compact icon="document-text-outline" title="Заключения пока не добавлены." />}
        {!!protocols.length && <Text style={ui.muted}>Протоколы хранятся в приложении.</Text>}
      </> : recordTab === 'exams' && !doctor ? <MyDocExams key={code} code={code} branchId={receipt.branchId} /> : recordTab === 'labs' ?
        <EmptyStateView compact icon="flask-outline" title="Результаты пока недоступны." /> :
        <EmptyStateView compact icon="document-text-outline" title="Документы, фото и видео пока недоступны." />}
    </>}
    {section === 'schedule' && <>
      <View style={ui.inline}><Icon name="business-outline" size={16} /><Text style={ui.body}>{clinic}</Text></View>
      <Text style={ui.muted}>Показаны визиты, разрешённые для этого кода.</Text>
      <View style={ui.row}>
        {[...new Set([clinicDay, day, ...days])].sort().map((date) => <Action key={date}
          label={date.split('-').reverse().join('.')} selected={day === date} onPress={() => onScheduleDay(date)} />)}
      </View>
      {contextKey && <Text style={ui.muted}>{
        currentContext?.windows ? currentContext.windows.length ? 'Рабочее время: ' +
          currentContext.windows.map(({ start, end }) => clock(start) + '–' + clock(end)).join(', ') :
          'Рабочие интервалы на эту дату не указаны.' :
          context?.key === contextKey ? 'Рабочее время пока недоступно.' : 'Загружаем рабочее время…'
      }</Text>}
      {dayVisits.map((visit) => row(visit))}
      {ready && !partial && !dayVisits.length && <EmptyStateView compact icon="calendar-outline" title="На эту дату приёмов нет" />}
    </>}
    {section === 'patients' && <>
      <Text style={ui.body}>{clinic}</Text>
      <Action label="Тестовая карта пациента" onPress={onCard} />
    </>}
    {section === 'card' && <>
      <Text style={ui.body}>Тестовая карта пациента · {clinic}</Text>
      {currentContext?.cardConfirmed && <StatusBadge label="Карта подтверждена" variant="success" />}
      <Text style={ui.heading}>Доступные тестовые визиты</Text>
      <Text style={ui.muted}>Показаны визиты, разрешённые для этого кода.</Text>
      {visits.map((visit) => row(visit))}
      <Text style={ui.muted}>Анализы, документы и материалы пока недоступны. Локальный протокол открывается в визите.</Text>
    </>}
    {section === 'profile' && <>
      <Text style={ui.body}>{doctor ? 'Врач' : 'Пациент'} · тестовый доступ</Text>
      <Text style={ui.body}>Клиника визитов: {clinic}</Text>
      <Action label="О тестовом доступе и ограничениях" onPress={onLimits} />
      {!doctor && <Action label="Платежи" onPress={onPayments} />}
      <Text style={ui.muted}>Бонусы, WhatsApp и push пока недоступны.</Text>
      <Action label="Выйти" onPress={onLogout} />
    </>}
    {section === 'limits' && <Text style={ui.body}>
      Код открывает согласованные данные тестовой карты. Визиты читаются из MyDoc, протоколы хранятся в приложении.
    </Text>}
    {section !== 'profile' && section !== 'limits' && <>
      {data.phase === 'loading' && <Text accessibilityLiveRegion="polite" style={ui.muted}>Загружаем данные MyDoc…</Text>}
      {unavailable || partial ? <EmptyStateView compact alert
        icon={accessLost ? 'lock-closed-outline' : data.phase === 'network' ? 'cloud-offline-outline' : 'alert-circle-outline'}
        title={problem} actionLabel={accessLost ? 'Войти повторно' : 'Повторить'}
        onAction={accessLost ? onLogout : data.refresh} /> :
        <Action label="Обновить" variant="subtle" disabled={data.phase === 'loading'} onPress={data.refresh} />}
    </>}
  </Page>;
}

const styles = StyleSheet.create({
  hero: { padding: SPACING.md, gap: SPACING.sm },
  visit: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, minHeight: 48,
    paddingVertical: SPACING.sm, borderBottomColor: CARBON_THEME.divider, borderBottomWidth: 1 },
  visitIcon: { width: 32, height: 32, borderRadius: 10, backgroundColor: CARBON_THEME.accentSilverSoft,
    alignItems: 'center', justifyContent: 'center' },
  visitText: { flex: 1, gap: 3, minWidth: 0 },
  visitDate: { ...TYPOGRAPHY.caption, color: CARBON_THEME.textSecondary },
  visitTitle: { ...TYPOGRAPHY.cardTitle, color: CARBON_THEME.textPrimary },
});
