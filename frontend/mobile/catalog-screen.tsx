import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { fetch } from 'expo/fetch';
import { colors, radius, spacing } from './theme';
import { Action, Page, PageHeader, ui } from './ui';

export type CatalogBranch = { id: number; name: string };
type Item = CatalogBranch & { branchId?: unknown };
type WindowItem = Item & { startSeconds: number; endSeconds: number };
type Availability = { day: string | null; duration: number | null; dates: string[]; windows: WindowItem[] };
type Snapshot = { items: Item[]; readAt: number };
type Failure = 'network' | 'upstream' | 'unavailable' | 'invalid';
type LoadState =
  | { kind: 'loading'; slow?: boolean }
  | { kind: Failure }
  | { kind: 'ready'; items: Item[]; availability?: Availability };

const serverUrl = process.env.EXPO_PUBLIC_CATALOG_URL?.replace(/\/+$/, '');

const snapshots = new Map<string, Snapshot>();
const snapshotLifetime = 5 * 60_000;

function lastCatalog(path: string) {
  const snapshot = snapshots.get(path);
  if (snapshot && Date.now() - snapshot.readAt < snapshotLifetime) return snapshot;
  snapshots.delete(path);
  return undefined;
}

function isNamedItem(value: unknown): value is Item {
  if (value === null || typeof value !== 'object') return false;
  const item = value as Record<string, unknown>;
  return typeof item.id === 'number' && Number.isSafeInteger(item.id) && item.id > 0 &&
    typeof item.name === 'string' && item.name.trim().length > 0;
}

function availabilityItems(value: unknown, branchId?: number, serviceId?: number, staffId?: number): LoadState | null {
  if (!value || typeof value !== 'object') return null;
  const data = value as Record<string, unknown>;
  if (data.branchId !== branchId || data.serviceId !== serviceId || data.staffId !== staffId ||
      data.timeZone !== 'Asia/Almaty' || !Array.isArray(data.windows)) return null;
  const day = data.date;
  if (!(typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day)) &&
      !(day === null && data.windows.length === 0)) return null;
  const time = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
  if (!Array.isArray(data.availableDates) ||
      !data.availableDates.every((date) => typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date))) return null;
  const duration = data.durationSeconds;
  if (duration !== null && (typeof duration !== 'number' || !Number.isSafeInteger(duration) || duration <= 0)) return null;
  const items: WindowItem[] = [];
  for (const window of data.windows) {
    if (typeof window?.from !== 'string' || typeof window?.to !== 'string' ||
        !time.test(window.from) || !time.test(window.to) ||
        !Number.isSafeInteger(window.startSeconds) || !Number.isSafeInteger(window.endSeconds) ||
        window.startSeconds < 0 || window.endSeconds > 86_400 || window.endSeconds <= window.startSeconds) return null;
    items.push({ id: items.length + 1, name: window.from + '–' + window.to,
      startSeconds: window.startSeconds, endSeconds: window.endSeconds });
  }
  return { kind: 'ready', items, availability: { day, duration, dates: data.availableDates, windows: items } };
}

function useCatalog(
  path: string, field: 'branches' | 'services' | 'staff' | 'availability',
  branchId?: number, reusePrevious = true, serviceId?: number, staffId?: number,
) {
  const [state, setState] = useState<LoadState>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [previous, setPrevious] = useState(() => reusePrevious ? lastCatalog(path) : undefined);

  useEffect(() => {
    if (!serverUrl) return;
    const controller = new AbortController();
    let active = true;
    const slow = setTimeout(() => setState({ kind: 'loading', slow: true }), 4_000);
    const timeout = setTimeout(() => {
      setState({ kind: 'network' });
      controller.abort();
    }, 20_000);
    const publish = (next: LoadState) => {
      if (active && !controller.signal.aborted) setState(next);
    };

    async function load() {
      try {
        const response = await fetch(serverUrl + path, { signal: controller.signal });
        if (!response.ok) {
          if ([401, 403, 404].includes(response.status) && active && !controller.signal.aborted) {
            snapshots.delete(path);
            setPrevious(undefined);
            publish({ kind: 'unavailable' });
          } else {
            publish({ kind: 'upstream' });
          }
          return;
        }
        const payload = await response.json().catch(() => null);
        if (field === 'availability') {
          const result = availabilityItems(payload?.availability, branchId, serviceId, staffId);
          publish(result ?? { kind: 'invalid' });
          return;
        }
        const items: unknown = payload?.[field];
        if (!Array.isArray(items) || !items.every(isNamedItem) ||
            (branchId !== undefined && items.some((item) => item.branchId !== branchId))) {
          publish({ kind: 'invalid' });
          return;
        }
        if (active && !controller.signal.aborted) {
          if (reusePrevious) {
            const snapshot = { items, readAt: Date.now() };
            snapshots.set(path, snapshot);
            setPrevious(snapshot);
          }
          publish({ kind: 'ready', items });
        }
      } catch {
        publish({ kind: 'network' });
      } finally {
        clearTimeout(slow);
        clearTimeout(timeout);
      }
    }
    void load();
    return () => {
      active = false;
      clearTimeout(slow);
      clearTimeout(timeout);
      controller.abort();
    };
  }, [path, field, branchId, reusePrevious, serviceId, staffId, attempt]);

  return {
    state,
    displayed: state.kind === 'ready' ? state.items : previous?.items ?? [],
    previousReadAt: state.kind !== 'ready' && previous?.items.length ? previous.readAt : undefined,
    retry: () => {
      setPrevious(reusePrevious ? lastCatalog(path) : undefined);
      setState({ kind: 'loading' });
      setAttempt((value) => value + 1);
    },
  };
}

