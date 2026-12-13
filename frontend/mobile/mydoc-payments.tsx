import { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { fetch } from 'expo/fetch';
import { formatMyDocMoney } from './mydoc-price';
import { Action, Page, ui } from './ui';
import { EmptyStateView } from './src/components/ui';

type Payment = { id: number; appointmentId: number; amount?: number; operation?: 'income' | 'refund'; hasCheck: boolean };
type FiscalCheck = { id: number; number?: string; amount?: number };
const server = process.env.EXPO_PUBLIC_CATALOG_URL?.replace(/\/+$/, '');

function PaymentCheck({ payment, code }: { payment: Payment; code: string }) {
  const [result, setResult] = useState<{ status: 'idle' | 'loading' | 'error' | 'empty' } |
    { status: 'ready'; check: FiscalCheck }>({ status: 'idle' });
  const active = useRef<AbortController>(undefined);
  useEffect(() => () => { active.current?.abort(); }, []);
  async function readCheck() {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    const timeout = setTimeout(() => {
      setResult({ status: 'error' });
      controller.abort();
    }, 20_000);
    setResult({ status: 'loading' });
    try {
      const query = new URLSearchParams({ appointmentId: String(payment.appointmentId), paymentId: String(payment.id) });
      const response = await fetch(server + '/api/booking/test-visit/payments/check?' + query.toString(), {
        signal: controller.signal, redirect: 'error', headers: { Authorization: 'Bearer ' + code },
      });
      if (!response.ok) throw new Error();
      const { check } = await response.json() as { check?: FiscalCheck | null };
      if (check !== null && (!Number.isSafeInteger(check?.id) || !check || check.id <= 0)) throw new Error();
      if (!controller.signal.aborted) setResult(check ? { status: 'ready', check } : { status: 'empty' });
    } catch {
      if (!controller.signal.aborted) setResult({ status: 'error' });
    } finally {
      clearTimeout(timeout);
      active.current = undefined;
    }
  }
  return <>
    <Action label={result.status === 'loading' ? 'Читаем чек…' : 'Проверить чек'}
      disabled={result.status === 'loading'} onPress={() => void readCheck()} />
    {result.status === 'empty' && <Text accessibilityLiveRegion="polite" style={ui.muted}>MyDoc не вернул активный чек.</Text>}
    {result.status === 'error' && <Text accessibilityRole="alert" style={ui.muted}>Не удалось подтвердить чек MyDoc.</Text>}
    {result.status === 'ready' && <Text accessibilityLiveRegion="polite" style={ui.body}>
      Чек №{result.check.number || result.check.id} · {formatMyDocMoney(result.check.amount) ?? 'сумма не указана'}
    </Text>}
  </>;
}

export function MyDocPayments({ code, clinic, onBack }: { code: string; clinic: string; onBack: () => void }) {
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
  return <Page title="Платежи" subtitle={clinic} badge="" onBack={onBack} bottomTabs>
    <Text style={ui.muted}>История платежей MyDoc. Оплата и скачивание чеков пока недоступны.</Text>
    {state === 'loading' && <Text style={ui.body}>Читаем платежи из MyDoc…</Text>}
    {state === 'error' && <EmptyStateView compact alert icon="cloud-offline-outline" title="Не удалось прочитать платежи MyDoc."
      actionLabel="Повторить" onAction={() => { setState('loading'); setAttempt((value) => value + 1); }} />}
    {state === 'ready' && (payments.length ? payments.map((item) => <View key={item.id} style={ui.card}>
      <Text style={ui.heading}>Визит №{item.appointmentId}</Text>
      <Text style={ui.body}>{item.operation === 'refund' ? 'Возврат' : item.operation === 'income' ? 'Платёж' : 'Операция'} · {formatMyDocMoney(item.amount) ?? 'сумма не указана'}</Text>
      {item.hasCheck && <PaymentCheck code={code} payment={item} />}
    </View>) : <EmptyStateView compact icon="receipt-outline" title="По этим визитам MyDoc не вернул платежей." />)}
  </Page>;
}
