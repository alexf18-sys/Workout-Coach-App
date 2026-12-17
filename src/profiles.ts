import Dexie from 'dexie';
import { useSyncExternalStore } from 'react';

/**
 * People who use this phone. Each profile has its own database, so workouts, body log, program,
 * settings and coach never mix. The list lives in localStorage; the first profile keeps the
 * original database name so nothing moves for the person who was already using the app.
 */
export interface Profile { id: string; name: string }

const LIST = 'wc-profiles';
const ACTIVE = 'wc-active-profile';
const FIRST: Profile = { id: 'main', name: 'Me' };
/** Most people one phone can hold. */
export const MAX_PEOPLE = 10;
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

export function addProfile(name: string): Profile | undefined {
  if (listProfiles().length >= MAX_PEOPLE) return undefined;
  const p = { id: crypto.randomUUID().slice(0, 8), name: clean(name) || `Person ${listProfiles().length + 1}` };
  save([...listProfiles(), p]);
  return p;
}

export function renameProfile(id: string, name: string) {
  if (!clean(name)) return;
  save(listProfiles().map((p) => (p.id === id ? { ...p, name: clean(name) } : p)));
}

/** Opens another person's data. The page reloads so every screen reads the new database. */
export function switchProfile(id: string) {
  store?.setItem(ACTIVE, id);
  location.reload();
}

/** Deletes a person and all their data. The last profile can't be deleted. */
export async function deleteProfile(id: string) {
  const all = listProfiles();
  if (all.length < 2) return;
  await Dexie.delete(dbName(id));
  save(all.filter((p) => p.id !== id));
  if (activeProfile().id === id || store?.getItem(ACTIVE) === id) switchProfile(listProfiles()[0].id);
}
