import { describe, expect, it } from 'vitest';
import {
  createPreferencesStore,
  defaults,
  parsePreferences,
  STORAGE_KEY,
} from './preferencesStore';
function memoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      data.set(k, v);
    },
    removeItem: (k: string) => {
      data.delete(k);
    },
    clear: () => data.clear(),
    key: () => null,
    length: 0,
  } satisfies Storage;
}
describe('local preferences resilience', () => {
  it.each([
    '{',
    JSON.stringify({ ...defaults(), schemaVersion: 2 }),
    JSON.stringify({ ...defaults(), recent: [null] }),
  ])('preserves invalid state %s', (raw) => {
    const storage = memoryStorage();
    storage.setItem(STORAGE_KEY, raw);
    const store = createPreferencesStore(() => storage);
    store.update((p) => ({ ...p, favoriteIds: ['missing-server-id'] }));
    expect(storage.getItem(STORAGE_KEY)).toBe(raw);
    expect(store.getSnapshot().warning).toContain('memory');
    expect(store.getSnapshot().value.favoriteIds).toEqual([
      'missing-server-id',
    ]);
  });
  it('handles denied storage', () => {
    const store = createPreferencesStore(() => {
      throw new Error('Denied');
    });
    expect(store.getSnapshot().warning).toBeTruthy();
  });
  it('keeps memory state when writes exceed quota', () => {
    const storage = memoryStorage();
    storage.setItem = () => {
      throw new Error('Quota');
    };
    const store = createPreferencesStore(() => storage);
    store.update((p) => ({ ...p, favoriteIds: ['tool-1'] }));
    expect(store.getSnapshot().value.favoriteIds).toEqual(['tool-1']);
    expect(store.getSnapshot().warning).toBeTruthy();
  });
  it('accepts last-writer tab synchronization and limits recents', () => {
    const store = createPreferencesStore(() => memoryStorage());
    const next = { ...defaults(), favoriteIds: ['restorable-id'] };
    store.sync(JSON.stringify(next));
    expect(store.getSnapshot().value.favoriteIds).toEqual(['restorable-id']);
    expect(
      parsePreferences(
        JSON.stringify({
          ...next,
          recent: Array.from({ length: 40 }, (_, i) => ({
            toolId: String(i),
            openedAt: '2026-11-09T03:00:00Z',
          })),
        }),
      ).recent,
    ).toHaveLength(30);
  });
});
