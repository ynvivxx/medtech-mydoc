import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { fetch } from 'expo/fetch';
import { formatMyDocMoney } from './mydoc-price';
import { Action, Page, ui } from './ui';

type Payment = { id: number; appointmentId: number; amount?: number; operation?: 'income' | 'refund'; hasCheck: boolean };
const server = process.env.EXPO_PUBLIC_CATALOG_URL?.replace(/\/+$/, '');

export function MyDocPayments({ code, onBack }: { code: string; onBack: () => void }) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [payments, setPayments] = useState<Payment[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    const timeout = setTimeout(() => { setState('error'); controller.abort(); }, 20_000);
    fetch(server + '/api/booking/test-visit/payments', { signal: controller.signal, redirect: 'error',
      headers: { Authorization: 'Bearer ' + code } }).then(async (response) => {
      if (!response.ok) throw new Error();
      const body = await response.json() as { payments?: Payment[] };
      if (!Array.isArray(body.payments)) throw new Error();
      if (!controller.signal.aborted) { setPayments(body.payments); setState('ready'); }
    }).catch(() => { if (!controller.signal.aborted) setState('error'); }).finally(() => clearTimeout(timeout));
    return () => { clearTimeout(timeout); controller.abort(); };
  }, [code, attempt]);
  return <Page title="Платежи" badge="Тестовый стенд MyDoc" onBack={onBack}>
    <Text style={ui.muted}>История по разрешённым тестовым визитам. Оплата и скачивание чеков здесь недоступны.</Text>
    {state === 'loading' && <Text style={ui.body}>Читаем платежи из MyDoc…</Text>}
    {state === 'error' && <>
      <Text accessibilityRole="alert" style={ui.body}>Не удалось прочитать платежи MyDoc.</Text>
      <Action label="Повторить" onPress={() => { setState('loading'); setAttempt((value) => value + 1); }} />
    </>}
    {state === 'ready' && (payments.length ? payments.map((item) => <View key={item.id} style={ui.card}>
      <Text style={ui.heading}>Визит №{item.appointmentId}</Text>
      <Text style={ui.body}>{item.operation === 'refund' ? 'Возврат' : item.operation === 'income' ? 'Платёж' : 'Операция'} · {formatMyDocMoney(item.amount) ?? 'сумма не указана'}</Text>
      {item.hasCheck && <Text style={ui.muted}>В MyDoc есть чек по этой операции.</Text>}
    </View>) : <Text style={ui.body}>По этим визитам MyDoc не вернул платежей.</Text>)}
  </Page>;
}
