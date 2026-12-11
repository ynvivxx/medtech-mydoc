import { fetch } from 'expo/fetch';
import { useEffect, useRef, useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { demoProtocolFields, emptyDemoProtocol, parseDemoProtocol, protocolFieldLimit, type DemoProtocol } from './demo';
import { Action, LinkCard, Page, ui } from './ui';

const server = process.env.EXPO_PUBLIC_CATALOG_URL?.replace(/\/+$/, '');
const secureServer = server && (/^https:\/\//i.test(server) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(server));
export const testVisitEnabled = process.env.EXPO_PUBLIC_MYDOC_TEST_VISIT === '1' && !!secureServer;

type VisitSelection = { branchId: number; serviceId: number; staffId: number; day: string; time: string };
export type TestBooking = VisitSelection & { canSubmit: boolean; status: string; appointmentId?: number };
export type TestReceipt = VisitSelection & {
  appointmentId: number;
  role: 'patient' | 'doctor'; protocol: { fields: DemoProtocol | null; revision: number };
  booking?: TestBooking;
};
export type TestVisitSession = { code: string; receipt: TestReceipt };
const timeLabel = ({ day, time }: VisitSelection) => `${day.split('-').reverse().join('.')}, ${time} (UTC+5)`;
function validSelection(value: VisitSelection) {
  return [value.branchId, value.serviceId, value.staffId].every((id) => Number.isSafeInteger(id) && id > 0) &&
    typeof value.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.day) &&
    typeof value.time === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value.time);
}

async function readVisit(code: string, scope?: TestReceipt, draft?: DemoProtocol) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20_000);
  try {
    const query = scope ? `?branchId=${scope.branchId}&appointmentId=${scope.appointmentId}` : '';
    const response = await fetch(server + '/api/booking/test-visit' + (draft ? '/protocol' : '') + query, {
      method: draft ? 'POST' : 'GET',
      headers: { Authorization: 'Bearer ' + code, ...(draft ? { 'Content-Type': 'application/json' } : {}) },
      body: draft ? JSON.stringify({ fields: draft, revision: scope?.protocol.revision }) : undefined,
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

export function TestVisit({ onBack, onOpen, onCatalog, onDetails, session, detail = false }: {
  onBack: () => void; onOpen: (session: TestVisitSession) => void; onCatalog: () => void;
  onDetails: () => void; session?: TestVisitSession; detail?: boolean;
}) {
  const [code, setCode] = useState('');
  const [draft, setDraft] = useState<DemoProtocol>();
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [stale, setStale] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const locked = useRef(false);
  const mounted = useRef(false);
  const receipt = session?.receipt;
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  async function check(fields?: DemoProtocol) {
    if (!testVisitEnabled || locked.current) return;
    const access = session?.code ?? code.trim();
    locked.current = true;
    setPending(true);
    setError('');
    try {
      const next = await readVisit(access, receipt, fields);
      if (!mounted.current) return;
      onOpen({ code: access, receipt: next });
      if (fields) setDraft(undefined);
      setStale(false);
      setReviewed(true);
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

  useEffect(() => { if (session) void check(); }, [detail]);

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
  return (
    <Page title={detail ? 'Визит №' + receipt.appointmentId : doctor ? 'Приёмы врача' : 'Мои визиты'}
      badge="Тестовый стенд MyDoc" onBack={onBack}>
      {!detail && <>
        <LinkCard title={`Визит №${receipt.appointmentId}`} description={timeLabel(receipt)} icon="calendar" onPress={onDetails} />
        {booking?.status === 'confirmed' && <View style={ui.card}>
          <Text style={ui.heading}>Визит №{booking.appointmentId}</Text>
          <Text style={ui.body}>{timeLabel(booking)} · журнал MyDoc</Text>
        </View>}
        {booking && booking.status !== 'confirmed' && <Text style={ui.muted}>
          {booking.canSubmit ? 'Для контрольной записи согласовано одно время: ' + timeLabel(booking) :
            'Новая контрольная отправка недоступна. Обновите журнал для проверки результата.'}
        </Text>}
        {!doctor && <Action label="Посмотреть свободные окна MyDoc" onPress={onCatalog} />}
      </>}
      <Text style={ui.body}>{stale ? `Последний ответ MyDoc: визит №${receipt.appointmentId}, ${timeLabel(receipt)}.` :
        `Визит №${receipt.appointmentId} подтверждён в MyDoc. ${timeLabel(receipt)}.`}</Text>
      {!!error && <Text accessibilityRole="alert" style={ui.body}>{error}</Text>}
      <Action label={pending ? 'Проверяем…' : 'Обновить из журнала MyDoc'} disabled={pending} onPress={() => void check()} />
      {detail && <>
        <Text style={ui.heading}>Учебный протокол</Text>
        <Text style={ui.muted}>Визит читается из MyDoc. Учебный протокол хранится на сервере приложения.</Text>
        {fields ? demoProtocolFields.map(({ key, label }) => fields[key] ?
          <Text key={key} style={ui.body}>{label}: {fields[key]}</Text> : null) :
          <Text style={ui.body}>Для этого визита пока нет учебного протокола.</Text>}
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
