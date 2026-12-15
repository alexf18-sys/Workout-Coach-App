import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { CoachDB, SINGLETON } from '../db/db';
import { ensureSeeded } from '../db/seed';
import { cell, setsCsv } from './csv';
import { makeBackup, restoreBackup } from './backup';
import { exerciseSeries } from '../coach/series';
import type { SetLog } from '../db/types';

let db: CoachDB;
beforeEach(async () => {
  db = new CoachDB(`t-${crypto.randomUUID()}`);
  await ensureSeeded(db);
});

async function logSome() {
  const day = (await db.days.toArray())[0];
  const gym = (await db.gyms.toArray())[0];
  const ex = (await db.exercises.toArray())[0];
  await db.sessions.add({ id: 's1', dayId: day.id, gymId: gym.id, startedAt: '2026-12-01T10:00:00Z', finishedAt: '2026-12-01T11:00:00Z' });
  const base = { sessionId: 's1', exerciseId: ex.id, unit: 'lb' as const, rir: 2 as const };
  await db.setLogs.bulkAdd([
    { ...base, id: 'a', setIndex: 0, weight: 45, reps: 10, isWarmup: true, loggedAt: '2026-12-01T10:01:00Z' },
    { ...base, id: 'b', setIndex: 1, weight: 135, reps: 8, isWarmup: false, loggedAt: '2026-12-01T10:05:00Z', note: 'felt "easy", go up' },
  ]);
  return { day, gym, ex };
}

describe('CSV export', () => {
  it('has the brief columns and one row per set, with quoting', async () => {
    const { day, gym, ex } = await logSome();
    const lines = (await setsCsv(db)).trimEnd().split('\r\n');
    expect(lines[0]).toBe('Date,Day,Exercise,Gym,Weight,Unit,Reps,Reps in reserve,Warm-up,Note');
    expect(lines).toHaveLength(3);
    expect(lines[2]).toContain(`,${cell(day.name)},${cell(ex.name)},${cell(gym.name)},135,lb,8,2,no,"felt ""easy"", go up"`);
    expect(lines[1]).toContain(',45,lb,10,2,yes,');
  });

  it('defuses cells a spreadsheet would run as formulas', () => {
    expect(cell('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(cell(-5)).toBe('-5');
  });
});

describe('JSON backup', () => {
  it('restores every record onto a fresh install, without the API key', async () => {
    await logSome();
    await db.settings.update(SINGLETON, { anthropicApiKey: 'sk-ant-secret', unit: 'kg' });
    await db.bodyLogs.put({ date: '2026-12-01', weightKg: 80, typed: ['weightKg'] });
    const backup = JSON.parse(JSON.stringify(await makeBackup(db)));
    expect(JSON.stringify(backup)).not.toContain('sk-ant-secret');

    const fresh = new CoachDB(`t-${crypto.randomUUID()}`);
    await ensureSeeded(fresh);
    expect(await restoreBackup(fresh, backup)).toEqual({ sessions: 1, sets: 2 });
    for (const t of ['gyms', 'exercises', 'programs', 'days', 'sessions', 'setLogs', 'planChanges', 'bodyLogs']) {
      expect(await fresh.table(t).count()).toBe(await db.table(t).count());
    }
    expect((await fresh.settings.get(SINGLETON))?.unit).toBe('kg');
    expect((await fresh.settings.get(SINGLETON))?.anthropicApiKey).toBeUndefined();
  });

  it('rejects other files and leaves the data alone', async () => {
    await logSome();
    await expect(restoreBackup(db, { hello: 1 })).rejects.toThrow('not a Workout Coach backup');
    expect(await db.setLogs.count()).toBe(2);
  });
});

describe('exercise series', () => {
  const set = (id: string, sessionId: string, weight: number, reps: number, at: string, extra: Partial<SetLog> = {}): SetLog =>
    ({ id, sessionId, exerciseId: 'x', setIndex: 0, weight, reps, unit: 'lb', rir: 2, isWarmup: false, loggedAt: at, ...extra });

  it('gives top weight and e1RM per session, without warm-ups, plus latest, best and change', () => {
    const s = exerciseSeries([
      set('1', 'A', 300, 10, '2026-11-01T10:00:00Z', { isWarmup: true }),
      set('2', 'A', 100, 10, '2026-11-01T10:05:00Z'),
      set('3', 'B', 120, 3, '2026-11-08T10:00:00Z'),
      set('4', 'B', 110, 10, '2026-11-08T10:05:00Z'),
      set('5', 'C', 105, 10, '2026-11-15T10:00:00Z'),
    ], 'lb')!;
    expect(s.points.map((p) => p.top)).toEqual([100, 120, 105]);
    expect(s.points.map((p) => p.e1rm)).toEqual([133.3, 146.7, 140]);
    expect(s.best.date).toBe('2026-11-08T10:00:00Z');
    expect(s.latest.top).toBe(105);
    expect(s.change).toBe(6.7);
  });

  it('converts kg sets to the chosen unit and is empty with only warm-ups', () => {
    expect(exerciseSeries([set('1', 'A', 100, 0, '2026-11-01T10:00:00Z', { unit: 'kg' })], 'lb')!.latest.top).toBe(220.5);
    expect(exerciseSeries([set('1', 'A', 100, 5, '2026-11-01T10:00:00Z', { isWarmup: true })], 'lb')).toBeUndefined();
  });
});

describe('lb and kg', () => {
  it('halves weight steps in kg and converts past sets to the chosen unit, rounded to the step', async () => {
    const { stepIn, setsInUnit } = await import('../coach/series');
    expect(stepIn(5, 'kg')).toBe(2.5);
    expect(stepIn(5, 'lb')).toBe(5);
    const s: SetLog = { id: '1', sessionId: 'A', exerciseId: 'x', setIndex: 0, weight: 135, reps: 8, unit: 'lb', rir: 2, isWarmup: false, loggedAt: '' };
    expect(setsInUnit([s], 'kg', 2.5)[0]).toMatchObject({ weight: 60, unit: 'kg' });
    expect(setsInUnit([s], 'lb', 5)[0]).toBe(s);
  });
});
