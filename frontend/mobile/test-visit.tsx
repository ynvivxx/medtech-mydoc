import { fetch } from 'expo/fetch';
import { Fragment, useEffect, useRef, useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { demoProtocolFields, emptyDemoProtocol, parseDemoProtocol, protocolFieldLimit, type DemoProtocol } from './demo';
import { exportTestVisitProtocol } from './protocol-export';
import { Action, LinkCard, Page, ui } from './ui';
import { formatMyDocMoney } from './mydoc-price';

const server = process.env.EXPO_PUBLIC_CATALOG_URL?.replace(/\/+$/, '');
const secureServer = server && (/^https:\/\//i.test(server) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(server));
export const testVisitEnabled = process.env.EXPO_PUBLIC_MYDOC_TEST_VISIT === '1' && !!secureServer;

type VisitSelection = { branchId: number; serviceId: number; staffId: number; day: string; time: string };
type ScheduledVisit = VisitSelection & { appointmentId: number; duration?: number; journalStatus?: number;
  journalCost?: number; hasLocalProtocol?: boolean };
type VisitScope = Pick<ScheduledVisit, 'branchId' | 'appointmentId'>;
type Worktime = { start: number; end: number };
type Schedule = { visits: ScheduledVisit[]; unavailable: number };
type VisitContext = { cardConfirmed: boolean; windows: Worktime[] | null };
export type TestBooking = VisitSelection & { canSubmit: boolean; status: string; appointmentId?: number };
export type TestReceipt = ScheduledVisit & {
  role: 'patient' | 'doctor'; protocol: { fields: DemoProtocol | null; revision: number };
  booking?: TestBooking;
  scheduleEnabled?: boolean;
};
export type TestVisitSession = { code: string; receipt: TestReceipt };
const journalStatuses: Record<number, string> = {
  1: 'Ожидание', 2: 'Пациент пришёл', 3: 'Пациент не пришёл', 4: 'Подтверждён', 5: 'Есть предоплата',
};
const timeLabel = ({ day, time }: VisitSelection) => `${day.split('-').reverse().join('.')}, ${time} (UTC+5)`;
const visitStartsAt = ({ day, time }: VisitSelection) => Date.parse(`${day}T${time}:00+05:00`);
const clock = (seconds: number) => [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60]
  .map((value) => String(value).padStart(2, '0')).join(':');
const scopeQuery = ({ branchId, appointmentId }: VisitScope) => `?branchId=${branchId}&appointmentId=${appointmentId}`;
function validSelection(value: VisitSelection) {
  return [value.branchId, value.serviceId, value.staffId].every((id) => Number.isSafeInteger(id) && id > 0) &&
    typeof value.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.day) &&
    typeof value.time === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value.time);
}

async function readVisit(code: string, scope?: VisitScope, draft?: { fields: DemoProtocol; revision: number }) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20_000);
  try {
    const query = scope ? scopeQuery(scope) : '';
    const response = await fetch(server + '/api/booking/test-visit' + (draft ? '/protocol' : '') + query, {
      method: draft ? 'POST' : 'GET',
      headers: { Authorization: 'Bearer ' + code, ...(draft ? { 'Content-Type': 'application/json' } : {}) },
      body: draft ? JSON.stringify(draft) : undefined,
      signal: controller.signal, redirect: 'error',
    });
    if (response.status === 401 || response.status === 403) throw new Error('Код проверки не подошёл для этого визита.');
    if (response.status === 409) {
      const failure = await response.json();
      if (failure.status === 'protocol_conflict') throw new Error('Протокол изменился. Обновите визит и сравните сохранённый текст с черновиком.');
      throw new Error('MyDoc не подтвердил данные контрольного визита.');
    }
    if (!response.ok) throw new Error('Сервер MyDoc недоступен. Повторите проверку.');
    const result = await response.json() as TestReceipt & { status?: string };
    if (result.status !== 'confirmed' || !Number.isSafeInteger(result.appointmentId) || result.appointmentId <= 0 ||
      !validSelection(result) ||
      (scope && (result.branchId !== scope.branchId || result.appointmentId !== scope.appointmentId)) ||
      (result.role !== 'patient' && result.role !== 'doctor') || !Number.isSafeInteger(result.protocol?.revision) ||
      result.protocol.revision < 0 || (result.protocol.fields !== null && !parseDemoProtocol(result.protocol.fields))) {
      throw new Error('Сервер вернул неполные данные визита. Повторите проверку.');
    }
    if (result.booking) {
      const booking = result.booking;
      if (result.role !== 'patient' || booking.branchId !== result.branchId || !validSelection(booking) ||
          typeof booking.canSubmit !== 'boolean' || typeof booking.status !== 'string' ||
          (booking.status === 'confirmed' && (!Number.isSafeInteger(booking.appointmentId) || !booking.appointmentId || booking.appointmentId < 0))) {
        throw new Error('Сервер вернул неполные данные контрольной записи. Повторите проверку.');
      }
    }
    return result;
  } finally {
    clearTimeout(timeout);
  }
}

