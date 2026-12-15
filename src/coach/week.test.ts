import { describe, expect, it } from 'vitest';
import type { Exercise, Session, SetLog } from '../db/types';
import { consistency, defaultTrainingDays, nextTrainingDate, personalRecords, weekSummary } from './week';

const wed = new Date(2026, 11, 16, 10); // Wednesday 16 Dec 2026
const session = (d: Date, extra: Partial<Session> = {}): Session =>
  ({ id: crypto.randomUUID(), dayId: 'd1', startedAt: d.toISOString(), finishedAt: d.toISOString(), ...extra });

describe('week view', () => {
  it('spreads training days by days per week', () => {
    expect(defaultTrainingDays(4)).toEqual([0, 1, 3, 4]);
    expect(defaultTrainingDays(3)).toEqual([0, 2, 4]);
    expect(defaultTrainingDays(undefined)).toEqual([0, 1, 3, 4]);
  });

  it('marks done, missed, skipped and today, and scores workouts against the plan', () => {
    const w = weekSummary(wed, [0, 1, 3, 4], [session(new Date(2026, 11, 14, 18)), session(new Date(2026, 11, 16, 7), { title: 'Run', dayId: '' })],
      ['2026-12-15'], [], {}, new Map([['d1', 'Upper A']]));
    expect(w.days.map((d) => [d.date.slice(8), d.done, d.skipped, d.today])).toEqual([
      ['14', ['Upper A'], false, false], ['15', [], true, false], ['16', ['Run'], false, true],
      ['17', [], false, false], ['18', [], false, false], ['19', [], false, false], ['20', [], false, false],
    ]);
    expect(w).toMatchObject({ planned: 4, done: 2, score: 50 });
  });

  it('adds steps, sleep and protein to the score when targets are set', () => {
    const logs = [{ date: '2026-12-14', steps: 10000, sleepH: 6, proteinG: 150 }, { date: '2026-12-15', steps: 6000, sleepH: 8, proteinG: 150 }];
    const w = weekSummary(wed, [0, 1, 3, 4], [], [], logs, { steps: 8000, sleepH: 8, proteinG: 150 }, new Map());
    expect(w.parts.map((p) => [p.label, Math.round(p.value * 100)])).toEqual([['Workouts', 0], ['Steps', 100], ['Sleep', 88], ['Protein', 100]]);
    expect(w.score).toBe(48);
  });

  it('finds the next training day after today, past skipped ones', () => {
    expect(nextTrainingDate(wed, [0, 1, 3, 4], [])?.getDate()).toBe(17);
    expect(nextTrainingDate(wed, [0, 1, 3, 4], ['2026-12-17'])?.getDate()).toBe(18);
    expect(nextTrainingDate(wed, [], [])).toBeUndefined();
  });

  it('counts workouts per week', () => {
    const c = consistency([session(new Date(2026, 11, 14)), session(new Date(2026, 11, 15)), session(new Date(2026, 11, 8)),
      { ...session(new Date(2026, 11, 16)), finishedAt: undefined }], wed, 3);
    expect(c.map((w) => w.count)).toEqual([0, 1, 2]);
    expect(c[2].week).toBe('2026-12-14');
  });

  it('finds the best set per exercise and marks recent records as new', () => {
    const ex = [{ id: 'b', movement: 'Bench press' }, { id: 's', movement: 'Squat' }] as Exercise[];
    const set = (exerciseId: string, weight: number, reps: number, at: string) =>
      ({ id: crypto.randomUUID(), sessionId: 'x', exerciseId, setIndex: 0, weight, unit: 'lb', reps, rir: 2, isWarmup: false, loggedAt: at }) as SetLog;
    const prs = personalRecords([
      set('b', 135, 8, '2026-11-01T10:00:00Z'), set('b', 145, 6, '2026-12-14T10:00:00Z'),
      set('s', 185, 5, '2026-11-01T10:00:00Z'), set('s', 175, 5, '2026-12-14T10:00:00Z'),
    ], ex, wed);
    expect(prs.map((p) => [p.movement, p.weight, p.isNew])).toEqual([['Bench press', 145, true], ['Squat', 185, false]]);
  });
});
