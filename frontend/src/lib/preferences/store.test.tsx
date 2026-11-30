import { describe, expect, test } from 'vitest';

import {
  type PreferenceKey,
  type PreferenceStore,
  browserPreferenceStoreOrMemory,
  memoryPreferenceStore,
  preferenceKeys,
} from './store.ts';

const keys = Object.values(preferenceKeys);
const jsdomStorageQuota = 5_000_000;
const fillerLength = jsdomStorageQuota - keys.reduce((total, key): number => total + key.length, 0);

const stores = [
  ['memory', (): PreferenceStore => memoryPreferenceStore()],
  ['browser', (): PreferenceStore => browserPreferenceStoreOrMemory()],
] as const;

function fillerFor(key: PreferenceKey): PreferenceKey {
  return key === preferenceKeys.language ? preferenceKeys.theme : preferenceKeys.language;
}

function fillStorageBeside(key: PreferenceKey): void {
  const storage = browserPreferenceStoreOrMemory();
  for (const each of keys) storage.write(each, '');
  storage.write(fillerFor(key), 'x'.repeat(fillerLength));
}

for (const [name, create] of stores) {
  describe(`${name} preference store`, (): void => {
    for (const key of keys) {
      test(`a missing ${key} reads as null`, (): void => {
        const store = create();

        const value = store.read(key);

        expect(value).toBeNull();
      });
    }
    for (const key of keys) {
      test(`a written ${key} value reads back`, (): void => {
        const store = create();

        store.write(key, '280');

        expect(store.read(key)).toBe('280');
      });
      test(`writing ${key} leaves the other keys unchanged`, (): void => {
        const store = create();
        for (const other of keys) store.write(other, 'before');

        store.write(key, 'after');

        for (const other of keys) expect(store.read(other)).toBe(other === key ? 'after' : 'before');
      });
    }
  });
}

describe('refused browser writes', (): void => {
  for (const key of keys) {
    test(`a write of ${key} that the full storage refuses reads back in this document, leaves the storage unchanged and throws nothing`, (): void => {
      fillStorageBeside(key);
      const store = browserPreferenceStoreOrMemory();

      store.write(key, '280');

      const storage = browserPreferenceStoreOrMemory();
      expect(store.read(key)).toBe('280');
      expect(storage.read(key)).toBe('');
      expect(storage.read(fillerFor(key))?.length).toBe(fillerLength);
    });
    test(`a later accepted write of ${key} replaces the refused value`, (): void => {
      fillStorageBeside(key);
      const store = browserPreferenceStoreOrMemory();
      store.write(key, '280');
      browserPreferenceStoreOrMemory().write(fillerFor(key), '');

      store.write(key, '300');

      expect(store.read(key)).toBe('300');
      expect(browserPreferenceStoreOrMemory().read(key)).toBe('300');
    });
  }
});
