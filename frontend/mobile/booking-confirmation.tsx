import { randomUUID } from 'expo-crypto';
import { fetch } from 'expo/fetch';
import { useMemo, useRef, useState } from 'react';
import { Text } from 'react-native';
import { Action, ui } from './ui';

const base = process.env.EXPO_PUBLIC_CATALOG_URL?.replace(/\/+$/, '');
type Selection = { branchId: number; serviceId: number; staffId: number; day: string; time: string; quotedCost: number | null };

const messages = {
  unknown: 'Результат пока неизвестен. Проверьте журнал MyDoc, чтобы узнать, была ли создана запись.',
  cancelled: 'MyDoc подтвердил, что визит отменён.',
  invalid: 'Не удалось проверить параметры записи.',
  forbidden: 'Сессия истекла или запись недоступна для вашей карты.',
  unavailable: 'Сервер пока недоступен. Проверьте статус записи.',
  pending_review: 'Результат пока неизвестен (есть незавершённая попытка). Проверьте статус в журнале MyDoc. Если время или врач менялись, откройте прежний выбор.',
  duration_unavailable: 'MyDoc не вернул длительность приёма.',
  rejected: 'MyDoc отклонил запись для этой карты.',
  conflict: 'Приём не помещается в доступное окно. Выберите другое время.',
  price_changed: 'Цена в MyDoc изменилась. Обновите цену и подтвердите запись заново.',
  write_limit: 'Разрешённая контрольная отправка уже использована. Проверьте статус в MyDoc.',
  no_attempt: 'Для этого выбора пока нет сохранённой попытки. Перед отправкой сервер заново проверит окно.',
} as const;
type Outcome = { status: keyof typeof messages } | { status: 'confirmed'; appointmentId: number };

async function requestBooking(session: string, method: 'confirm' | 'reconcile', selection: Selection, attemptId: string): Promise<Outcome> {
  if (!base) return { status: 'unavailable' };
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45_000);
  try {
    const result = await fetch(base + '/api/booking/' + method, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + session, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...selection, attemptId }),
      signal: controller.signal, redirect: 'error',
    });
    if (result.status === 401 || result.status === 403) return { status: 'forbidden' };
    const body = await result.json() as { status?: unknown; appointmentId?: number };
    if (result.ok && body.status === 'confirmed' && typeof body.appointmentId === 'number' &&
        Number.isSafeInteger(body.appointmentId) && body.appointmentId > 0) {
      return { status: 'confirmed', appointmentId: body.appointmentId };
    }
    if (typeof body.status === 'string' && Object.hasOwn(messages, body.status)) {
      return { status: body.status as keyof typeof messages };
    }
    return { status: 'unknown' };
  } catch {
    return { status: 'unknown' };
  } finally {
    clearTimeout(timeout);
  }
}

type ConfirmationProps = {
  session: string; selection: Selection; available: boolean;
  confirmedAppointmentId?: number; onConfirmed?: (appointmentId: number) => void;
  onOpenVisits?: () => void; onOpenVisit?: (appointmentId: number) => void;
  onRefreshQuote?: () => void; onChooseTime?: () => void;
};

export function BookingConfirmation(props: ConfirmationProps) {
  const { session, selection: { branchId, serviceId, staffId, day, time } } = props;
  const mountKey = useMemo(() => randomUUID(), [session, branchId, serviceId, staffId, day, time]);
  return <Confirmation key={mountKey} {...props} />;
}

function Confirmation({ session, selection, available, confirmedAppointmentId, onConfirmed,
  onOpenVisits, onOpenVisit, onRefreshQuote, onChooseTime }: ConfirmationProps) {
  const [pending, setPending] = useState(false);
  const [latestOutcome, setOutcome] = useState<Outcome>();
  const outcome: Outcome | undefined = latestOutcome ??
    (confirmedAppointmentId ? { status: 'confirmed', appointmentId: confirmedAppointmentId } : undefined);
  const locked = useRef(false);
  const attempt = useRef<string>(undefined);
  const [localError, setLocalError] = useState(false);
  async function act(method: 'confirm' | 'reconcile') {
    if (locked.current) return;
    locked.current = true;
    setPending(true);
    setLocalError(false);
    try {
      attempt.current ??= randomUUID();
      const result = await requestBooking(session, method, selection, attempt.current);
      setOutcome(result);
      if (result.status === 'confirmed') onConfirmed?.(result.appointmentId);
    } catch {
      setLocalError(true);
    } finally {
      locked.current = false;
      setPending(false);
    }
  }
  const canSend = available && (!outcome || outcome.status === 'no_attempt');
  const canCheck = !outcome || outcome.status === 'pending_review' || outcome.status === 'unknown' ||
    outcome.status === 'unavailable' || outcome.status === 'confirmed' || outcome.status === 'write_limit';
  return <>
    {!outcome && (
      <Text accessibilityLiveRegion="polite" style={ui.muted}>
        {canSend
          ? 'Время только проверено, запись ещё не создана.'
          : available
            ? 'Отправка недоступна для данного кода. Можно только проверить статус в журнале.'
            : 'Отправка недоступна: выбранное время не подтверждено как свободное.'}
      </Text>
    )}
    {outcome && <Text accessibilityLiveRegion="polite" style={ui.body}>
      {outcome.status === 'confirmed'
        ? 'Запись подтверждена в журнале MyDoc. Номер визита: ' + outcome.appointmentId
        : messages[outcome.status]}
    </Text>}
    {localError && <Text accessibilityRole="alert" style={ui.body}>
      Не удалось подготовить запрос на устройстве. Попробуйте ещё раз.
    </Text>}
    {pending && <Text accessibilityLiveRegion="polite" style={ui.muted}>Проверяем запись в MyDoc…</Text>}
    {canSend && <Action label="Подтвердить запись" variant="primary" disabled={pending}
      onPress={() => void act('confirm')} />}
    {outcome?.status === 'price_changed' && onRefreshQuote && <Action label="Обновить цену" onPress={() => {
      onRefreshQuote();
      attempt.current = undefined;
      setOutcome(undefined);
    }} />}
    {canCheck && <Action label="Проверить статус записи" disabled={pending} onPress={() => void act('reconcile')} />}
    {onChooseTime && (outcome?.status === 'cancelled' || outcome?.status === 'conflict') &&
      <Action label="Выбрать время заново" disabled={pending} onPress={onChooseTime} />}
    {onOpenVisits && outcome?.status === 'confirmed' && <Action label="Открыть мои визиты" onPress={onOpenVisits} />}
    {onOpenVisit && outcome?.status === 'confirmed' && <Action label="Открыть визит" onPress={() => onOpenVisit(outcome.appointmentId)} />}
  </>;
}
