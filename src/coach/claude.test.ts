import { describe, expect, it } from 'vitest';
import type { CoachData } from './triggers';
import { describeTraining, ruleWeeklyReview, toAction } from './claude';

const data: CoachData = {
  days: [{ id: 'd', programId: 'p', name: 'Upper A', order: 0, blocks: [
    { letter: 'A', roundRestSec: 90, items: [{ movement: 'Bench press', sets: 4, repMin: 4, repMax: 6, targetRir: 2 }] }] }],
  sessions: [{ id: 's', dayId: 'd', startedAt: '2026-12-10T10:00:00Z', finishedAt: '2026-12-10T10:55:00Z' }],
  sets: [{ id: 'x', sessionId: 's', exerciseId: 'b', setIndex: 0, weight: 135, unit: 'lb', reps: 5, rir: 2, isWarmup: false,
    loggedAt: '2026-12-10T10:05:00Z', note: 'easy' }],
  exercises: [{ id: 'b', name: 'Bench press', movement: 'Bench press', equipment: 'barbell', increment: 5,
    primaryMuscles: ['chest'], secondaryMuscles: [], defaultRestSec: 150, isHeavy: true }],
  profile: { goals: ['strength'], experience: 'some', daysPerWeek: 4, minutesPerSession: 60, gymIds: [], equipment: ['barbell'],
    avoid: [{ area: 'shoulder' }], likes: [], dislikes: [], updatedAt: '', nextReviewAt: '' },
  now: new Date('2026-12-16T12:00:00Z'),
};
const a = (x: Partial<Parameters<typeof toAction>[0]>) => ({ type: 'none' as const, movement: null, to: null, repMin: null, repMax: null, ...x });

describe('Claude coach', () => {
  it('describes the plan and recent sessions for the prompt', () => {
    const text = describeTraining(data);
    expect(text).toContain('Upper A: A Bench press 4x4-6');
    expect(text).toContain('Bench press 135x5@2RIR "easy"');
    expect(text).toContain('Avoid: shoulder');
  });

  it("keeps only actions that fit the plan, the catalog and the lifter's limits", () => {
    expect(toAction(a({ type: 'swap', movement: 'Bench press', to: 'Machine chest press' }), data))
      .toEqual({ type: 'swap', movement: 'Bench press', to: 'Machine chest press' });
    expect(toAction(a({ type: 'swap', movement: 'Bench press', to: 'Incline dumbbell press' }), data)).toEqual({ type: 'none' }); // loads shoulder
    expect(toAction(a({ type: 'swap', movement: 'Bench press', to: 'Made-up press' }), data)).toEqual({ type: 'none' });
    expect(toAction(a({ type: 'add-set', movement: 'Squat' }), data)).toEqual({ type: 'none' }); // not in plan
    expect(toAction(a({ type: 'set-reps', movement: 'Bench press', repMin: 8, repMax: 5 }), data)).toEqual({ type: 'none' });
    expect(toAction(a({ type: 'set-reps', movement: 'Bench press', repMin: 5, repMax: 8 }), data))
      .toEqual({ type: 'set-reps', movement: 'Bench press', repMin: 5, repMax: 8 });
  });

  it('falls back to a rule-based weekly summary', () => {
    expect(ruleWeeklyReview(data, []).summary).toBe('Last week: 1 session of 4 planned, 1 working sets. Nothing needs changing this week.');
  });
});
