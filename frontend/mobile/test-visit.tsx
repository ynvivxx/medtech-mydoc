import { fetch } from 'expo/fetch';
import { useEffect, useRef, useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { demoProtocolFields, emptyDemoProtocol, parseDemoProtocol, protocolFieldLimit, type DemoProtocol } from './demo';
import { openVisitCalendar } from './demo-calendar';
import { exportTestVisitProtocol } from './protocol-export';
import { Action, Page, ui } from './ui';
import { EmptyStateView } from './src/components/ui';
import { formatMyDocMoney } from './mydoc-price';
import { VisitQuestions } from './visit-questions';

const server = process.env.EXPO_PUBLIC_CATALOG_URL?.replace(/\/+$/, '');
const secureServer = server && (/^https:\/\//i.test(server) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(server));
export const testVisitEnabled = process.env.EXPO_PUBLIC_MYDOC_TEST_VISIT === '1' && !!secureServer;
type VisitSelection = { branchId: number; serviceId: number; staffId: number; day: string; time: string };
export type ScheduledVisit = VisitSelection & { appointmentId: number; duration?: number; journalStatus?: number;
  journalCost?: number; hasLocalProtocol?: boolean };
type VisitScope = Pick<ScheduledVisit, 'branchId' | 'appointmentId'>;
type Worktime = { start: number; end: number };
export type Schedule = { visits: ScheduledVisit[]; unavailable: number };
export type VisitContext = { cardConfirmed: boolean; windows: Worktime[] | null };
export type TestBooking = VisitSelection & { canSubmit: boolean; status: string; appointmentId?: number };
export type TestReceipt = ScheduledVisit & {
  role: 'patient' | 'doctor'; protocol: { fields: DemoProtocol | null; revision: number };
  booking?: TestBooking;
  scheduleEnabled?: boolean;
};
export type TestVisitSession = { code: string; receipt: TestReceipt };
export const journalStatuses: Record<number, string> = {
  1: 'Ожидание', 2: 'Пациент пришёл', 3: 'Пациент не пришёл', 4: 'Подтверждён', 5: 'Есть предоплата',
};
export const timeLabel = ({ day, time }: VisitSelection) => `${day.split('-').reverse().join('.')}, ${time} (UTC+5)`;
export const visitStartsAt = ({ day, time }: VisitSelection) => Date.parse(`${day}T${time}:00+05:00`);
export const clock = (seconds: number) => [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60]
  .map((value) => String(value).padStart(2, '0')).join(':');
const scopeQuery = ({ branchId, appointmentId }: VisitScope) => `?branchId=${branchId}&appointmentId=${appointmentId}`;
function validSelection(value: VisitSelection) {
  return [value.branchId, value.serviceId, value.staffId].every((id) => Number.isSafeInteger(id) && id > 0) &&
    typeof value.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.day) &&
    typeof value.time === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value.time);
}

export class TestVisitError extends Error {
  constructor(message: string, readonly reason: 'code' | 'forbidden' | 'server' | 'conflict') { super(message); }
}

