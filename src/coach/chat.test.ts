import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CoachDB } from '../db/db';
import { ensureSeeded } from '../db/seed';
import { activeDays } from '../db/queries';
import { saveBodyDay } from '../body/body';
import { acceptChanges, cleanChanges, coachContext } from './chat';
import { nextTarget } from './progression';
import type { Exercise, PlannedExercise, SetLog } from '../db/types';

let db: CoachDB;
beforeEach(async () => { db = new CoachDB(`test-${crypto.randomUUID()}`); await ensureSeeded(db); });
afterEach(async () => { await db.delete(); });

describe('coach chat', () => {
  it('keeps only weight changes for exercises in the plan', () => {
    expect(cleanChanges([
      { movement: 'bench press', weight: 150, reason: 'All sets hit 6' },
      { movement: 'Deadlift', weight: 300, reason: 'not in plan' },
      { movement: 'Box squat', weight: -5, reason: 'bad' },
    ], ['Bench press', 'Box squat'], 'lb')).toEqual([{ movement: 'Bench press', weight: 150, unit: 'lb', reason: 'All sets hit 6' }]);
  });

  it('shows Claude the plan targets and the body log', async () => {
    await saveBodyDay(db, new Date().toISOString().slice(0, 10), { weightKg: 80, steps: 9000 }, 'typed');
    const ctx = await coachContext(db);
    expect(ctx).toContain('Units: lb.');
    expect(ctx).toContain('Bench press 145 x 4 (step 5)');
    expect(ctx).toMatch(/176\.4 lb, 9000 steps/);
  });

  it('an accepted weight is used next session, then normal progression takes over', async () => {
    const id = crypto.randomUUID();
    await db.coachMessages.add({ id, at: new Date().toISOString(), role: 'coach', text: 'Go up.',
      changes: [{ movement: 'Bench press', weight: 150, unit: 'lb', reason: 'Strong last time' }] });
    await acceptChanges(db, id, new Date('2026-12-10T12:00:00Z'));
    await acceptChanges(db, id); // a second tap does nothing
    const item = (await activeDays(db)).flatMap((d) => d.blocks.flatMap((b) => b.items)).find((i) => i.movement === 'Bench press')!;
    expect(item.coachWeight).toEqual({ weight: 150, unit: 'lb', at: '2026-12-10T12:00:00.000Z' });
    expect((await db.coachMessages.get(id))?.decided).toBe('accepted');

    const ex = { increment: 5 } as Exercise;
    const set = (at: string, reps: number) => ({ weight: 145, reps, rir: 2, loggedAt: at }) as SetLog;
    const planned = item as PlannedExercise;
    expect(nextTarget(planned, ex, [[set('2026-12-08T12:00:00Z', 5)]]).weight).toBe(150);
    expect(nextTarget(planned, ex, [[set('2026-12-12T12:00:00Z', 5)]]).weight).toBe(145);
  });
});
