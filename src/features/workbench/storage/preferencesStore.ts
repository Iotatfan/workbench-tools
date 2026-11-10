import { useSyncExternalStore } from 'react';
import type { LocalPreferences } from '../types';

export const STORAGE_KEY = 'workbench.preferences.v1';

export const defaults = (): LocalPreferences => ({
  schemaVersion: 1,
  favoriteIds: [],
  recent: [],
  preferences: { view: 'grid', sort: 'name', launchModeByToolId: {} },
});

export function parsePreferences(raw: string): LocalPreferences {
  const p = JSON.parse(raw);

  if (
    p?.schemaVersion !== 1 ||
    !Array.isArray(p.favoriteIds) ||
    !p.favoriteIds.every((v: unknown) => typeof v === 'string') ||
    !Array.isArray(p.recent) ||
    !p.recent.every(
      (r: { toolId: unknown; openedAt: string }) =>
        r &&
        typeof r.toolId === 'string' &&
        typeof r.openedAt === 'string' &&
        !Number.isNaN(Date.parse(r.openedAt)),
    ) ||
    !['grid', 'list'].includes(p.preferences?.view) ||
    !['name', 'recent'].includes(p.preferences?.sort) ||
    !p.preferences?.launchModeByToolId ||
    typeof p.preferences.launchModeByToolId !== 'object' ||
    Array.isArray(p.preferences.launchModeByToolId) ||
    !Object.values(p.preferences.launchModeByToolId).every(
      (v) => v === 'embedded' || v === 'external',
    )
  ) {
    throw new Error('Unsupported or invalid preferences.');
  }

  return { ...p, recent: p.recent.slice(0, 30) };
}

export function createPreferencesStore(
  storage: () => Storage = () => window.localStorage,
) {
  let value = defaults();
  let warning = '';
  let writable = true;
  const listeners = new Set<() => void>();
  let snapshot = { value, warning };

  const emit = () => {
    snapshot = { value, warning };
    listeners.forEach((fn) => fn());
  };

  const fail = () => {
    writable = false;
    warning =
      'Preferences are kept in memory for this tab. Browser storage is unavailable or contains unsupported data; existing saved data has been preserved.';
  };

  try {
    const raw = storage().getItem(STORAGE_KEY);
    if (raw !== null) {
      value = parsePreferences(raw);
    }
  } catch {
    fail();
  }

  emit();

  return {
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },

    getSnapshot: () => snapshot,

    update(change: (p: LocalPreferences) => LocalPreferences) {
      value = change(value);
      if (writable) {
        try {
          storage().setItem(STORAGE_KEY, JSON.stringify(value));
        } catch {
          fail();
        }
      }
      emit();
    },

    sync(raw: string | null) {
      try {
        value = raw === null ? defaults() : parsePreferences(raw);
        writable = true;
        warning = '';
      } catch {
        fail();
      }
      emit();
    },
  };
}

export const preferencesStore = createPreferencesStore();

window.addEventListener('storage', (e) => {
  if (e.key === STORAGE_KEY || e.key === null) {
    preferencesStore.sync(e.newValue);
  }
});

export const usePreferences = () =>
  useSyncExternalStore(
    preferencesStore.subscribe,
    preferencesStore.getSnapshot,
  );
