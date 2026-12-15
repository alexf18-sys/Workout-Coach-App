import { SINGLETON, type CoachDB } from '../db/db';
import type { Settings } from '../db/types';

const LIST_TABLES = ['gyms', 'exercises', 'programs', 'days', 'sessions', 'setLogs', 'planChanges'] as const;
type ListTable = (typeof LIST_TABLES)[number];

export interface Backup {
  app: 'workout-coach';
  version: 1;
  exportedAt: string;
  tables: Record<ListTable, unknown[]>;
  settings?: Omit<Settings, 'anthropicApiKey'>;
  goalProfile?: unknown;
  bodyLogs?: unknown[];      // Added with the body log; older backups don't have it
}

/** Every record, for moving to a new phone. The Anthropic API key is left out. */
export async function makeBackup(db: CoachDB, now = new Date()): Promise<Backup> {
  const tables = {} as Backup['tables'];
  for (const t of LIST_TABLES) tables[t] = await db.table(t).toArray();
  const settings = await db.settings.get(SINGLETON);
  if (settings) delete settings.anthropicApiKey;
  return { app: 'workout-coach', version: 1, exportedAt: now.toISOString(), tables, settings,
    goalProfile: await db.goalProfile.get(SINGLETON), bodyLogs: await db.bodyLogs.toArray() };
}

/** Replaces everything on this phone with the backup. Keeps this phone's API key. */
export async function restoreBackup(db: CoachDB, raw: unknown): Promise<{ sessions: number; sets: number }> {
  const b = raw as Partial<Backup> | null;
  if (!b || b.app !== 'workout-coach' || b.version !== 1 || typeof b.tables !== 'object' || !b.tables
    || !LIST_TABLES.every((t) => Array.isArray(b.tables![t]))) {
    throw new Error('This file is not a Workout Coach backup.');
  }
  const tables = b.tables;
  await db.transaction('rw', db.tables, async () => {
    const key = (await db.settings.get(SINGLETON))?.anthropicApiKey;
    for (const t of db.tables) await t.clear();
    for (const t of LIST_TABLES) await db.table(t).bulkAdd(tables[t]);
    if (b.settings) await db.settings.put({ ...(b.settings as Settings), anthropicApiKey: key }, SINGLETON);
    if (b.goalProfile) await db.goalProfile.put(b.goalProfile as never, SINGLETON);
    if (Array.isArray(b.bodyLogs)) await db.bodyLogs.bulkPut(b.bodyLogs as never[]);
  });
  return { sessions: tables.sessions.length, sets: tables.setLogs.length };
}