const problems = {
  network: ['Нет связи с сервером каталога', 'Проверьте подключение к сети и попробуйте ещё раз.'],
  upstream: ['MyDoc не ответил на запрос каталога', 'Попробуйте загрузить данные ещё раз.'],
  unavailable: ['Выбор больше недоступен', 'Вернитесь к предыдущему списку и обновите его.'],
  invalid: ['MyDoc вернул некорректный каталог', 'Попробуйте загрузить данные ещё раз.'],
} as const;

function CachedLabel({ readAt }: { readAt: number }) {
  return (
    <Text style={ui.muted}>
      Показаны последние загруженные данные. {new Date(readAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}
    </Text>
  );
}

function CatalogStatus({ state, retry, empty, previousReadAt }: {
  state: LoadState;
  retry: () => void;
  empty: string;
  previousReadAt?: number;
}) {
  if (!serverUrl) return <Text style={ui.body}>Сервер каталога не настроен в этой сборке.</Text>;
  if (state.kind === 'ready') {
    return state.items.length ? <Action label="Обновить список" variant="subtle" onPress={retry} /> : (
      <View style={styles.status}>
        <Text style={ui.body}>{empty}</Text>
        <Action label="Обновить список" variant="subtle" onPress={retry} />
      </View>
    );
  }
  if (state.kind === 'loading') {
    return (
      <View style={styles.status} accessibilityLiveRegion="polite">
        <ActivityIndicator color={colors.green} accessibilityLabel="Загрузка каталога" />
        {previousReadAt !== undefined && <CachedLabel readAt={previousReadAt} />}
        <Text style={ui.muted}>{state.slow ? 'Ответ занимает больше времени, чем обычно…' : 'Загружаем данные из MyDoc…'}</Text>
      </View>
    );
  }
  const [title, description] = problems[state.kind];
  return (
    <View style={styles.status} accessibilityLiveRegion="polite">
      <Text style={ui.heading}>{title}</Text>
      <Text style={ui.muted}>{description}</Text>
      {previousReadAt !== undefined && <CachedLabel readAt={previousReadAt} />}
      {state.kind !== 'unavailable' && <Action label="Повторить" onPress={retry} />}
    </View>
  );
}

export function CatalogScreen({ onBack, onBranch }: {
  onBack: () => void;
  onBranch: (branch: CatalogBranch) => void;
}) {
  const { state, displayed, previousReadAt, retry } = useCatalog('/api/branches', 'branches');

  return (
    <Page title="Выберите филиал" badge="Данные MyDoc" onBack={onBack}>
      <CatalogStatus state={state} retry={retry} previousReadAt={previousReadAt} empty="Нет доступных филиалов." />
      {displayed.length > 0 && (
        <View style={styles.group}>
          {displayed.map((item, index) => (
            <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={item.name}
              accessibilityHint="Открывает список услуг филиала" onPress={() => onBranch(item)}
              style={({ pressed }) => [styles.branch, index > 0 && styles.separator, pressed && ui.rowPressed]}>
              <Text style={[ui.body, styles.branchName]}>{item.name}</Text>
              <Text accessibilityElementsHidden importantForAccessibility="no" style={ui.buttonLabel}>›</Text>
            </Pressable>
          ))}
        </View>
      )}
    </Page>
  );
}

export function CatalogServices({ branch, online = false, onBack, onOnline, onService }: {
  branch: CatalogBranch;
  online?: boolean;
  onBack: () => void;
  onOnline: () => void;
  onService: (service: CatalogBranch) => void;
}) {
  const resource = online ? 'online-services' : 'services';
  const { state, displayed, previousReadAt, retry } = useCatalog('/api/branches/' + branch.id + '/' + resource, 'services', branch.id, !online);
  return (
    <FlatList
      style={ui.screen}
      contentContainerStyle={[ui.content, styles.list]}
      data={displayed}
      keyExtractor={(item) => String(item.id)}
      ListHeaderComponent={(
        <View style={styles.header}>
          <PageHeader title={online ? "Онлайн-доступность" : "Услуги филиала"} badge="Данные MyDoc" subtitle={branch.name} onBack={onBack} />
          <Text style={ui.muted}>{online
            ? 'Выберите услугу, чтобы посмотреть врачей и окна. Подтверждение записи недоступно.'
            : 'Общий справочник услуг филиала.'}</Text>
          {!online && state.kind === 'ready' && displayed.length > 0 &&
            <Action label="Проверить онлайн-доступность" variant="secondary" onPress={onOnline} />}
          {displayed.length > 0 && <Text style={ui.caption}>Всего услуг: {displayed.length}</Text>}
          <CatalogStatus state={state} retry={retry} previousReadAt={previousReadAt}
            empty={online ? "MyDoc не вернул доступных онлайн-услуг для этого филиала." : "В этом филиале нет услуг в каталоге."} />
        </View>
      )}
      renderItem={({ item, index }) => online ? (
        <ChoiceRow title={item.name} separated={index > 0} onPress={() => onService(item)} />
      ) : (
        <View style={[styles.service, index > 0 && styles.separator]}>
          <Text style={ui.body}>{item.name}</Text>
        </View>
      )}
    />
  );
}

function ChoiceRow({ title, separated, onPress }: { title: string; separated: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onPress}
      style={({ pressed }) => [styles.branch, styles.choiceSurface, separated && styles.separator, pressed && ui.rowPressed]}>
      <Text style={[ui.body, styles.branchName]}>{title}</Text>
      <Text accessibilityElementsHidden importantForAccessibility="no" style={ui.buttonLabel}>›</Text>
    </Pressable>
  );
}

