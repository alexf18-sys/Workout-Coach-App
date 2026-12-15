import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { CoachDB } from '../db/db';
import { ensureSeeded } from '../db/seed';
import { dbName } from '../profiles';
import { leaderboard } from './leaderboard';

const made: CoachDB[] = [];
afterEach(async () => { for (const d of made.splice(0)) await d.delete(); });

async function person(id: string, workouts: { daysAgo: number; sets: [number, number][] }[]) {
  const db = new CoachDB(dbName(id));
  made.push(db);
  await ensureSeeded(db, false);
  const ex = (await db.exercises.toCollection().first())!;
  for (const w of workouts) {
    const at = new Date(Date.now() - w.daysAgo * 86400000).toISOString();
    const sessionId = crypto.randomUUID();
    await db.sessions.add({ id: sessionId, dayId: '', startedAt: at, finishedAt: at });
    await db.setLogs.bulkAdd(w.sets.map(([weight, reps], i) => ({ id: crypto.randomUUID(), sessionId, exerciseId: ex.id,
      setIndex: i, weight, unit: 'kg' as const, reps, rir: 2 as const, isWarmup: false, loggedAt: at })));
  }
  return db;
}

describe('leaderboard', () => {
  it('ranks people by workouts in the last 7 days, then sets, reading each person’s own data', async () => {
    const a = await person('aaa', [{ daysAgo: 1, sets: [[100, 5]] }, { daysAgo: 20, sets: [[100, 5]] }]);
    await person('bbb', [{ daysAgo: 1, sets: [[50, 10], [50, 10]] }, { daysAgo: 2, sets: [[50, 10]] }]);
    await person('ccc', []);
    const rows = await leaderboard(
      [{ id: 'aaa', name: 'A' }, { id: 'bbb', name: 'B' }, { id: 'ccc', name: 'C' }], { id: 'aaa', db: a }, 'kg');
    expect(rows.map((r) => [r.profile.name, r.workouts, r.sets, r.volume, r.month])).toEqual([
      ['B', 2, 3, 1500, 2], ['A', 1, 1, 500, 2], ['C', 0, 0, 0, 0],
    ]);
  });
});
