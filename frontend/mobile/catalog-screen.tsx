import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { fetch } from 'expo/fetch';
import { colors, radius, spacing } from './theme';
import { Action, Icon, Page, PageHeader, ui, type IconName } from './ui';
import { EmptyStateView } from './src/components/ui';
import { BookingConfirmation } from './booking-confirmation';
import { MyDocCodeForm } from './mydoc-code-form';
import type { TestBooking, TestVisitSession } from './test-visit';
import { formatMyDocMoney, servicePriceLabel, type MyDocPrice } from './mydoc-price';

export type CatalogBranch = { id: number; name: string } & MyDocPrice;
type Item = CatalogBranch & { branchId?: unknown };
type WindowItem = Item & { startSeconds: number; endSeconds: number };
type Availability = { day: string | null; duration: number | null; dates: string[]; windows: WindowItem[]; cost?: number };
type Pagination = { page: number; totalPages: number; totalCount: number };
type Snapshot = { items: Item[]; readAt: number; pagination?: Pagination };
type Failure = 'network' | 'upstream' | 'unavailable' | 'invalid' | 'changed' | 'expired';
type LoadState =
  | { kind: 'loading'; slow?: boolean }
  | { kind: Failure }
  | { kind: 'ready'; items: Item[]; availability?: Availability; pagination?: Pagination };

const serverUrl = process.env.EXPO_PUBLIC_CATALOG_URL?.replace(/\/+$/, '');

const snapshots = new Map<string, Snapshot>();
const snapshotLifetime = 5 * 60_000;
const availabilityLifetime = 60_000;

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

function readPagination(value: unknown, page: number): Pagination | null {
  if (!value || typeof value !== 'object') return null;
  const { page: reportedPage, totalPages, totalCount } = value as Record<string, unknown>;
  if (reportedPage !== page || typeof totalPages !== 'number' || !Number.isSafeInteger(totalPages) ||
      typeof totalCount !== 'number' || !Number.isSafeInteger(totalCount) || totalCount < 0 ||
      (totalPages < page && !(page === 1 && totalPages === 0 && totalCount === 0))) return null;
  return { page, totalPages, totalCount };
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
  const cost = typeof data.cost === 'number' && formatMyDocMoney(data.cost) ? data.cost : undefined;
  return { kind: 'ready', items, availability: { day, duration, dates: data.availableDates, windows: items, cost } };
}

