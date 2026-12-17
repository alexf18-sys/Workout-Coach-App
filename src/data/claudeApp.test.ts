import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CoachDB } from '../db/db';
import { ensureSeeded } from '../db/seed';
import { importClaudeApp, parseClaudeText } from './claudeApp';

let db: CoachDB;
beforeEach(async () => { db = new CoachDB(`test-${crypto.randomUUID()}`); await ensureSeeded(db); });
afterEach(async () => { await db.delete(); });

const file = {
  app: 'workout-coach-transfer', v: 1, person: 'Sean', saved: '2026-12-16T20:00:00Z',
  workouts: [
    { date: '2026-12-14', title: 'Upper A', min: 55, ex: [
      { n: 'Barbell bench press', w: 145, r: [6, 6, 5, 5] },
      { n: 'Leg press', w: 180, r: [12] },
      { n: 'Landmine press', w: 50, r: [10, 10] },
      { n: 'Treadmill walk', w: null, r: [] },
    ] },
  ],
  body: [{ date: '2026-12-14', w: 180, wa: 34, st: 9000 }, { date: 'bad', w: 1 }],
};

describe('Claude app import', () => {
  it('adds workouts under this app\'s exercise names and the body log in metric', async () => {
    const r = await importClaudeApp(db, file);
    expect(r).toMatchObject({ workouts: 1, sets: 7, days: 1, person: 'Sean' });
    const [s] = (await db.sessions.toArray()).filter((x) => x.title === 'Upper A');
    expect(s.startedAt.slice(0, 10)).toBe('2026-12-14');
    const logs = await db.setLogs.where('sessionId').equals(s.id).toArray();
    const ex = new Map((await db.exercises.toArray()).map((e) => [e.id, e.name]));
    const bench = logs.filter((l) => ex.get(l.exerciseId) === 'Bench press').sort((a, b) => a.setIndex - b.setIndex);
    expect(bench.map((l) => l.reps)).toEqual([6, 6, 5, 5]);
    expect(bench[0]).toMatchObject({ weight: 145, unit: 'lb' });
    expect(logs.find((l) => ex.get(l.exerciseId) === 'Leg press')?.weight).toBe(90); // per side here
    expect([...ex.values()]).toContain('Landmine press');
    const day = await db.bodyLogs.get('2026-12-14');
    expect(day?.weightKg).toBeCloseTo(81.65, 1);
    expect(day?.waistCm).toBeCloseTo(86.36, 1);
    expect(day?.steps).toBe(9000);
  });

  it('skips days already logged, so importing twice adds nothing', async () => {
    await importClaudeApp(db, file);
    const again = await importClaudeApp(db, file);
    expect(again.workouts).toBe(0);
    expect((await db.sessions.toArray()).filter((x) => x.title === 'Upper A')).toHaveLength(1);
  });

  it('rejects other files', async () => {
    await expect(importClaudeApp(db, { app: 'recomp' })).rejects.toThrow(/Send to web app/);
    expect(() => parseClaudeText('hello')).toThrow(/Send to web app/);
  });
});
