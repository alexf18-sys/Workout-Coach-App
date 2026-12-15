import { type CoachDB, SINGLETON } from './db';
import { DEFAULT_SETTINGS } from './seed';
import type { Day, Settings } from './types';

export async function activeDays(db: CoachDB): Promise<Day[]> {
  const program = (await db.programs.toArray()).find((p) => p.active);
  if (!program) return [];
  return db.days.where('[programId+order]').between([program.id, -Infinity], [program.id, Infinity]).toArray();
}

/**
 * The day after the last finished session's day, wrapping around; the first day if none.
 * Workouts that aren't on a program day (imported ones) don't move the rotation.
 */
export async function nextDay(db: CoachDB): Promise<Day | undefined> {
  const days = await activeDays(db);
  if (days.length === 0) return undefined;
  const ids = new Set(days.map((d) => d.id));
  const finished = (await db.sessions.orderBy('startedAt').reverse().toArray()).find((s) => s.finishedAt && ids.has(s.dayId));
  const lastIndex = finished ? days.findIndex((d) => d.id === finished.dayId) : -1;
  return days[(lastIndex + 1) % days.length];
}

export async function getSettings(db: CoachDB): Promise<Settings> {
  return { ...DEFAULT_SETTINGS, ...(await db.settings.get(SINGLETON)) };
}

export async function updateSettings(db: CoachDB, patch: Partial<Settings>): Promise<void> {
  await db.settings.put({ ...(await getSettings(db)), ...patch }, SINGLETON);
}