function servicePath(branch: CatalogBranch, service: CatalogBranch) {
  return '/api/branches/' + branch.id + '/online-services/' + service.id + '/staff';
}

export function CatalogStaff({ branch, service, onBack, onStaff }: {
  branch: CatalogBranch;
  service: CatalogBranch;
  onBack: () => void;
  onStaff: (staff: CatalogBranch) => void;
}) {
  const { state, displayed, retry } = useCatalog(servicePath(branch, service), 'staff', branch.id, false);
  return (
    <Page title="Выберите врача" subtitle={branch.name + ' · ' + service.name} badge="Данные MyDoc" onBack={onBack}>
      <CatalogStatus state={state} retry={retry} empty="MyDoc не вернул доступных врачей для этой услуги." />
      {displayed.length > 0 && (
        <View style={styles.group}>
          {displayed.map((item, index) => (
            <ChoiceRow key={item.id} title={item.name} separated={index > 0} onPress={() => onStaff(item)} />
          ))}
        </View>
      )}
    </Page>
  );
}

type WindowSelection = { branch: CatalogBranch; service: CatalogBranch; staff: CatalogBranch };

function timeFits(availability: Availability | undefined, time: string) {
  if (!availability?.duration || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) return false;
  const [hours, minutes] = time.split(':').map(Number);
  const start = hours * 3600 + minutes * 60;
  return availability.windows.some(({ startSeconds, endSeconds }) =>
    start >= startSeconds && start + availability.duration! <= endSeconds);
}

export function CatalogWindows({ onBack, ...selection }: WindowSelection & { onBack: () => void }) {
  const [date, setDate] = useState<string>();
  return <WindowsForDay key={date ?? 'first'} {...selection} date={date} onDate={setDate} onBack={onBack} />;
}

