import Dexie from 'dexie';
import { useSyncExternalStore } from 'react';

/**
 * People who use this phone. Each profile has its own database, so workouts, body log, program,
 * settings and coach never mix. The list lives in localStorage; the first profile keeps the
 * original database name so nothing moves for the person who was already using the app.
 * There are always at least four people (PEOPLE), so everyone sharing the link can pick a name.
 */
export interface Profile { id: string; name: string }

const LIST = 'wc-profiles';
const ACTIVE = 'wc-active-profile';
const FIRST: Profile = { id: 'main', name: 'Me' };
export const PEOPLE = 4;
const store = typeof localStorage === 'undefined' ? undefined : localStorage;

export const dbName = (id: string) => (id === FIRST.id ? 'workout-coach' : `workout-coach-${id}`);

let cache: Profile[] | undefined;
export function listProfiles(): Profile[] {
  if (cache) return cache;
  try {
    const raw = JSON.parse(store?.getItem(LIST) ?? 'null') as Profile[] | null;
    cache = Array.isArray(raw) && raw.length ? raw : [FIRST];
  } catch {
    cache = [FIRST];
  }
  if (cache.length < PEOPLE) {
    const list = [...cache];
    for (let n = 2; list.length < PEOPLE; n++) {
      if (!list.some((p) => p.id === `p${n}`)) list.push({ id: `p${n}`, name: `Person ${list.length + 1}` });
    }
    cache = list;
    store?.setItem(LIST, JSON.stringify(list));
  }
  return cache;
}

export function activeProfile(): Profile {
  const all = listProfiles();
  return all.find((p) => p.id === store?.getItem(ACTIVE)) ?? all[0];
}

const listeners = new Set<() => void>();
function save(list: Profile[]) {
  cache = list;
  store?.setItem(LIST, JSON.stringify(list));
  listeners.forEach((l) => l());
}

export function useProfiles(): Profile[] {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, listProfiles);
}

const clean = (name: string) => name.trim().slice(0, 20);

export function renameProfile(id: string, name: string) {
  if (!clean(name)) return;
  save(listProfiles().map((p) => (p.id === id ? { ...p, name: clean(name) } : p)));
}

/** Opens another person's data. The page reloads so every screen reads the new database. */
export function switchProfile(id: string) {
  store?.setItem(ACTIVE, id);
  location.reload();
}

/** Erases one person's workouts, body log, program and settings. Their name stays. */
export async function clearProfile(id: string) {
  if (id === activeProfile().id) {
    const { db } = await import('./db/db');
    db.close();
    await Dexie.delete(dbName(id));
    location.reload();
    return;
  }
  await Dexie.delete(dbName(id));
}
