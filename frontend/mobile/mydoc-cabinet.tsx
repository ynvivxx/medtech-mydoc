import { fetch } from 'expo/fetch';
import { useCallback, useEffect, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { AnimatedSegment, LiquidGlassSurface, StatusBadge } from './src/components/ui';
import { CARBON_THEME, SPACING, TYPOGRAPHY } from './src/theme/tokens';
import { formatMyDocMoney } from './mydoc-price';
import {
  clock, journalStatuses, readMyDocContext, readMyDocSchedule, TestVisitError, timeLabel, visitStartsAt,
  type ScheduledVisit, type Schedule, type TestVisitSession, type VisitContext,
} from './test-visit';
import { Action, Page, ui } from './ui';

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
  const [cached, setCached] = useState<{ code: string; result: Schedule }>();
  const [names, setNames] = useState<{ code: string; value: Names }>();
  const [status, setStatus] = useState<{ code: string; phase: 'loading' | 'ready' | 'error' | 'expired' }>();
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
      setStatus({ code, phase: 'error' });
      controller.abort();
    }, 25_000);
    setStatus({ code, phase: 'loading' });
    void readMyDocSchedule(session, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      setCached({ code, result });
      setStatus({ code, phase: 'ready' });
    }).catch((failure) => {
      if (controller.signal.aborted) return;
      const expired = failure instanceof TestVisitError && failure.reason === 'code';
      if (expired) setCached(undefined);
      setStatus({ code, phase: expired ? 'expired' : 'error' });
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
    names: names?.code === code ? names?.value ?? noNames : noNames,
    phase: status?.code === code ? status?.phase ?? 'loading' : 'loading',
    refreshRevision: cycle,
    refresh: () => { reload(); reloadCatalog((value) => value + 1); },
  } as const;
}