export async function readVisit(code: string, scope?: VisitScope, draft?: { fields: DemoProtocol; revision: number }, signal?: AbortSignal) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20_000);
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  else signal?.addEventListener('abort', abort, { once: true });
  try {
    const query = scope ? scopeQuery(scope) : '';
    const response = await fetch(server + '/api/booking/test-visit' + (draft ? '/protocol' : '') + query, {
      method: draft ? 'POST' : 'GET',
      headers: { Authorization: 'Bearer ' + code, ...(draft ? { 'Content-Type': 'application/json' } : {}) },
      body: draft ? JSON.stringify(draft) : undefined,
      signal: controller.signal, redirect: 'error',
    });
    if (response.status === 401) {
      throw new TestVisitError('Код не подходит. Проверьте его и попробуйте ещё раз.', 'code');
    }
    if (response.status === 403) throw new TestVisitError('Этот визит недоступен для текущего кода.', 'forbidden');
    if (response.status === 409) {
      const failure = await response.json();
      if (failure.status === 'protocol_conflict') throw new TestVisitError('Протокол изменился. Обновите визит и сравните сохранённый текст с черновиком.', 'conflict');
      throw new TestVisitError('MyDoc не подтвердил данные визита.', 'server');
    }
    if (!response.ok) throw new TestVisitError('Сервис MyDoc временно недоступен. Попробуйте ещё раз.', 'server');
    const result = await response.json() as TestReceipt & { status?: string };
    if (result.status !== 'confirmed' || !Number.isSafeInteger(result.appointmentId) || result.appointmentId <= 0 ||
      !validSelection(result) ||
      (scope && (result.branchId !== scope.branchId || result.appointmentId !== scope.appointmentId)) ||
      (result.role !== 'patient' && result.role !== 'doctor') || !Number.isSafeInteger(result.protocol?.revision) ||
      result.protocol.revision < 0 || (result.protocol.fields !== null && !parseDemoProtocol(result.protocol.fields))) {
      throw new TestVisitError('MyDoc вернул неполные данные визита. Попробуйте ещё раз.', 'server');
    }
    if (result.booking) {
      const booking = result.booking;
      if (result.role !== 'patient' || booking.branchId !== result.branchId || !validSelection(booking) ||
          typeof booking.canSubmit !== 'boolean' || typeof booking.status !== 'string' ||
          (booking.status === 'confirmed' && (!Number.isSafeInteger(booking.appointmentId) || !booking.appointmentId || booking.appointmentId < 0))) {
        throw new TestVisitError('MyDoc вернул неполные данные записи. Попробуйте ещё раз.', 'server');
      }
    }
    return result;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', abort);
  }
}

async function readExtra<T>(code: string, path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(server + '/api/booking/test-visit/' + path, {
    headers: { Authorization: 'Bearer ' + code }, redirect: 'error', signal,
  });
  if (response.status === 401) throw new TestVisitError('Доступ завершён. Войдите повторно.', 'code');
  if (response.status === 403) throw new TestVisitError('Доступ к разделу отозван.', 'forbidden');
  if (!response.ok) throw new TestVisitError('Не удалось загрузить данные MyDoc.', 'server');
  return await response.json() as T;
}

export async function readMyDocSchedule(session: TestVisitSession, signal: AbortSignal): Promise<Schedule> {
  const { receipt, code } = session;
  let result: Schedule;
  let booking: TestBooking | undefined;
  if (!receipt.scheduleEnabled || receipt.booking) {
    const next = await readVisit(code, receipt, undefined, signal);
    if (next.role !== receipt.role || next.staffId !== receipt.staffId) throw new Error();
    booking = next.booking;
    const { protocol, role, ...visit } = next;
    result = { visits: [{ ...visit, hasLocalProtocol: !!protocol.fields }], unavailable: 0 };
  } else {
    result = { visits: [], unavailable: 0 };
  }
  if (receipt.scheduleEnabled) result = await readExtra<Schedule>(code, 'schedule', signal);
  if (!Array.isArray(result.visits) || !Number.isSafeInteger(result.unavailable) || result.unavailable < 0 ||
      result.visits.some((visit) => !validSelection(visit) || !Number.isSafeInteger(visit.appointmentId) ||
        visit.appointmentId <= 0 || visit.branchId !== receipt.branchId ||
        (receipt.role === 'doctor' && visit.staffId !== receipt.staffId))) throw new Error();
  if (booking?.status === 'confirmed' && booking.appointmentId &&
      !result.visits.some(({ appointmentId }) => appointmentId === booking.appointmentId)) {
    const { appointmentId, branchId } = booking;
    const confirmed = await readVisit(code, { appointmentId, branchId }, undefined, signal);
    if (confirmed.role !== receipt.role) throw new Error();
    result = { ...result, visits: [...result.visits, confirmed] };
  }
  return result;
}

