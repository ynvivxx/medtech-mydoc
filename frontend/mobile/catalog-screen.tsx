import { useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { fetch } from 'expo/fetch';
import { Action, LinkCard, Page, ui } from './ui';

export type CatalogBranch = { id: number; name: string };
type Item = CatalogBranch & { branchId?: unknown };
type LoadState =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'ready'; items: Item[] };

const serverUrl = process.env.EXPO_PUBLIC_CATALOG_URL?.replace(/\/+$/, '');

function isNamedItem(value: unknown): value is Item {
  if (value === null || typeof value !== 'object') return false;
  const item = value as Record<string, unknown>;
  return typeof item.id === 'number' && Number.isSafeInteger(item.id) && item.id > 0 &&
    typeof item.name === 'string' && item.name.trim().length > 0;
}

function useCatalog(path: string, field: 'branches' | 'services', branchId?: number) {
  const [state, setState] = useState<LoadState>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!serverUrl) return;
    const controller = new AbortController();
    let active = true;
    const timeout = setTimeout(() => controller.abort(), 20_000);

    async function load() {
      try {
        const response = await fetch(serverUrl + path, { signal: controller.signal });
        if (!response.ok) throw new Error('Каталог недоступен');
        const payload = await response.json();
        const items: unknown = payload?.[field];
        if (!Array.isArray(items) || !items.every(isNamedItem) ||
            (branchId !== undefined && items.some((item) => item.branchId !== branchId))) {
          throw new Error('Каталог вернул неверные данные');
        }
        if (active) setState({ kind: 'ready', items });
      } catch {
        if (active) setState({ kind: 'error' });
      } finally {
        clearTimeout(timeout);
      }
    }
    void load();
    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [path, field, branchId, attempt]);

  return {
    state,
    retry: () => {
      setState({ kind: 'loading' });
      setAttempt((value) => value + 1);
    },
  };
}

function Loading() {
  return (
    <View style={ui.card} accessibilityLiveRegion="polite">
      <ActivityIndicator accessibilityLabel="Загрузка каталога" />
      <Text style={ui.muted}>Загружаем данные из MyDoc…</Text>
    </View>
  );
}

function CatalogError({ retry }: { retry: () => void }) {
  return (
    <View style={ui.card} accessibilityLiveRegion="polite">
      <Text style={ui.body}>Не удалось загрузить каталог MyDoc.</Text>
      <Text style={ui.muted}>Проверьте соединение и попробуйте ещё раз.</Text>
      <Action label="Повторить" onPress={retry} />
    </View>
  );
}

export function CatalogScreen({ onBack, onBranch }: {
  onBack: () => void;
  onBranch: (branch: CatalogBranch) => void;
}) {
  const { state, retry } = useCatalog('/api/branches', 'branches');

  if (!serverUrl) {
    return (
      <Page title="Каталог услуг" badge="Данные MyDoc" onBack={onBack}>
        <Text style={ui.body}>Сервер каталога не настроен в этой сборке.</Text>
      </Page>
    );
  }

  return (
    <Page title="Каталог услуг" badge="Данные MyDoc" subtitle="Выберите филиал." onBack={onBack}>
      {state.kind === 'loading' && <Loading />}
      {state.kind === 'error' && <CatalogError retry={retry} />}
      {state.kind === 'ready' && (state.items.length ? (
        state.items.map((item) => (
          <LinkCard key={item.id} title={item.name} description="Посмотреть услуги" onPress={() => onBranch(item)} />
        ))
      ) : <Text style={ui.body}>MyDoc не вернул доступных филиалов.</Text>)}
    </Page>
  );
}

export function CatalogServices({ branch, onBack }: { branch: CatalogBranch; onBack: () => void }) {
  const { state, retry } = useCatalog('/api/branches/' + branch.id + '/services', 'services', branch.id);
  return (
    <Page title="Услуги филиала" badge="Данные MyDoc" subtitle={branch.name} onBack={onBack}>
      <Text style={ui.muted}>Справочник услуг. Онлайн-запись из каталога пока недоступна.</Text>
      {state.kind === 'loading' && <Loading />}
      {state.kind === 'error' && <CatalogError retry={retry} />}
      {state.kind === 'ready' && (state.items.length ? (
        state.items.map((item) => (
          <View style={ui.card} key={item.id}><Text style={ui.body}>{item.name}</Text></View>
        ))
      ) : <Text style={ui.body}>В этом филиале пока нет услуг в каталоге.</Text>)}
    </Page>
  );
}