type CabinetData = ReturnType<typeof useMyDocCabinet>;
type Section = 'home' | 'visits' | 'documents' | 'schedule' | 'patients' | 'card' | 'profile' | 'limits';
export type CabinetRecordTab = 'protocols' | 'labs' | 'files';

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
  const unavailable = data.phase === 'error' || data.phase === 'expired';
  const { receipt, code } = session;
  const [context, setContext] = useState<{ key: string; result?: VisitContext }>();
  const contextVisit = section === 'schedule' ? dayVisit : section === 'card' ? visits[0] : undefined;
  const contextKey = contextVisit && receipt.scheduleEnabled ? [code, contextVisit.branchId, contextVisit.appointmentId].join('/') : undefined;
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

  const row = (visit: ScheduledVisit) => {
    const service = data.names.services.find(({ id }) => id === visit.serviceId)?.name;
    const staff = data.names.doctors.find(({ id }) => id === visit.staffId)?.name;
    const details = [doctor ? 'Тестовый пациент' : staff, clinic, journalStatuses[visit.journalStatus ?? 0],
      formatMyDocMoney(visit.journalCost)].filter(Boolean).join(' · ');
    return <Pressable key={visit.appointmentId} accessibilityRole="button" onPress={() => onOpenVisit(visit)}
      style={({ pressed }) => [styles.visit, pressed && { opacity: 0.7 }]}>
      <Text style={styles.visitDate}>{timeLabel(visit).replace(' (UTC+5)', '')}</Text>
      <Text style={styles.visitTitle}>{service ?? 'Приём'}</Text>
      <Text style={ui.muted}>{details}</Text>
    </Pressable>;
  };
  const title = { home: 'Главная', visits: 'Мои визиты', documents: 'Медкарта', schedule: 'Расписание',
    patients: 'Пациенты', card: 'Карточка пациента', profile: 'Профиль', limits: 'О тестовом доступе' }[section];

  return <Page title={title} badge="" bottomTabs onBack={section === 'card' || section === 'limits' ? onBack : undefined}>
    {section === 'home' && <>
      <Text style={ui.muted}>Клиника визитов · {clinic}</Text>
      {upcoming[0] ? <LiquidGlassSurface variant="glass" radius={20}>
        <View style={styles.hero}>
          <Text style={ui.heading}>Ближайший приём</Text>
          {row(upcoming[0])}
          <Action label="Подробнее" onPress={() => onOpenVisit(upcoming[0])} />
        </View>
      </LiquidGlassSurface> : ready && !partial && <Text style={ui.body}>У вас пока нет предстоящих визитов</Text>}
      <Action label="Записаться на приём" variant="primary" onPress={onBooking} />
      <View style={ui.row}>
        <Action label="Мои визиты" onPress={onVisits} />
        <Action label="Открыть медкарту" onPress={onRecords} />
        <Action label="Платежи" onPress={onPayments} />
      </View>
    </>}
    {section === 'visits' && <>
      <Text style={ui.heading}>Предстоящие</Text>
      {upcoming.map(row)}
      {ready && !partial && !upcoming.length && <Text style={ui.muted}>Предстоящих визитов нет.</Text>}
      <Text style={ui.heading}>Прошедшие</Text>
      {past.map(row)}
      {ready && !partial && !past.length && <Text style={ui.muted}>Прошедших визитов нет.</Text>}
    </>}
    {section === 'documents' && <>
      <AnimatedSegment options={[{ key: 'protocols', label: 'Протоколы' }, { key: 'labs', label: 'Анализы' },
        { key: 'files', label: 'Документы' }]} value={recordTab} onChange={onRecordTab} />
      {recordTab === 'protocols' ? <>
        {protocols.map(row)}
        {ready && !partial && !protocols.length && <Text style={ui.body}>Заключения пока не добавлены.</Text>}
        {!!protocols.length && <Text style={ui.muted}>Протоколы хранятся в приложении.</Text>}
      </> : <Text style={ui.body}>{recordTab === 'labs' ? 'Результаты пока недоступны.' :
        'Документы, фото и видео пока недоступны.'}</Text>}
    </>}
    {section === 'schedule' && <>
      <Text style={ui.body}>{clinic}</Text>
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
      {dayVisits.map(row)}
      {ready && !partial && !dayVisits.length && <Text style={ui.body}>На эту дату приёмов нет</Text>}
    </>}
    {section === 'patients' && <>
      <Text style={ui.body}>{clinic}</Text>
      <Action label="Тестовая карта пациента" onPress={onCard} />
    </>}
    {section === 'card' && <>
      <Text style={ui.body}>Тестовая карта пациента · {clinic}</Text>
      {currentContext?.cardConfirmed && <StatusBadge label="Карта подтверждена" variant="success" />}
      <Text style={ui.heading}>История визитов</Text>
      {visits.map(row)}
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
      {partial && <Text accessibilityRole="alert" style={ui.muted}>{visits.length
        ? 'Часть визитов не удалось подтвердить.' : doctor ? 'Не удалось загрузить расписание' : 'Не удалось загрузить визиты'}</Text>}
      {unavailable && <Text accessibilityRole="alert" style={ui.body}>{data.phase === 'expired'
        ? 'Доступ завершён. Войдите повторно.' : doctor ? 'Не удалось загрузить расписание' : 'Не удалось загрузить визиты'}</Text>}
      {data.phase === 'expired' ? <Action label="Войти повторно" onPress={onLogout} /> :
        <Action label={unavailable || partial ? 'Повторить' : 'Обновить'} variant="subtle" disabled={data.phase === 'loading'}
          onPress={data.refresh} />}
    </>}
  </Page>;
}

const styles = StyleSheet.create({
  hero: { padding: SPACING.md, gap: SPACING.sm },
  visit: { gap: 3, paddingVertical: SPACING.sm, borderBottomColor: CARBON_THEME.divider, borderBottomWidth: 1 },
  visitDate: { ...TYPOGRAPHY.caption, color: CARBON_THEME.textSecondary },
  visitTitle: { ...TYPOGRAPHY.cardTitle, color: CARBON_THEME.textPrimary },
});
