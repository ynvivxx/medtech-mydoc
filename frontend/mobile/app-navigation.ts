import { useEffect, useRef, useState } from 'react';
import { Alert, BackHandler, Platform } from 'react-native';

const draftWarning = 'Несохранённый протокол. Выйти без сохранения?';

function warnBeforeUnload(event: BeforeUnloadEvent) {
  event.preventDefault();
  event.returnValue = true;
}

type WebNavigation<T> = {
  session: string;
  frames: T[][];
  restoring?: number;
  nextAfterBack?: { depth: number; route: T };
};

function historySession() {
  return String(Date.now()) + ':' + Math.random();
}

export function useAppNavigation<T>(initialRoute: T) {
  const [routes, setRoutes] = useState([initialRoute]);
  const current = useRef(routes);
  const web = useRef<WebNavigation<T> | null>(null);
  const dirty = useRef(false);

  function update(next: T[]) {
    current.current = next;
    setRoutes(next);
  }

  function go(route: T) {
    const next = [...current.current, route];
    const browser = web.current;
    if (browser) {
      const depth = next.length - 1;
      browser.frames.splice(depth, browser.frames.length, next);
      // Keep route selections in memory, with only the position in browser history.
      window.history.pushState({ myDocSession: browser.session, depth }, '');
    }
    update(next);
  }

  function replace(route: T) {
    const depth = current.current.length - 1;
    const next = [...current.current.slice(0, depth), route];
    if (web.current) web.current.frames[depth] = next;
    update(next);
  }

  function setDraftDirty(value: boolean) {
    if (dirty.current === value) return;
    dirty.current = value;
    if (!web.current) return;
    if (value) window.addEventListener('beforeunload', warnBeforeUnload);
    else window.removeEventListener('beforeunload', warnBeforeUnload);
  }

  function leaveDraft(action: () => void) {
    const leave = () => { setDraftDirty(false); action(); };
    if (!dirty.current) {
      leave();
    } else if (web.current) {
      if (window.confirm(draftWarning)) leave();
    } else {
      Alert.alert('Несохранённый протокол', 'Выйти без сохранения?', [
        { text: 'Продолжить редактирование', style: 'cancel' },
        { text: 'Выйти', style: 'destructive', onPress: leave },
      ]);
    }
  }

  function back() {
    if (current.current.length < 2) return false;
    if (web.current) {
      window.history.back();
    } else if (dirty.current) {
      Alert.alert('Несохранённый протокол', 'Выйти без сохранения?', [
        { text: 'Продолжить редактирование', style: 'cancel' },
        {
          text: 'Выйти без сохранения', style: 'destructive', onPress: () => {
            dirty.current = false;
            update(current.current.slice(0, -1));
          },
        },
      ]);
    } else {
      update(current.current.slice(0, -1));
    }
    return true;
  }

  function finishFlow(source: T, anchorDepth: number, result: T) {
    if (current.current.at(-1) !== source) return false;
    const browser = web.current;
    if (browser) {
      if (browser.nextAfterBack) return false;
      browser.nextAfterBack = { depth: anchorDepth, route: result };
      window.history.go(anchorDepth - (current.current.length - 1));
    } else {
      update([...current.current.slice(0, anchorDepth + 1), result]);
    }
    return true;
  }

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', back);
    if (Platform.OS !== 'web' || typeof window === 'undefined') {
      return () => subscription.remove();
    }

    const browser: WebNavigation<T> = { session: historySession(), frames: [current.current] };
    web.current = browser;
    window.history.replaceState({ ...window.history.state, myDocSession: browser.session, depth: 0 }, '');

    function onPop(event: PopStateEvent) {
      const depth = event.state?.depth;
      if (event.state?.myDocSession !== browser.session) {
        if (typeof event.state?.myDocSession === 'string' && current.current.length === 1) {
          // Anchor new navigation at the current root after crossing a previous session's history.
          window.history.replaceState({ ...event.state, myDocSession: browser.session, depth: 0 }, '');
        }
        return;
      }
      if (typeof depth !== 'number') return;
      const entry = browser.frames[depth];
      if (!entry) return;
      if (browser.restoring === depth) {
        browser.restoring = undefined;
        return;
      }
      if (dirty.current && !window.confirm(draftWarning)) {
        const currentDepth = current.current.length - 1;
        browser.restoring = currentDepth;
        window.history.go(currentDepth - depth);
        return;
      }
      setDraftDirty(false);
      update(entry);
      if (browser.nextAfterBack?.depth === depth) {
        const { route } = browser.nextAfterBack;
        browser.nextAfterBack = undefined;
        go(route);
      }
    }

    window.addEventListener('popstate', onPop);
    return () => {
      subscription.remove();
      web.current = null;
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('beforeunload', warnBeforeUnload);
    };
  }, []);

  function reset(route: T) {
    const next = [route];
    if (web.current) {
      web.current.session = historySession();
      web.current.frames = [next];
      web.current.restoring = undefined;
      web.current.nextAfterBack = undefined;
      window.history.replaceState({ ...window.history.state, myDocSession: web.current.session, depth: 0 }, '');
    }
    setDraftDirty(false);
    update(next);
  }

  return { routes, go, replace, reset, back, finishFlow, setDraftDirty, leaveDraft };
}
