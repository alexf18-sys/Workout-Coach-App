import { describe, expect, it } from 'vitest';
import type { Exercise, PlannedExercise, SetLog } from '../db/types';
import { bestSet, e1rm, easySets, easyWeekDue, isStalled, nextTarget, weekStart, weeklySetsPerMuscle, working } from './progression';

const exercise = (extra: Partial<Exercise> = {}): Exercise => ({
  id: 'row', name: 'Seated row', movement: 'Seated row', equipment: 'cable', increment: 5,
  primaryMuscles: ['back'], secondaryMuscles: ['biceps'], defaultRestSec: 90, isHeavy: false, ...extra,
});
const planned: PlannedExercise = { movement: 'Seated row', sets: 3, repMin: 8, repMax: 10, targetRir: 2 };
const s = (weight: number, reps: number, rir: SetLog['rir'] = 2, extra: Partial<SetLog> = {}): SetLog => ({
  id: crypto.randomUUID(), sessionId: 'x', exerciseId: 'row', setIndex: 0, weight, unit: 'lb', reps, rir,
  isWarmup: false, loggedAt: '2026-12-01T10:00:00Z', ...extra,
});

describe('double progression', () => {
  it('uses the plan target (or blank) before the first session', () => {
    expect(nextTarget(planned, exercise(), [])).toEqual({ weight: undefined, reps: 8 });
    expect(nextTarget({ ...planned, targetWeight: 100 }, exercise(), []).weight).toBe(100);
  });

  it('adds the increment when every working set reached the top at the target effort', () => {
    const t = nextTarget(planned, exercise(), [[s(100, 10), s(100, 10), s(100, 11)]]);
    expect(t).toMatchObject({ weight: 105, reps: 8 });
  });

  it('keeps the weight and aims for more reps when any set fell short of the top', () => {
    expect(nextTarget(planned, exercise(), [[s(100, 10), s(100, 9), s(100, 10)]])).toMatchObject({ weight: 100, reps: 10 });
    expect(nextTarget(planned, exercise(), [[s(100, 9), s(100, 8), s(100, 8)]])).toMatchObject({ weight: 100, reps: 9 });
  });

  it('keeps the weight when the top was reached below the target effort', () => {
    expect(nextTarget(planned, exercise(), [[s(100, 10, 0), s(100, 10, 1), s(100, 10)]]).weight).toBe(100);
  });

  it('needs all planned sets at the top weight', () => {
    expect(nextTarget(planned, exercise(), [[s(100, 10), s(100, 10)]]).weight).toBe(100);
  });

  it('works from the top working weight of the last session', () => {
    expect(nextTarget(planned, exercise(), [[s(90, 10), s(100, 10), s(100, 10), s(100, 10)]]).weight).toBe(105);
  });
});

describe('missed sets', () => {
  it('keeps the weight after a set below the range', () => {
    const t = nextTarget(planned, exercise(), [[s(100, 8), s(100, 7)]]);
    expect(t).toMatchObject({ weight: 100, reps: 8 });
    expect(t.suggestDrop).toBeUndefined();
  });

  it('suggests a 5–10% drop after two sessions in a row below the range', () => {
    const t = nextTarget(planned, exercise(), [[s(100, 7)], [s(100, 6)]]);
    expect(t.weight).toBe(100);
    expect(t.suggestDrop).toBeGreaterThanOrEqual(90);
    expect(t.suggestDrop).toBeLessThanOrEqual(95);
    expect(t.suggestDrop! % 5).toBe(0);
  });

  it('does not suggest a drop when the session before was fine', () => {
    expect(nextTarget(planned, exercise(), [[s(100, 7)], [s(100, 9)]]).suggestDrop).toBeUndefined();
  });
});

describe('warm-ups', () => {
  it('are left out of working sets, best sets and weekly sets', () => {
    const sets = [s(45, 10, 4, { isWarmup: true }), s(100, 8)];
    expect(working(sets)).toHaveLength(1);
    expect(bestSet([s(300, 1, 4, { isWarmup: true }), s(100, 8)])?.weight).toBe(100);
    expect(weeklySetsPerMuscle(sets, [exercise()])).toEqual({ back: 1, biceps: 0.5 });
  });
});

describe('weekly sets per muscle', () => {
  it('counts 1 for primary and 0.5 for secondary muscles', () => {
    const curl = exercise({ id: 'curl', primaryMuscles: ['biceps'], secondaryMuscles: ['forearms'] });
    const sets = [s(100, 8), s(100, 8), s(30, 10, 2, { exerciseId: 'curl' })];
    expect(weeklySetsPerMuscle(sets, [exercise(), curl])).toEqual({ back: 2, biceps: 2, forearms: 0.5 });
  });

  it('starts the week on Monday', () => {
    expect(weekStart(new Date(2026, 11, 17)).getDate()).toBe(14); // Thu 17 Dec -> Mon 14 Dec
    expect(weekStart(new Date(2026, 11, 14)).getDate()).toBe(14);
    expect(weekStart(new Date(2026, 11, 20)).getDate()).toBe(14); // Sunday
  });
});

describe('stalls and the easy week', () => {
  it('flags a lift with no better best set in its last 3 sessions', () => {
    expect(isStalled([[s(100, 8)], [s(100, 8)], [s(100, 7)], [s(100, 8)]])).toBe(true);
    expect(isStalled([[s(100, 9)], [s(100, 8)], [s(100, 7)], [s(100, 8)]])).toBe(false);
    expect(isStalled([[s(100, 8)], [s(100, 8)], [s(100, 8)]])).toBe(false); // too little history
  });

  it('suggests an easy week every 6 weeks or when 2 main lifts stall', () => {
    const start = new Date('2026-10-01');
    expect(easyWeekDue(start, new Date('2026-11-05'), 0)).toBeUndefined();
    expect(easyWeekDue(start, new Date('2026-11-13'), 0)).toMatch(/6 weeks/);
    expect(easyWeekDue(start, new Date('2026-10-08'), 2)).toMatch(/2 main lifts/);
    expect(easyWeekDue(undefined, new Date(), 1)).toBeUndefined();
  });

  it('halves the sets, rounding up', () => {
    expect([1, 2, 3, 4, 5].map(easySets)).toEqual([1, 1, 2, 2, 3]);
  });
});

describe('monthly check', () => {
  it('picks the best set by estimated 1RM', () => {
    expect(e1rm({ weight: 100, reps: 30 })).toBe(200);
    expect(bestSet([s(100, 10), s(115, 3), s(110, 8)])).toMatchObject({ weight: 110, reps: 8 });
    expect(bestSet([])).toBeUndefined();
  });
});
