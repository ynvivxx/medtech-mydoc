import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { fetch } from 'expo/fetch';
import { formatMyDocMoney } from './mydoc-price';
import { Action, Page, ui } from './ui';
import { EmptyStateView } from './src/components/ui';

type Payment = { id: number; appointmentId: number; amount?: number; operation?: 'income' | 'refund'; hasCheck: boolean };
const server = process.env.EXPO_PUBLIC_CATALOG_URL?.replace(/\/+$/, '');

function PaymentCheck({ payment, code }: { payment: Payment; code: string }) {
  const [result, setResult] = useState('');
  const [busy, setBusy] = useState(false);
  async function read() {
    if (busy) return;
    setBusy(true); setResult('');
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20_000);
    try {
      const query = new URLSearchParams({ appointmentId: String(payment.appointmentId), paymentId: String(payment.id) });
      const response = await fetch(server + '/api/booking/test-visit/payments/check?' + query.toString(), {
        signal: controller.signal, redirect: 'error', headers: { Authorization: 'Bearer ' + code },
      });
      if (!response.ok) throw new Error();
      const { check } = await response.json() as { check: { id: number; number?: string; amount?: number } | null };
      if (check !== null && (!check || !Number.isSafeInteger(check.id) || check.id <= 0)) throw new Error();
      setResult(check ? `Чек №${check.number || check.id} · ${formatMyDocMoney(check.amount) ?? 'сумма не указана'}` : 'MyDoc не вернул активный чек.');
    } catch { setResult('Не удалось подтвердить чек MyDoc.'); }
    finally { clearTimeout(timeout); setBusy(false); }
  }
  return <><Action label={busy ? 'Читаем чек…' : 'Проверить чек'} disabled={busy} onPress={() => void read()} />
    {!!result && <Text accessibilityLiveRegion="polite" style={ui.muted}>{result}</Text>}</>;
}

export function MyDocPayments({ code, onBack }: { code: string; onBack: () => void }) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<'loading' | 'ready' | 'network' | 'unavailable' | 'forbidden'>('loading');
  const [payments, setPayments] = useState<Payment[]>([]);
  const [partial, setPartial] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const timeout = setTimeout(() => { setState('network'); controller.abort(); }, 40_000);
    setState('loading');
    fetch(server + '/api/booking/test-visit/payments', { signal: controller.signal, redirect: 'error',
      headers: { Authorization: 'Bearer ' + code } }).then(async (response) => {
      if (controller.signal.aborted) return;
      if (!response.ok) {
        setState(response.status === 401 || response.status === 403 ? 'forbidden' : 'unavailable');
        return;
      }
      const body = await response.json().catch(() => null) as { payments?: Payment[]; unavailable?: number } | null;
      if (controller.signal.aborted) return;
      if (!Array.isArray(body?.payments) || typeof body.unavailable !== 'number' ||
          !Number.isSafeInteger(body.unavailable) || body.unavailable < 0) {
        setState('unavailable');
        return;
      }
      setPayments(body.payments);
      setPartial(body.unavailable > 0);
      setState('ready');
    }).catch(() => { if (!controller.signal.aborted) setState('network'); }).finally(() => clearTimeout(timeout));
    return () => { clearTimeout(timeout); controller.abort(); };
  }, [code, attempt]);
  return <Page title="Платежи" badge="" onBack={onBack} bottomTabs>
    <Text style={ui.muted}>История платежей MyDoc. Оплата и скачивание чеков пока недоступны.</Text>
    {state === 'loading' && <Text style={ui.body}>Читаем платежи из MyDoc…</Text>}
    {state === 'forbidden' && <EmptyStateView compact alert icon="lock-closed-outline" title="История платежей недоступна для этого кода." />}
    {(state === 'network' || state === 'unavailable') && <EmptyStateView compact alert
      icon={state === 'network' ? 'cloud-offline-outline' : 'alert-circle-outline'}
      title={state === 'network' ? 'Нет связи с сервером платежей.' : 'Не удалось прочитать платежи MyDoc.'}
      actionLabel="Повторить" onAction={() => setAttempt((value) => value + 1)} />}
    {state === 'ready' && partial && <EmptyStateView compact alert icon="alert-circle-outline"
      title="Часть истории платежей не удалось подтвердить."
      actionLabel="Повторить" onAction={() => setAttempt((value) => value + 1)} />}
    {state === 'ready' && (payments.length ? payments.map((item) => <View key={item.id} style={ui.card}>
      <Text style={ui.heading}>Визит №{item.appointmentId}</Text>
      <Text style={ui.body}>{item.operation === 'refund' ? 'Возврат' : item.operation === 'income' ? 'Платёж' : 'Операция'} · {formatMyDocMoney(item.amount) ?? 'сумма не указана'}</Text>
      {item.hasCheck && <PaymentCheck code={code} payment={item} />}
    </View>) : !partial && <EmptyStateView compact icon="receipt-outline" title="По этим визитам MyDoc не вернул платежей." />)}
  </Page>;
}