function WindowsForDay({ branch, service, staff, date, onDate, onBack }: WindowSelection & {
  date?: string;
  onDate: (date: string) => void;
  onBack: () => void;
}) {
  const [time, setTime] = useState('');
  const [draft, setDraft] = useState<{ day: string; time: string }>();
  const windowPath = servicePath(branch, service) + '/' + staff.id + '/windows';
  const { state, displayed, retry } = useCatalog(windowPath + (date ? '?date=' + date : ''),
    'availability', branch.id, false, service.id, staff.id);
  const availability = state.kind === 'ready' ? state.availability : undefined;

  if (draft) return <BookingReview branch={branch} service={service} staff={staff} path={windowPath}
    day={draft.day} time={draft.time} onBack={() => setDraft(undefined)} />;

  return (
    <Page title="Свободные окна" subtitle={branch.name + ' · ' + service.name} badge="Данные MyDoc" onBack={onBack}>
      <Text style={ui.heading}>{staff.name}</Text>
      {!!availability?.dates.length && (
        <View style={ui.row}>
          {availability.dates.map((day) => <Action key={day} label={day.split('-').reverse().join('.')}
            selected={day === availability.day} onPress={() => { if (day !== availability.day) onDate(day); }} />)}
        </View>
      )}
      {availability?.day && <Text style={ui.body}>{availability.day.split('-').reverse().join('.')} · время клиники (UTC+5)</Text>}
      <CatalogStatus state={state} retry={retry} empty="MyDoc не вернул свободных окон для этого врача и услуги." />
      {displayed.length > 0 && (
        <View style={styles.group}>
          {displayed.map((item, index) => (
            <View key={item.id} style={[styles.service, index > 0 && styles.separator]}>
              <Text style={ui.body}>{item.name}</Text>
            </View>
          ))}
        </View>
      )}
      {availability?.day && displayed.length > 0 && (availability.duration ? (
        <>
          <Text style={ui.body}>Длительность приёма: {Math.floor(availability.duration / 60)} мин
            {availability.duration % 60 ? ' ' + availability.duration % 60 + ' сек' : ''}</Text>
          <Text style={ui.body}>Проверьте время начала (ЧЧ:ММ)</Text>
          <TextInput style={ui.input} accessibilityLabel="Время начала" placeholder="08:30"
            placeholderTextColor={colors.muted} value={time} maxLength={5} onChangeText={setTime} />
          {!!time && !timeFits(availability, time) &&
            <Text style={ui.muted}>Введите время в формате ЧЧ:ММ. Весь приём должен помещаться в одно окно.</Text>}
          <Action label="Проверить выбранное время" variant="primary" disabled={!timeFits(availability, time)} onPress={() => {
            if (availability.day && timeFits(availability, time)) setDraft({ day: availability.day, time });
          }} />
        </>
      ) : <Text style={ui.muted}>MyDoc не вернул длительность приёма. Проверка времени недоступна.</Text>)}
      <Text style={ui.muted}>Свободные окна могут измениться. Проверка времени не резервирует приём.</Text>
    </Page>
  );
}

function BookingReview({ branch, service, staff, path, day, time, onBack }: WindowSelection & {
  path: string;
  day: string;
  time: string;
  onBack: () => void;
}) {
  const { state, retry } = useCatalog(path + '?date=' + day, 'availability', branch.id, false, service.id, staff.id);
  const available = state.kind === 'ready' && state.availability?.day === day && timeFits(state.availability, time);

  return (
    <Page title="Проверка визита" subtitle={branch.name + ' · ' + service.name} badge="Данные MyDoc" onBack={onBack}>
      <Text style={ui.body}>{staff.name} · {day.split('-').reverse().join('.')}, {time} (UTC+5)</Text>
      {state.kind === 'ready' ? (
        <Text style={ui.body}>{available
          ? 'По последнему ответу MyDoc приём помещается в свободное окно.'
          : 'Приём больше не помещается в свободное окно. Вернитесь и выберите другое время.'}</Text>
      ) : <CatalogStatus state={state} retry={retry} empty="Нет данных о доступности." />}
      <Text style={ui.muted}>Визит не создан. Для отправки записи нужен подтверждённый вход пациента.</Text>
    </Page>
  );
}

const styles = StyleSheet.create({
  list: { gap: 0 },
  header: { gap: spacing.base, paddingBottom: spacing.lg },
  group: { backgroundColor: colors.surface, borderRadius: radius.md, borderCurve: 'continuous', overflow: 'hidden' },
  branch: {
    minHeight: 48, paddingHorizontal: spacing.md, paddingVertical: spacing.base,
    flexDirection: 'row', alignItems: 'center', gap: spacing.base,
  },
  branchName: { flex: 1 },
  choiceSurface: { backgroundColor: colors.surface },
  service: { backgroundColor: colors.surface, paddingHorizontal: spacing.md, paddingVertical: spacing.base },
  separator: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  status: { alignItems: 'flex-start', gap: spacing.sm, paddingVertical: spacing.sm },
});
