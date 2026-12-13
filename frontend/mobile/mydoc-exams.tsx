import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { fetch } from 'expo/fetch';
import { EmptyStateView } from './src/components/ui';
import { ui } from './ui';

type Exam = { id: number; branchId: number; createdAt: number };
type State = { kind: 'loading' | 'unavailable' | 'error' } | { kind: 'ready'; exams: Exam[] };
const server = process.env.EXPO_PUBLIC_CATALOG_URL?.replace(/\/+$/, '');

export function MyDocExams({ code, branchId }: { code: string; branchId: number }) {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [attempt, retry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
      setState({ kind: 'error' });
    }, 20_000);
    setState({ kind: 'loading' });
    void fetch(server + '/api/booking/test-visit/exams', {
      headers: { Authorization: 'Bearer ' + code }, redirect: 'error', signal: controller.signal,
    }).then(async (response) => {
      if (controller.signal.aborted) return;
      if ([401, 403, 404].includes(response.status)) {
        setState({ kind: 'unavailable' });
        return;
      }
      if (!response.ok) throw new Error();
      const body = await response.json();
      const exams: Exam[] = body.exams;
      if (!Array.isArray(exams) || exams.some((exam) => exam?.branchId !== branchId ||
        !Number.isSafeInteger(exam.id) || exam.id <= 0 ||
        !Number.isSafeInteger(exam.createdAt) || exam.createdAt <= 0 ||
        !Number.isFinite(new Date(exam.createdAt * 1000).getTime()))) throw new Error();
      if (!controller.signal.aborted) setState({ kind: 'ready', exams });
    }).catch(() => {
      if (!controller.signal.aborted) setState({ kind: 'error' });
    }).finally(() => clearTimeout(timer));
    return () => { clearTimeout(timer); controller.abort(); };
  }, [code, branchId, attempt]);

  if (state.kind === 'loading') return <Text style={ui.muted}>Загружаем готовые осмотры…</Text>;
  if (state.kind === 'unavailable') return <EmptyStateView compact icon="document-text-outline" title="Данные осмотров пока недоступны." />;
  if (state.kind === 'error') return <EmptyStateView compact alert icon="alert-circle-outline" title="Не удалось загрузить осмотры."
    actionLabel="Повторить" onAction={() => retry((value) => value + 1)} />;
  if (state.kind !== 'ready') return null;
  if (state.exams.length === 0) return <EmptyStateView compact icon="document-text-outline" title="Готовых осмотров пока нет." />;
  const date = new Intl.DateTimeFormat('ru-KZ', { timeZone: 'Asia/Almaty', dateStyle: 'medium' });
  return <>{state.exams.map((exam) => <View key={exam.id} style={ui.card}>
    <Text style={ui.heading}>Осмотр №{exam.id}</Text>
    <Text style={ui.body}>{date.format(exam.createdAt * 1000)} · MyDoc</Text>
  </View>)}</>;
}