async function readExtra<T>(code: string, path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(server + '/api/booking/test-visit/' + path, {
    headers: { Authorization: 'Bearer ' + code }, redirect: 'error', signal,
  });
  if (!response.ok) throw new Error();
  return await response.json() as T;
}

export function TestVisit({ onBack, onOpen, onCatalog, onDetails, session, detail = false, appointmentId, section = 'visits', bottomTabs,
  refreshOnMount = true }: {
  onBack?: () => void; onOpen: (session: TestVisitSession) => void; onCatalog: () => void;
  onDetails: (appointmentId: number) => void; session?: TestVisitSession; detail?: boolean; appointmentId?: number;
  section?: 'visits' | 'documents' | 'patients'; bottomTabs?: boolean; refreshOnMount?: boolean;
}) {
  const [code, setCode] = useState('');
  const [draft, setDraft] = useState<DemoProtocol>();
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [stale, setStale] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const [schedule, setSchedule] = useState<Schedule>();
  const [clinicalContext, setClinicalContext] = useState<VisitContext>();
  const [extraStatus, setExtraStatus] = useState<'loading' | 'error' | 'ready'>('loading');
  const [reloadExtra, setReloadExtra] = useState(0);
  const [exportError, setExportError] = useState(false);
  const locked = useRef(false);
  const mounted = useRef(false);
  const current = session?.receipt;
  const receipt = !detail || appointmentId === undefined || current?.appointmentId === appointmentId ? current : undefined;
  const branchId = current?.branchId;
  const accessCode = session?.code;
  const role = current?.role;
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  async function check(fields?: DemoProtocol) {
    if (!testVisitEnabled || locked.current) return;
    const access = session?.code ?? code.trim();
    locked.current = true;
    setPending(true);
    setError('');
    try {
      const selectedId = appointmentId ?? current?.appointmentId;
      const scope = detail && branchId && selectedId ? { branchId, appointmentId: selectedId } : undefined;
      const next = await readVisit(access, scope, fields && receipt ? { fields, revision: receipt.protocol.revision } : undefined);
      if (!mounted.current) return;
      onOpen({ code: access, receipt: next });
      if (fields) setDraft(undefined);
      setStale(false);
      setReviewed(true);
      setReloadExtra((value) => value + 1);
    } catch (failure) {
      if (!mounted.current) return;
      setStale(true);
      setError(failure instanceof Error && failure.message.startsWith('Протокол изменился') ? failure.message :
        failure instanceof Error && /^(Код |MyDoc |Сервер )/.test(failure.message) ? failure.message :
          'Не удалось связаться с MyDoc. Повторите проверку.');
    } finally {
      locked.current = false;
      if (mounted.current) setPending(false);
    }
  }

  useEffect(() => { if (session && refreshOnMount) void check(); }, [detail]);
  useEffect(() => {
    if (!accessCode || !current?.scheduleEnabled || (detail && (role !== 'doctor' || !reviewed || !receipt))) return;
    const access = accessCode;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 24_000);
    let active = true;
    setExtraStatus('loading');
    async function load() {
      try {
        if (detail && receipt) {
          const result = await readExtra<VisitContext>(access, 'context' + scopeQuery(receipt), controller.signal);
          if (typeof result.cardConfirmed !== 'boolean' || (result.windows !== null && (!Array.isArray(result.windows) ||
              result.windows.some(({ start, end }) => !Number.isSafeInteger(start) || !Number.isSafeInteger(end) ||
                start < 0 || end > 86_400 || start >= end)))) throw new Error();
          if (active) setClinicalContext(result);
        } else {
          const result = await readExtra<Schedule>(access, 'schedule', controller.signal);
          if (!Array.isArray(result.visits) || !Number.isSafeInteger(result.unavailable) || result.unavailable < 0 ||
              result.visits.some((visit) => !validSelection(visit) || !Number.isSafeInteger(visit.appointmentId) ||
                visit.appointmentId <= 0 || visit.branchId !== branchId || visit.staffId !== current?.staffId)) throw new Error();
          if (active) setSchedule(result);
        }
        if (active) setExtraStatus('ready');
      } catch {
        if (active) setExtraStatus('error');
      } finally { clearTimeout(timeout); }
    }
    void load();
    return () => { active = false; clearTimeout(timeout); controller.abort(); };
  }, [accessCode, detail, role, current?.scheduleEnabled, receipt?.appointmentId, branchId, reviewed, reloadExtra]);

  if (!receipt && session) return <Page title="Визит" badge="Тестовый стенд MyDoc" onBack={onBack}>
    <Text style={ui.body}>{error || 'Сверяем визит с журналом MyDoc…'}</Text>
    {error && <Action label="Повторить проверку" onPress={() => void check()} />}
  </Page>;

  if (!receipt) return (
    <Page title="Контрольный визит" badge="Тестовый стенд MyDoc" onBack={onBack}>
      <Text style={ui.body}>Введите код тестового пациента или врача. Отдельный код контрольной записи даёт доступ к одному согласованному времени.</Text>
      <TextInput accessibilityLabel="Код проверки MyDoc" placeholder="Код проверки MyDoc" secureTextEntry
        autoCapitalize="none" autoCorrect={false} editable={!pending} value={code} style={ui.input}
        onChangeText={(value) => { setCode(value); setError(''); }} />
      <Action label={pending ? 'Читаем журнал…' : 'Перечитать журнал MyDoc'} variant="primary"
        disabled={pending || !/^[A-Za-z0-9_-]{43}$/.test(code.trim())} onPress={() => void check()} />
      {!!error && <Text accessibilityRole="alert" style={ui.body}>{error}</Text>}
    </Page>
  );

  const fields = receipt.protocol.fields;
  const valid = draft && parseDemoProtocol(draft);
  const doctor = receipt.role === 'doctor';
  const booking = receipt.booking;
  const rows = (schedule?.visits ?? [{ ...receipt, hasLocalProtocol: !!fields }]);
  const visibleRows = section === 'documents' ? rows.filter(({ hasLocalProtocol }) => hasLocalProtocol) : rows;
  const now = Date.now();
  const groups = !doctor && section === 'visits' ? [
    { title: 'Предстоящие', visits: visibleRows.filter((visit) => visitStartsAt(visit) >= now) },
    { title: 'История визитов', visits: visibleRows.filter((visit) => visitStartsAt(visit) < now).reverse() },
  ] : [{ title: '', visits: visibleRows }];
  const title = detail ? 'Визит №' + receipt.appointmentId : section === 'documents' ? 'Медкарта' :
    section === 'patients' ? 'Пациенты' : doctor ? 'Приёмы врача' : 'Мои визиты';
  return (
    <Page title={title} badge="Тестовый стенд MyDoc" onBack={onBack} bottomTabs={bottomTabs}>
      {!detail && <>
        {doctor && <Text style={ui.muted}>{section === 'patients' ? 'Согласованные визиты тестовой карты. Карта и график доступны в деталях визита.' :
          'Расписание MyDoc по согласованным тестовым визитам.'}</Text>}
        {section === 'documents' && <Text style={ui.muted}>Здесь доступны сохранённые учебные протоколы. Документы и анализы из МИС пока недоступны.</Text>}
        {groups.filter(({ visits }) => visits.length).map(({ title, visits }) => <Fragment key={title}>
          {!!title && <Text style={ui.heading}>{title}</Text>}
          {visits.map((visit) => <LinkCard key={visit.appointmentId} title={`Визит №${visit.appointmentId}`}
            description={[timeLabel(visit), journalStatuses[visit.journalStatus ?? 0], formatMyDocMoney(visit.journalCost)].filter(Boolean).join(' · ')}
            icon={section === 'documents' ? 'document' : 'calendar'} onPress={() => onDetails(visit.appointmentId)} />)}
        </Fragment>)}
        {section === 'documents' && (!receipt.scheduleEnabled || extraStatus !== 'loading') && !visibleRows.length &&
          <Text style={ui.body}>Учебных протоколов пока нет.</Text>}
        {receipt.scheduleEnabled && (extraStatus === 'error' || !!schedule?.unavailable) &&
          <Text style={ui.muted}>Часть расписания сейчас не подтверждается в MyDoc.</Text>}
        {section === 'visits' && booking?.status === 'confirmed' && !rows.some((visit) => visit.appointmentId === booking.appointmentId) && <View style={ui.card}>
          <Text style={ui.heading}>Визит №{booking.appointmentId}</Text>
          <Text style={ui.body}>{timeLabel(booking)} · журнал MyDoc</Text>
        </View>}
        {section === 'visits' && booking && booking.status !== 'confirmed' && <Text style={ui.muted}>
          {booking.canSubmit ? 'Для контрольной записи согласовано одно время: ' + timeLabel(booking) :
            'Новая контрольная отправка недоступна. Обновите журнал для проверки результата.'}
        </Text>}
        {!doctor && section === 'visits' && <Action label="Посмотреть свободные окна MyDoc" onPress={onCatalog} />}
      </>}
      <Text style={ui.body}>{stale ? `Последний ответ MyDoc: визит №${receipt.appointmentId}, ${timeLabel(receipt)}.` :
        `Визит №${receipt.appointmentId} подтверждён в MyDoc. ${timeLabel(receipt)}.`}</Text>
      {!!error && <Text accessibilityRole="alert" style={ui.body}>{error}</Text>}
      <Action label={pending ? 'Проверяем…' : 'Обновить из журнала MyDoc'} disabled={pending} onPress={() => void check()} />
      {detail && <>
        <View style={ui.card}>
          <Text style={ui.body}>Статус в журнале: {journalStatuses[receipt.journalStatus ?? 0] ?? 'не указан'}</Text>
          <Text style={ui.body}>Стоимость по журналу: {formatMyDocMoney(receipt.journalCost) ?? 'не указана'}</Text>
          {!!receipt.duration && <Text style={ui.muted}>Длительность: {Math.floor(receipt.duration / 60)} мин{receipt.duration % 60 ? ' ' + receipt.duration % 60 + ' сек' : ''}</Text>}
        </View>
        {doctor && receipt.scheduleEnabled && <View style={ui.card}>
          <Text style={ui.heading}>Тестовая карта и график врача</Text>
          {clinicalContext ? <>
            <Text style={ui.body}>{clinicalContext.cardConfirmed ? 'Тестовая карта подтверждена в MyDoc.' : 'MyDoc не подтвердил тестовую карту.'}</Text>
            <Text style={ui.body}>{clinicalContext.windows === null ? 'График MyDoc недоступен.' : clinicalContext.windows.length ?
              'График MyDoc: ' + clinicalContext.windows.map(({ start, end }) => `${clock(start)}–${clock(end)}`).join(', ') :
              'На этот день MyDoc не вернул рабочие интервалы.'}</Text>
          </> : <Text style={ui.muted}>{extraStatus === 'error' ? 'Не удалось прочитать карту и график.' : 'Загружаем карту и график…'}</Text>}
        </View>}
        <Text style={ui.heading}>Учебный протокол</Text>
        <Text style={ui.muted}>Визит читается из MyDoc. Учебный протокол хранится на сервере приложения.</Text>
        {fields ? demoProtocolFields.map(({ key, label }) => fields[key] ?
          <Text key={key} style={ui.body}>{label}: {fields[key]}</Text> : null) :
          <Text style={ui.body}>Для этого визита пока нет учебного протокола.</Text>}
        {!doctor && fields && <Action label="Скачать учебный протокол" disabled={pending || !reviewed || stale}
          onPress={() => { setExportError(false); void exportTestVisitProtocol(receipt, fields).catch(() => setExportError(true)); }} />}
        {exportError && <Text accessibilityRole="alert" style={ui.body}>Не удалось скачать учебный протокол.</Text>}
        {doctor && !draft && <Action label={fields ? 'Редактировать учебный протокол' : 'Заполнить учебный протокол'}
          disabled={pending || !reviewed || stale} onPress={() => setDraft(fields ?? emptyDemoProtocol())} />}
        {doctor && draft && <>
          {demoProtocolFields.map(({ key, label }) => <TextInput key={key} accessibilityLabel={label} placeholder={label}
            style={ui.input} value={draft[key]} maxLength={protocolFieldLimit} multiline editable={!pending}
            onChangeText={(value) => setDraft({ ...draft, [key]: value })} />)}
          <Action label="Сохранить учебный протокол" variant="primary" disabled={!valid || pending || stale}
            onPress={() => { if (valid) void check(valid); }} />
        </>}
      </>}
    </Page>
  );
}