function useCatalog(
  path: string, field: 'branches' | 'services' | 'staff' | 'availability',
  branchId?: number, reusePrevious = true, serviceId?: number, staffId?: number,
  paged = false,
) {
  const [state, setState] = useState<LoadState>({ kind: 'loading' });
  const [request, setRequest] = useState({ page: 1, attempt: 0 });
  const [previous, setPrevious] = useState(() => reusePrevious ? lastCatalog(path) : undefined);
  const progress = useRef<Snapshot | undefined>(undefined);

  useEffect(() => {
    if (!previous) return;
    const expiresAt = previous.readAt + snapshotLifetime;
    function expire() {
      if (Date.now() < expiresAt) return;
      if (snapshots.get(path) === previous) snapshots.delete(path);
      setPrevious((current) => current === previous ? undefined : current);
    }
    const timer = setTimeout(expire, Math.max(0, expiresAt - Date.now()));
    const subscription = AppState.addEventListener('change', (status) => {
      if (status === 'active') expire();
    });
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, [path, previous]);

  useEffect(() => {
    if (field !== 'availability' || state.kind !== 'ready') return;
    const expiresAt = Date.now() + availabilityLifetime;
    function expire() {
      if (Date.now() < expiresAt) return;
      setState((current) => current === state ? { kind: 'expired' } : current);
    }
    const timer = setTimeout(expire, availabilityLifetime);
    const subscription = AppState.addEventListener('change', (status) => {
      if (status === 'active') expire();
    });
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, [field, state]);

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
    const clearProgress = () => {
      progress.current = undefined;
      snapshots.delete(path);
      setPrevious(undefined);
    };

    async function load() {
      try {
        const url = serverUrl + path + (paged ? '?page=' + request.page : '');
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) {
          if (!active || controller.signal.aborted) return;
          if ([401, 403, 404].includes(response.status)) {
            clearProgress();
            publish({ kind: 'unavailable' });
          } else if (paged && response.status === 409) {
            clearProgress();
            publish({ kind: 'changed' });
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
          const savedPage = request.page > 1 ? progress.current : undefined;
          const pagination = paged ? readPagination(payload?.pagination, request.page) : null;
          const combined = savedPage ? [...savedPage.items, ...items] : items;
          const unique = new Set(combined.map(({ id }) => id));
          const missingPagination = paged && !pagination &&
            (request.page > 1 || payload?.pagination !== undefined);
          const prior = savedPage?.pagination;
          const changedPagination = pagination && request.page > 1 &&
            (!prior || prior.page + 1 !== request.page ||
              prior.totalCount !== pagination.totalCount || prior.totalPages !== pagination.totalPages);
          const wrongCount = pagination && (pagination.page < pagination.totalPages
            ? items.length === 0 || combined.length >= pagination.totalCount
            : combined.length !== pagination.totalCount);
          if (unique.size !== combined.length || missingPagination || changedPagination || wrongCount) {
            clearProgress();
            publish({ kind: 'invalid' });
            return;
          }
          const result = { items: combined, pagination: pagination ?? undefined };
          const snapshot = { ...result, readAt: savedPage?.readAt ?? Date.now() };
          progress.current = snapshot;
          if (reusePrevious) {
            snapshots.set(path, snapshot);
            setPrevious(snapshot);
          }
          publish({ kind: 'ready', ...result });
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
  }, [path, field, branchId, reusePrevious, serviceId, staffId, request, paged]);

  const pagination = state.kind === 'ready' ? state.pagination : undefined;
  const nextPage = pagination && pagination.page < pagination.totalPages ? pagination.page + 1 : undefined;
  const retry = useCallback(() => {
    setPrevious(reusePrevious ? lastCatalog(path) : undefined);
    setState({ kind: 'loading' });
    setRequest(({ attempt }) => ({ page: 1, attempt: attempt + 1 }));
  }, [path, reusePrevious]);

  return {
    state,
    displayed: state.kind === 'ready' ? state.items : previous?.items ?? [],
    totalCount: state.kind === 'ready' ? state.pagination?.totalCount : previous?.pagination?.totalCount,
    previousReadAt: state.kind !== 'ready' && previous?.items.length ? previous.readAt : undefined,
    loadNext: nextPage
      ? () => {
        setState({ kind: 'loading' });
        setRequest(({ attempt }) => ({ page: nextPage, attempt }));
      }
      : undefined,
    retry,
  };
}

const problems = {
  network: ['Нет связи с сервером каталога', 'Проверьте подключение к сети и попробуйте ещё раз.'],
  upstream: ['MyDoc не ответил на запрос каталога', 'Попробуйте загрузить данные ещё раз.'],
  unavailable: ['Выбор больше недоступен', 'Вернитесь к предыдущему списку и обновите его.'],
  invalid: ['MyDoc вернул некорректный каталог', 'Попробуйте загрузить данные ещё раз.'],
  changed: ['Каталог изменился во время загрузки', 'Загрузите список заново.'],
  expired: ['Цена и свободные окна могли измениться', 'Обновите данные MyDoc перед подтверждением.'],
} as const;

function CachedLabel({ readAt }: { readAt: number }) {
  return (
    <Text style={ui.muted}>
      Показаны последние загруженные данные. {new Date(readAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}
    </Text>
  );
}

function CatalogStatus({ state, retry, empty, previousReadAt, emptyIcon = 'calendar-outline' }: {
  state: LoadState;
  retry: () => void;
  empty: string;
  previousReadAt?: number;
  emptyIcon?: IconName;
}) {
  if (!serverUrl) return <Text style={ui.body}>Сервер каталога не настроен в этой сборке.</Text>;
  if (state.kind === 'ready') {
    return state.items.length ? <Action label="Обновить список" variant="subtle" onPress={retry} /> : (
      <EmptyStateView compact icon={emptyIcon} title={empty} actionLabel="Обновить список" onAction={retry} />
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
    <View accessibilityLiveRegion="polite">
      <EmptyStateView compact alert icon={state.kind === 'network' ? 'cloud-offline-outline' :
        state.kind === 'expired' ? 'time-outline' : 'alert-circle-outline'} title={title} description={description}
        actionLabel={state.kind !== 'unavailable' ? 'Повторить' : undefined} onAction={retry} />
      {previousReadAt !== undefined && <CachedLabel readAt={previousReadAt} />}
    </View>
  );
}

export function CatalogScreen({ onBack, onBranch, forAvailability = false, bottomTabs, approvedBranchId }: {
  onBack: () => void;
  onBranch: (branch: CatalogBranch) => void;
  forAvailability?: boolean;
  bottomTabs?: boolean;
  approvedBranchId?: number;
}) {
  const { state, displayed, previousReadAt, retry } = useCatalog('/api/branches', 'branches');

  return (
    <Page title="Выберите филиал" badge="Данные MyDoc" onBack={onBack} bottomTabs={bottomTabs}>
      {forAvailability && bottomTabs && <Text style={ui.muted}>{approvedBranchId
        ? 'Код ограничен одной отправкой в согласованный филиал, к указанному врачу и на заданное время. Остальные окна доступны для просмотра.'
        : 'В этом кабинете можно посмотреть цены и свободные окна. Создание визита недоступно.'}</Text>}
      <CatalogStatus state={state} retry={retry} previousReadAt={previousReadAt} empty="Нет доступных филиалов." emptyIcon="business-outline" />
      {displayed.length > 0 && (
        <View style={styles.group}>
          {displayed.map((item, index) => (
            <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={item.name}
              accessibilityHint={item.id === approvedBranchId ? 'Филиал согласованной записи' :
                forAvailability ? 'Открывает услуги и свободное время' : 'Открывает список услуг филиала'}
              onPress={() => onBranch(item)}
              style={({ pressed }) => [styles.branch, index > 0 && styles.separator, pressed && ui.rowPressed]}>
              <Icon name="business-outline" size={18} color={colors.muted} />
              <View style={styles.branchName}>
                <Text style={ui.body}>{item.name}</Text>
                {item.id === approvedBranchId && <Text style={ui.caption}>Филиал согласованной записи</Text>}
              </View>
              <Text accessibilityElementsHidden importantForAccessibility="no" style={ui.buttonLabel}>›</Text>
            </Pressable>
          ))}
        </View>
      )}
    </Page>
  );
}

export function CatalogServices({ branch, online = false, onBack, onOnline, onService, bottomTabs, approvedServiceId }: {
  branch: CatalogBranch;
  online?: boolean;
  onBack: () => void;
  onOnline: () => void;
  onService: (service: CatalogBranch) => void;
  bottomTabs?: boolean;
  approvedServiceId?: number;
}) {
  const resource = online ? 'online-services' : 'services';
  const { state, displayed, totalCount, previousReadAt, retry, loadNext } = useCatalog(
    '/api/branches/' + branch.id + '/' + resource, 'services', branch.id, !online, undefined, undefined, !online,
  );
  return (
    <FlatList
      style={ui.screen}
      contentContainerStyle={[ui.content, styles.list, bottomTabs && { paddingBottom: 100 }]}
      data={displayed}
      keyExtractor={(item) => String(item.id)}
      ListHeaderComponent={(
        <View style={styles.header}>
          <PageHeader title={online ? "Онлайн-доступность" : "Услуги филиала"} badge="Данные MyDoc" subtitle={branch.name} onBack={onBack} />
          <Text style={ui.muted}>{online
            ? 'Выберите услугу, чтобы посмотреть врачей и свободные окна.'
            : 'Общий справочник услуг филиала.'}</Text>
          {!online && state.kind === 'ready' && displayed.length > 0 &&
            <Action label="Проверить онлайн-доступность" variant="secondary" onPress={onOnline} />}
          {displayed.length > 0 && <Text style={ui.caption}>Всего услуг: {totalCount ?? displayed.length}</Text>}
          {totalCount !== undefined && displayed.length > 0 &&
            <Text style={ui.muted}>Показано {displayed.length} из {totalCount}</Text>}
          <CatalogStatus state={state} retry={retry} previousReadAt={previousReadAt}
            empty={online ? "MyDoc не вернул доступных онлайн-услуг для этого филиала." : "В этом филиале нет услуг в каталоге."} />
        </View>
      )}
      renderItem={({ item, index }) => online ? (
        <ChoiceRow title={item.name} subtitle={servicePriceLabel(item)} mark={item.id === approvedServiceId ? 'Услуга согласованной записи' : undefined}
          icon="medkit-outline" separated={index > 0} onPress={() => onService(item)} />
      ) : (
        <View style={[styles.service, index > 0 && styles.separator]}>
          <Text style={ui.body}>{item.name}</Text>
          <Text style={ui.muted}>{servicePriceLabel(item)}</Text>
        </View>
      )}
      ListFooterComponent={loadNext ? (
        <View style={styles.footer}><Action label="Загрузить ещё услуги" onPress={loadNext} /></View>
      ) : undefined}
    />
  );
}

function ChoiceRow({ title, subtitle, mark, icon, separated, selected, onPress }: {
  title: string; subtitle?: string; mark?: string; icon: IconName; separated: boolean; selected?: boolean; onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityHint={mark}
      accessibilityState={selected === undefined ? undefined : { selected }} onPress={onPress}
      style={({ pressed }) => [styles.branch, styles.choiceSurface, separated && styles.separator, (pressed || selected) && ui.rowPressed]}>
      <Icon name={icon} size={18} color={colors.muted} />
      <View style={styles.branchName}>
        <Text style={ui.body}>{title}</Text>
        {subtitle && <Text style={ui.muted}>{subtitle}</Text>}
        {mark && <Text style={ui.caption}>{mark}</Text>}
      </View>
      <Text accessibilityElementsHidden importantForAccessibility="no" style={ui.buttonLabel}>{selected ? '✓' : '›'}</Text>
    </Pressable>
  );
}

function servicePath(branch: CatalogBranch, service: CatalogBranch) {
  return '/api/branches/' + branch.id + '/online-services/' + service.id + '/staff';
}

export function CatalogStaff({ branch, service, onBack, onStaff, bottomTabs, approvedStaffId }: {
  branch: CatalogBranch;
  service: CatalogBranch;
  onBack: () => void;
  onStaff: (staff: CatalogBranch) => void;
  bottomTabs?: boolean;
  approvedStaffId?: number;
}) {
  const { state, displayed, retry } = useCatalog(servicePath(branch, service), 'staff', branch.id, false);
  return (
    <Page title="Выберите врача" subtitle={branch.name + ' · ' + service.name} badge="Данные MyDoc" onBack={onBack} bottomTabs={bottomTabs}>
      <CatalogStatus state={state} retry={retry} empty="MyDoc не вернул доступных врачей для этой услуги." emptyIcon="person-outline" />
      {displayed.length > 0 && (
        <View style={styles.group}>
          {displayed.map((item, index) => (
            <ChoiceRow key={item.id} title={item.name} subtitle={formatMyDocMoney(item.cost) ?? 'Цена у врача не указана'}
              mark={item.id === approvedStaffId ? 'Врач согласованной записи' : undefined} icon="person-outline"
              separated={index > 0} onPress={() => onStaff(item)} />
          ))}
        </View>
      )}
    </Page>
  );
}

type VisitSelection = { branchId: number; serviceId: number; staffId: number; day: string; time: string };
type WindowSelection = {
  branch: CatalogBranch; service: CatalogBranch; staff: CatalogBranch; bookingSession?: string;
  testReceipt?: VisitSelection;
  testBooking?: TestBooking;
  testBookingCode?: string;
  onOpenTestVisit?: () => void;
  onBookingLogin?: (session: TestVisitSession) => void;
  onBookingConfirmed?: (appointmentId: number) => void;
  onOpenApprovedBooking?: () => void;
  onOpenVisits?: () => void;
  onOpenVisit?: (appointmentId: number) => void;
  bottomTabs?: boolean;
};
type ReviewSelection = { day: string; time: string };
export type BookingDraft = { date?: string; time: string };

function isTime(time: string) {
  return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time);
}

function timeFits(availability: Availability | undefined, time: string) {
  if (!availability?.duration || !isTime(time)) return false;
  const { duration, windows } = availability;
  const [hours, minutes] = time.split(':').map(Number);
  const start = hours * 3600 + minutes * 60;
  return windows.some(({ startSeconds, endSeconds }) => start >= startSeconds && start + duration <= endSeconds);
}

function firstBookableMinute(window: WindowItem, duration: number | null) {
  const minutes = Math.ceil(window.startSeconds / 60);
  if (!duration || minutes * 60 + duration > window.endSeconds) return;
  return String(Math.floor(minutes / 60)).padStart(2, '0') + ':' + String(minutes % 60).padStart(2, '0');
}

export function CatalogWindows({ onBack, onReview, review, draft, onDraftChange, ...selection }: WindowSelection & {
  onBack: () => void;
  onReview: (day: string, time: string) => void;
  review?: ReviewSelection;
  draft?: BookingDraft;
  onDraftChange?: (draft: BookingDraft) => void;
}) {
  const [localDraft, setLocalDraft] = useState<BookingDraft>({ time: '' });
  const { date, time } = draft ?? localDraft;
  const setDraft = onDraftChange ?? setLocalDraft;
  const [knownDates, setKnownDates] = useState<string[]>([]);
  return <WindowsForDay key={date ?? 'first'} {...selection} date={date} knownDates={knownDates}
    time={time} onTime={(next) => setDraft({ date, time: next })} onDates={setKnownDates}
    onDate={(next) => setDraft({ date: next, time: '' })} review={review} onReview={onReview} onBack={onBack} />;
}

function WindowsForDay({ branch, service, staff, bookingSession, testReceipt, onOpenTestVisit, testBooking, testBookingCode,
  onBookingLogin, onBookingConfirmed, onOpenApprovedBooking, onOpenVisits, onOpenVisit, bottomTabs,
  date, time, onTime, knownDates, onDates, onDate, onBack, onReview, review }: WindowSelection & {
  date?: string;
  time: string;
  onTime: (time: string) => void;
  knownDates: string[];
  onDates: (dates: string[]) => void;
  onDate: (date: string) => void;
  onBack: () => void;
  onReview: (day: string, time: string) => void;
  review?: ReviewSelection;
}) {
  const wasReviewing = useRef(false);
  const windowPath = servicePath(branch, service) + '/' + staff.id + '/windows';
  const { state: loadedState, displayed, retry } = useCatalog(windowPath + (date ? '?date=' + date : ''),
    'availability', branch.id, false, service.id, staff.id);
  const state = !review && wasReviewing.current ? { kind: 'loading' } as const : loadedState;
  const availability = state.kind === 'ready' ? state.availability : undefined;

  useEffect(() => {
    if (!review && wasReviewing.current) retry();
    wasReviewing.current = !!review;
  }, [review, retry]);

  useEffect(() => {
    if (availability?.dates.length) onDates(availability.dates);
  }, [availability, onDates]);

  const relatedVisit = testReceipt?.branchId === branch.id && testReceipt.serviceId === service.id &&
    testReceipt.staffId === staff.id ? testReceipt : undefined;
  const relatedBooking = testBooking?.branchId === branch.id && testBooking.serviceId === service.id &&
    testBooking.staffId === staff.id ? testBooking : undefined;
  if (review) return <BookingReview branch={branch} service={service} staff={staff} path={windowPath}
    bookingSession={bookingSession} signedIn={!!testReceipt} testReceipt={relatedVisit} onOpenTestVisit={onOpenTestVisit}
    testBooking={testBooking} testBookingCode={testBookingCode} onOpenVisits={onOpenVisits} onOpenVisit={onOpenVisit}
    onBookingLogin={onBookingLogin} onBookingConfirmed={onBookingConfirmed} onOpenApprovedBooking={onOpenApprovedBooking}
    day={review.day} time={review.time} onBack={onBack} bottomTabs={bottomTabs} />;

  const currentDay = date ?? availability?.day;
  const listedDates = availability?.dates.length ? availability.dates : knownDates;
  const choices = currentDay && !listedDates.includes(currentDay) ? [...listedDates, currentDay].sort() : listedDates;
  return (
    <Page title="Свободные окна" subtitle={branch.name + ' · ' + service.name} badge="Данные MyDoc" onBack={onBack} bottomTabs={bottomTabs}>
      <Text style={ui.heading}>{staff.name}</Text>
      {testReceipt && !bookingSession && <Text style={ui.muted}>{relatedBooking?.canSubmit
        ? 'Для этого кода подтверждение доступно только для указанного тестового времени.'
        : 'В этом кабинете можно проверить свободное время. Новая запись для этого выбора недоступна.'}</Text>}
      {state.kind === 'ready' && <Text style={ui.body}>{doctorPriceLabel(availability?.cost)}</Text>}
      {relatedVisit && onOpenTestVisit && <Action label="Открыть подтверждённый визит MyDoc" onPress={onOpenTestVisit} />}
      {relatedBooking && <>
        <Text style={ui.caption}>{relatedBooking.canSubmit ? 'Согласованное время тестовой записи' : 'Согласованное время для проверки статуса'}</Text>
        <Action label={'Выбрать ' + relatedBooking.day.split('-').reverse().join('.') + ', ' + relatedBooking.time}
          onPress={() => onReview(relatedBooking.day, relatedBooking.time)} />
      </>}
      {choices.length > 0 && (
        <ScrollView horizontal contentContainerStyle={styles.dates}
          keyboardShouldPersistTaps="handled" accessibilityLabel="Дни приёма">
          {choices.map((day) => <Action key={day} label={day.split('-').reverse().join('.')}
            selected={day === currentDay} onPress={() => { if (day !== currentDay) onDate(day); }} />)}
        </ScrollView>
      )}
      {availability?.day && <Text style={ui.body}>{availability.day.split('-').reverse().join('.')} · время клиники (UTC+5)</Text>}
      <CatalogStatus state={state} retry={retry} empty="MyDoc не вернул свободных окон для этого врача и услуги." />
      {availability && displayed.length > 0 && (
        <View style={styles.group}>
          {availability.windows.map((item, index) => {
            const start = firstBookableMinute(item, availability.duration);
            if (!start) return <View key={item.id} style={[styles.service, index > 0 && styles.separator]}>
              <Text style={ui.body}>{item.name}</Text>
            </View>;
            return <ChoiceRow key={item.id} title={item.name} subtitle={'Начало в ' + start} icon="time-outline"
              separated={index > 0} selected={time === start} onPress={() => onTime(start)} />;
          })}
        </View>
      )}
      {currentDay && (bookingSession || (availability?.duration && displayed.length > 0)) && (
        <>
          {!!availability?.duration && <Text style={ui.body}>Длительность приёма: {Math.floor(availability.duration / 60)} мин
            {availability.duration % 60 ? ' ' + availability.duration % 60 + ' сек' : ''}</Text>}
          <Text style={ui.body}>Время начала</Text>
          <TextInput style={ui.input} accessibilityLabel="Время начала" placeholder="08:30"
            placeholderTextColor={colors.muted} value={time} maxLength={5} onChangeText={onTime} />
          {!!time && (!isTime(time) || (!bookingSession && !timeFits(availability, time))) &&
            <Text style={ui.muted}>Введите время в формате ЧЧ:ММ. Весь приём должен помещаться в одно окно.</Text>}
          <Action label="Далее" variant="primary" disabled={!timeFits(availability, time)} onPress={() => {
            if (timeFits(availability, time)) onReview(currentDay, time);
          }} />
          {bookingSession && <Action label="Открыть прежнюю попытку" variant="subtle"
            disabled={!isTime(time)} onPress={() => onReview(currentDay, time)} />}
        </>
      )}
      {availability?.day && displayed.length > 0 && !availability.duration &&
        <Text style={ui.muted}>MyDoc не вернул длительность приёма. Проверка времени недоступна.</Text>}
      <Text style={ui.muted}>Свободные окна могут измениться. Проверка времени не резервирует приём.</Text>
    </Page>
  );
}

function BookingReview({ branch, service, staff, bookingSession, signedIn, testReceipt, onOpenTestVisit, testBooking, testBookingCode,
  onBookingLogin, onBookingConfirmed, onOpenApprovedBooking, onOpenVisits, onOpenVisit, bottomTabs,
  path, day, time, onBack }: WindowSelection & {
  path: string;
  day: string;
  time: string;
  signedIn: boolean;
  onBack: () => void;
}) {
  const [showCode, setShowCode] = useState(false);
  const { state, retry } = useCatalog(path + '?date=' + day, 'availability', branch.id, false, service.id, staff.id);
  const available = state.kind === 'ready' && state.availability?.day === day && timeFits(state.availability, time);
  const sameDoctor = testBooking?.branchId === branch.id && testBooking.serviceId === service.id && testBooking.staffId === staff.id;
  const control = sameDoctor && testBooking.day === day && testBooking.time === time ? testBooking : undefined;
  const confirmedAppointmentId = control?.status === 'confirmed' ? control.appointmentId : undefined;
  const selection = { branchId: branch.id, serviceId: service.id, staffId: staff.id, day, time,
    quotedCost: state.kind === 'ready' ? state.availability?.cost ?? null : null };

  return (
    <Page title="Детали записи" subtitle={branch.name + ' · ' + service.name}
      badge="MyDoc" onBack={onBack} bottomTabs={bottomTabs}>
      <Text style={ui.body}>{staff.name} · {day.split('-').reverse().join('.')}, {time} (UTC+5)</Text>
      {state.kind === 'ready' && <Text style={ui.body}>{doctorPriceLabel(state.availability?.cost)}</Text>}
      {!confirmedAppointmentId && (state.kind === 'ready' ? (
        <Text style={ui.body}>{available
          ? 'По последнему ответу MyDoc приём помещается в свободное окно.'
          : 'Приём больше не помещается в свободное окно. Вернитесь и выберите другое время.'}</Text>
      ) : <CatalogStatus state={state} retry={retry} empty="Нет данных о доступности." />)}
      {testReceipt?.day === day && testReceipt.time === time && onOpenTestVisit ?
        <Action label="Открыть подтверждённый визит MyDoc" onPress={onOpenTestVisit} /> :
        control && testBookingCode ? <>
          <Text style={ui.muted}>{control.canSubmit
            ? 'Отправка разрешена только для этого тестового визита.'
            : 'Для выбранного тестового визита доступна проверка статуса.'}</Text>
          <BookingConfirmation session={testBookingCode} available={available && control.canSubmit}
            confirmedAppointmentId={confirmedAppointmentId} onConfirmed={onBookingConfirmed}
            onRefreshQuote={retry} onChooseTime={onBack} onOpenVisits={onOpenVisits} onOpenVisit={onOpenVisit} selection={selection} />
        </> : bookingSession ? <BookingConfirmation session={bookingSession} available={available}
        onRefreshQuote={retry} onChooseTime={onBack} onOpenVisits={onOpenVisits} onOpenVisit={onOpenVisit} selection={selection} />
        : <>
          <Text style={ui.muted}>{available ? 'Время только проверено, запись ещё не создана.' : 'Запись ещё не создана.'}</Text>
          {testBooking && onOpenApprovedBooking ? <>
            <Text style={ui.muted}>Отправка недоступна для данного кода на выбранное время. Код действует только для согласованного тестового визита.</Text>
            <Action label={sameDoctor ? 'Открыть согласованное время' : 'К согласованной записи'}
              variant="primary" onPress={onOpenApprovedBooking} />
          </> : onBookingLogin ? <>
            <Text style={ui.muted}>Для отправки нужен отдельный код записи пациента.</Text>
            {showCode ? <MyDocCodeForm booking onLogin={onBookingLogin} />
              : <Action label={signedIn ? 'Ввести код записи' : 'Войти для записи'}
                variant="primary" onPress={() => setShowCode(true)} />}
          </> : <Text style={ui.muted}>Отправка записи в этой сессии недоступна.</Text>}
        </>}
    </Page>
  );
}

function doctorPriceLabel(cost: number | undefined) {
  const formatted = formatMyDocMoney(cost);
  return formatted ? 'Цена у врача: ' + formatted : 'Цена не указана';
}

const styles = StyleSheet.create({
  list: { gap: 0 },
  dates: { gap: spacing.sm, paddingBottom: spacing.sm },
  header: { gap: spacing.base, paddingBottom: spacing.lg },
  footer: { paddingTop: spacing.base },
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
