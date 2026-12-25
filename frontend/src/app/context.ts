import {
  type RefObject,
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useReducer,
  useState,
  useSyncExternalStore,
} from 'react';

import type { PreferenceStore } from '../lib/preferences/store.ts';
import {
  type ThemePreference,
  applyThemePreference,
  darkSchemeQuery,
  storedThemePreference,
} from './accountPreferences.ts';
import type { ElementWidth } from '../components/frame/panelWidths.ts';
export type { ElementWidth } from '../components/frame/panelWidths.ts';

export const PreferencesContext = createContext<PreferenceStore | null>(null);

export function usePreferences(): PreferenceStore {
  const store = useContext(PreferencesContext);
  if (store === null) {
    throw new Error('PreferencesContext is not provided');
  }
  return store;
}

export interface MediaQuerySource {
  readonly subscribe: (onChange: () => void) => () => void;
  readonly snapshot: () => boolean;
}

export type MediaQueries = (query: string) => MediaQuerySource;

const mediaQuerySources = new Map<string, MediaQuerySource>();

export function windowMediaQueries(query: string): MediaQuerySource {
  const existing = mediaQuerySources.get(query);
  if (existing !== undefined) {
    return existing;
  }
  const list = window.matchMedia(query);
  const source: MediaQuerySource = {
    subscribe: (onChange) => {
      list.addEventListener('change', onChange);
      return (): void => {
        list.removeEventListener('change', onChange);
      };
    },
    snapshot: () => list.matches,
  };
  mediaQuerySources.set(query, source);
  return source;
}

export function fixedMediaQueries(matching: readonly string[]): MediaQueries {
  return (query) => ({
    subscribe: () => (): void => undefined,
    snapshot: () => matching.includes(query),
  });
}

export const MediaQueriesContext = createContext<MediaQueries>(windowMediaQueries);

export function useMediaQuery(query: string): boolean {
  const source = useContext(MediaQueriesContext)(query);
  return useSyncExternalStore(source.subscribe, source.snapshot);
}

export function useThemeChoice(): readonly [ThemePreference, (theme: ThemePreference) => void] {
  const preferences = usePreferences();
  const prefersDark = useMediaQuery(darkSchemeQuery);
  const [chosen, setChosen] = useState<ThemePreference>(() => storedThemePreference(preferences));

  function choose(theme: ThemePreference): void {
    applyThemePreference(theme, preferences, document.documentElement, prefersDark);
    setChosen(theme);
  }

  return [chosen, choose];
}

export const wideLayoutQuery = '(min-width: 1024px)';
export const savedSidebarLayoutQuery = '(min-width: 1280px)';
export const phoneLayoutQuery = '(max-width: 767px)';

export interface ElementWidthSource {
  readonly subscribe: (onChange: () => void) => () => void;
  readonly snapshot: () => ElementWidth;
  readonly observe: (element: HTMLElement) => () => void;
}

export type ElementWidths = () => ElementWidthSource;

export function observedElementWidths(): ElementWidthSource {
  let width: ElementWidth = 'unmeasured';
  const listeners = new Set<() => void>();
  const update = (next: number): void => {
    if (width === next) return;
    width = next;
    for (const listener of listeners) listener();
  };
  return {
    snapshot: (): ElementWidth => width,
    subscribe: (onChange): (() => void) => {
      listeners.add(onChange);
      return (): void => {
        listeners.delete(onChange);
      };
    },
    observe: (element): (() => void) => {
      const style = getComputedStyle(element);
      update(element.clientWidth - parseFloat(style.paddingLeft || '0') - parseFloat(style.paddingRight || '0'));
      const observer =
        typeof ResizeObserver === 'undefined'
          ? null
          : new ResizeObserver((entries): void => {
              const entry = entries[0];
              if (entry !== undefined) update(entry.contentRect.width);
            });
      observer?.observe(element);
      return (): void => {
        observer?.disconnect();
      };
    },
  };
}

export function fixedElementWidths(width: number): ElementWidths {
  return (): ElementWidthSource => ({
    snapshot: (): ElementWidth => width,
    subscribe: (): (() => void) => (): void => undefined,
    observe: (): (() => void) => (): void => undefined,
  });
}

export const ElementWidthsContext = createContext<ElementWidths>(observedElementWidths);

export function useObservedElementWidth(element: RefObject<HTMLElement | null>): ElementWidthSource {
  const factory = useContext(ElementWidthsContext);
  const source = useMemo((): ElementWidthSource => factory(), [factory]);
  const [, rerender] = useReducer((count: number): number => count + 1, 0);
  useLayoutEffect((): (() => void) | undefined => {
    if (element.current === null) return undefined;
    const stopRerendering = source.subscribe(rerender);
    const stopObserving = source.observe(element.current);
    stopRerendering();
    return stopObserving;
  }, [element, source]);
  return source;
}

export function useElementWidth(
  source: ElementWidthSource,
  select?: (width: ElementWidth) => ElementWidth,
): ElementWidth {
  const snapshot = useCallback((): ElementWidth => {
    const width = source.snapshot();
    return select === undefined ? width : select(width);
  }, [source, select]);
  return useSyncExternalStore(source.subscribe, snapshot);
}