export async function readMyDocContext(code: string, visit: VisitScope, signal: AbortSignal): Promise<VisitContext> {
  const result = await readExtra<VisitContext>(code, 'context' + scopeQuery(visit), signal);
  if (typeof result.cardConfirmed !== 'boolean' || (result.windows !== null && (!Array.isArray(result.windows) ||
      result.windows.some(({ start, end }) => !Number.isSafeInteger(start) || !Number.isSafeInteger(end) ||
        start < 0 || end > 86_400 || start >= end)))) throw new Error();
  return result;
}

export function TestVisitDetails({ session, appointmentId, names, onBack, onDraftDirty, onSaved }: {
  session: TestVisitSession; appointmentId: number; onBack: () => void;
  names: { clinic?: string; services: { id: number; name: string }[]; doctors: { id: number; name: string }[] };
  onDraftDirty: (dirty: boolean) => void; onSaved: () => void;
}) {
  const [receipt, setReceipt] = useState<TestReceipt>();
  const [draft, setDraft] = useState<DemoProtocol>();
  const [baseRevision, setBaseRevision] = useState<number>();
  const [error, setError] = useState('');
  const [pending, setPending] = useState(true);
  const [stale, setStale] = useState(false);
  const [exportError, setExportError] = useState(false);
  const [calendarError, setCalendarError] = useState(false);
  const active = useRef<AbortController>(undefined);
  const branchId = session.receipt.branchId;
  const doctor = session.receipt.role === 'doctor';

  async function check(fields?: DemoProtocol) {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setPending(true);
    setError('');
    try {
      const next = await readVisit(session.code, { branchId, appointmentId },
        fields && baseRevision !== undefined ? { fields, revision: baseRevision } : undefined, controller.signal);
      if (controller.signal.aborted) return;
      if (next.role !== session.receipt.role || (doctor && next.staffId !== session.receipt.staffId)) {
        throw new TestVisitError('Не удалось подтвердить доступ к этому визиту.', 'code');
      }
      setReceipt(next);
      const stored = next.protocol.fields;
      const draftAlreadySaved = !fields && draft && stored && next.protocol.revision !== baseRevision &&
        demoProtocolFields.every(({ key }) => stored[key] === draft[key].trim());
      if (fields || draftAlreadySaved) {
        setDraft(undefined);
        setBaseRevision(undefined);
        onDraftDirty(false);
        onSaved();
      }
      setStale(false);
    } catch (failure) {
      if (controller.signal.aborted) return;
      setStale(true);
      if (failure instanceof TestVisitError && (failure.reason === 'code' || failure.reason === 'forbidden')) {
        setReceipt(undefined);
        setDraft(undefined);
        setBaseRevision(undefined);
        onDraftDirty(false);
      }
      setError(failure instanceof TestVisitError ? failure.message : 'Не удалось подключиться. Проверьте интернет и повторите.');
    } finally {
      if (active.current === controller) active.current = undefined;
      if (!controller.signal.aborted) setPending(false);
    }
  }

  useEffect(() => {
    void check();
    return () => { active.current?.abort(); active.current = undefined; };
  }, [appointmentId, branchId, session.code]);

  const fields = receipt?.protocol.fields;
  const valid = draft && parseDemoProtocol(draft);
  const changed = draft && receipt && baseRevision !== receipt.protocol.revision;
  const service = names.services.find(({ id }) => id === receipt?.serviceId)?.name;
  const staff = names.doctors.find(({ id }) => id === receipt?.staffId)?.name;
  const preparing = !doctor && !stale && receipt && visitStartsAt(receipt) > Date.now();
  return <Page title={service ?? 'Приём'} badge="" onBack={onBack} bottomTabs>
    {receipt && <>
      <View style={ui.card}>
        <Text style={ui.heading}>{timeLabel(receipt)}</Text>
        <Text style={ui.body}>{[names.clinic ?? 'Клиника MyDoc', staff].filter(Boolean).join(' · ')}</Text>
        {doctor && <Text style={ui.body}>Тестовый пациент</Text>}
        <Text style={ui.body}>{journalStatuses[receipt.journalStatus ?? 0] ?? 'Статус не указан'} · {formatMyDocMoney(receipt.journalCost) ?? 'Цена не указана'}</Text>
        {!!receipt.duration && <Text style={ui.muted}>Длительность: {Math.floor(receipt.duration / 60)} мин{receipt.duration % 60 ? ' ' + receipt.duration % 60 + ' сек' : ''}</Text>}
        <Text style={ui.muted}>Визит №{receipt.appointmentId}{stale ? ' · Последний ответ MyDoc' : ' · MyDoc'}</Text>
      </View>
      {preparing && <Text style={ui.heading}>Подготовка к визиту</Text>}
      {preparing && receipt.duration &&
        <Action label="Добавить в календарь" disabled={pending} onPress={() => {
          setCalendarError(false);
          void openVisitCalendar(visitStartsAt(receipt), receipt.duration!, `${receipt.branchId}-${receipt.appointmentId}`,
            names.clinic ?? '').catch(() => setCalendarError(true));
        }} />}
      {calendarError && <Text accessibilityRole="alert" style={ui.body}>Не удалось открыть календарь.</Text>}
      {preparing && server && <VisitQuestions key={JSON.stringify([session.code, branchId, appointmentId])}
        code={session.code} server={server} branchId={branchId} appointmentId={appointmentId} />}
      <Text style={ui.heading}>Протокол</Text>
      <Text style={ui.muted}>Протокол хранится в приложении</Text>
      {fields ? demoProtocolFields.map(({ key, label }) => fields[key] ?
        <Text key={key} style={ui.body}>{label}: {fields[key]}</Text> : null) :
        <EmptyStateView compact icon="document-text-outline" title="Заключение пока не добавлено" />}
      {!doctor && fields && <Action label="Скачать протокол" disabled={pending || stale}
        onPress={() => { setExportError(false); void exportTestVisitProtocol(receipt, fields).catch(() => setExportError(true)); }} />}
      {exportError && <Text accessibilityRole="alert" style={ui.body}>Не удалось скачать протокол.</Text>}
      {doctor && !draft && <Action label={fields ? 'Редактировать протокол' : 'Заполнить протокол'}
        variant="primary" disabled={pending || stale} onPress={() => {
          setDraft(fields ?? emptyDemoProtocol()); setBaseRevision(receipt.protocol.revision);
        }} />}
      {doctor && draft && <>
        {demoProtocolFields.map(({ key, label }) => <TextInput key={key} accessibilityLabel={label} placeholder={label}
          style={[ui.input, ui.multiline]} value={draft[key]} maxLength={protocolFieldLimit} multiline editable={!pending}
          onChangeText={(value) => {
            const next = { ...draft, [key]: value };
            onDraftDirty(demoProtocolFields.some(({ key: field }) => next[field] !== (fields?.[field] ?? '')));
            setDraft(next);
          }} />)}
        {changed && <>
          <Text accessibilityRole="alert" style={ui.body}>Протокол изменился. Сохранённая версия показана выше, черновик остался в полях.</Text>
          <Action label="Сохранить мой вариант поверх актуальной версии" disabled={pending || stale || !valid}
            onPress={() => setBaseRevision(receipt.protocol.revision)} />
        </>}
        <Action label="Сохранить протокол" variant="primary" disabled={!valid || pending || stale || !!changed}
          onPress={() => { if (valid) void check(valid); }} />
      </>}
    </>}
    {pending && <Text accessibilityLiveRegion="polite" style={ui.muted}>Загружаем визит…</Text>}
    {!!error && <Text accessibilityRole="alert" style={ui.body}>{error}</Text>}
    <Action label={error ? 'Повторить' : 'Обновить визит'} variant="subtle" disabled={pending} onPress={() => void check()} />
  </Page>;
}
