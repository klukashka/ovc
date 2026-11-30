export const preferenceKeys = {
  language: 'ovc.language',
  theme: 'ovc.theme',
  sidebar: 'ovc.sidebar',
  sidebarWidth: 'ovc.sidebarWidth',
  chatListWidth: 'ovc.chatListWidth',
} as const;

export type PreferenceKey = (typeof preferenceKeys)[keyof typeof preferenceKeys];

export interface PreferenceStore {
  read(key: PreferenceKey): string | null;
  write(key: PreferenceKey, value: string): void;
}

export function browserPreferenceStore(storage: Storage): PreferenceStore {
  const overlay = new Map<PreferenceKey, string>();
  const reported = new Set<string>();
  return {
    read: (key): string | null => overlay.get(key) ?? storage.getItem(key),
    write: (key, value): void => {
      try {
        storage.setItem(key, value);
        overlay.delete(key);
      } catch (error) {
        if (
          !(error instanceof DOMException) ||
          (error.name !== 'QuotaExceededError' && error.name !== 'SecurityError')
        ) {
          throw error;
        }
        overlay.set(key, value);
        if (!reported.has(error.name)) {
          reported.add(error.name);
          console.error('preference_write_refused', error.name);
        }
      }
    },
  };
}

export function browserPreferenceStoreOrMemory(): PreferenceStore {
  return availablePreferenceStore(() => window.localStorage);
}

export function availablePreferenceStore(readStorage: () => Storage): PreferenceStore {
  try {
    return browserPreferenceStore(readStorage());
  } catch (error) {
    if (error instanceof DOMException && error.name === 'SecurityError') {
      return memoryPreferenceStore();
    }
    throw error;
  }
}

export function memoryPreferenceStore(initial: Partial<Record<PreferenceKey, string>> = {}): PreferenceStore {
  const values = new Map<PreferenceKey, string>(Object.entries(initial) as [PreferenceKey, string][]);
  return {
    read: (key): string | null => values.get(key) ?? null,
    write: (key, value): void => {
      values.set(key, value);
    },
  };
}
