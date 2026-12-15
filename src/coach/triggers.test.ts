import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Day, Exercise, GoalProfile, Session, SetLog } from '../db/types';
import { CoachDB } from '../db/db';
import { ensureSeeded } from '../db/seed';
import { activeDays } from '../db/queries';
import {
  afterWorkoutNote, allSuggestions, lowVolumeTriggers, longSessionTriggers, painTriggers, skipTriggers, stallTriggers,
  weakerSideTriggers, type CoachData,
} from './triggers';
import { adoptPlan, decide, loadCoachData } from './changes';
import { generatePlan } from './generate';

const ex = (movement: string, primary: Exercise['primaryMuscles'] = ['back']): Exercise => ({
  id: movement, name: movement, movement, equipment: 'cable', increment: 5, primaryMuscles: primary,
  secondaryMuscles: [], defaultRestSec: 90, isHeavy: false,
});
const p = (movement: string, sets = 3, repMin = 8, repMax = 10) => ({ movement, sets, repMin, repMax, targetRir: 2 });
const day: Day = { id: 'd1', programId: 'p', name: 'Upper A', order: 0, blocks: [
  { letter: 'A', roundRestSec: 90, items: [p('Bench press', 4, 4, 6), p('Seated row')] },
  { letter: 'B', roundRestSec: 60, items: [p('Lateral raise'), p('Face pull')] },
] };
const exercises = [ex('Bench press', ['chest']), ex('Seated row'), ex('Lateral raise', ['shoulders']), ex('Face pull', ['shoulders'])];
const NOW = new Date('2026-12-16T12:00:00Z');
let n = 0;
function session(daysAgo: number, minutes = 50, dayId = 'd1'): Session {
  const start = new Date(NOW.getTime() - daysAgo * 86400000);
  return { id: `s${n++}`, dayId, startedAt: start.toISOString(), finishedAt: new Date(start.getTime() + minutes * 60000).toISOString() };
}
const set = (s: Session, exerciseId: string, weight: number, reps: number, note?: string): SetLog => ({
  id: crypto.randomUUID(), sessionId: s.id, exerciseId, setIndex: 0, weight, unit: 'lb', reps, rir: 2, isWarmup: false,
  loggedAt: s.startedAt, ...(note ? { note } : {}),
});
const profile: GoalProfile = { goals: ['muscle'], experience: 'some', daysPerWeek: 4, minutesPerSession: 60, gymIds: [],
  equipment: ['barbell', 'dumbbell', 'cable', 'machine'], avoid: [], likes: [], dislikes: [], updatedAt: '', nextReviewAt: '' };
const data = (sessions: Session[], sets: SetLog[]): CoachData =>
  ({ days: [day], sessions: [...sessions].sort((a, b) => b.startedAt.localeCompare(a.startedAt)), sets, exercises, profile, now: NOW });

describe('suggestion triggers', () => {
  it('no progress for 3 sessions: a different rep range', () => {
    const ss = [session(20), session(14), session(7), session(1)];
    const sets = ss.map((s) => set(s, 'Bench press', 135, 5));
    const [s] = stallTriggers(data(ss, sets));
    expect(s.action).toEqual({ type: 'set-reps', movement: 'Bench press', repMin: 8, repMax: 12 });
  });

  it('skipped 2 times: a replacement', () => {
    const ss = [session(8), session(1)];
    const sets = ss.flatMap((s) => [set(s, 'Bench press', 135, 5), set(s, 'Seated row', 100, 10), set(s, 'Lateral raise', 20, 12)]);
    const out = skipTriggers(data(ss, sets));
    expect(out).toHaveLength(1);
    expect(out[0].action).toMatchObject({ type: 'swap', movement: 'Face pull', to: 'Reverse fly' });
  });

  it('a pain note: a swap that spares the area, and a clinician prompt when it repeats', () => {
    const a = session(8), b = session(1);
    const once = painTriggers(data([a], [set(a, 'Bench press', 135, 5, 'shoulder pain on the way down')]));
    expect(once[0].action).toEqual({ type: 'swap', movement: 'Bench press', to: 'Machine chest press' });
    expect(once[0].proposal).not.toMatch(/doctor/);
    const twice = painTriggers(data([a, b], [set(a, 'Bench press', 135, 5, 'shoulder pain'), set(b, 'Bench press', 135, 5, 'hurts again')]));
    expect(twice[0].proposal).toMatch(/doctor or physio/);
  });

  it('sessions over target by 10+ minutes: trimmed sets', () => {
    const ss = [session(8, 75), session(1, 80)];
    const [s] = longSessionTriggers(data(ss, []));
    expect(s.action).toEqual({ type: 'remove-set', movement: 'Face pull' });
    expect(longSessionTriggers(data([session(8, 75), session(1, 65)], []))).toEqual([]);
  });

  it('a muscle under 10 weekly sets for 2 weeks: an added set', () => {
    const ss = [session(11), session(4)]; // one session in each of the last 2 full weeks
    const sets = ss.flatMap((s) => [set(s, 'Bench press', 135, 5), set(s, 'Seated row', 100, 10)]);
    const out = lowVolumeTriggers(data(ss, sets));
    expect(out.map((s) => s.action)).toContainEqual({ type: 'add-set', movement: 'Bench press' });
  });

  it('repeated weaker-side notes: a single-arm version', () => {
    const ss = [session(8), session(1)];
    const sets = ss.map((s) => set(s, 'Seated row', 100, 10, 'Left side failed first'));
    const [s] = weakerSideTriggers(data(ss, sets));
    expect(s.action).toEqual({ type: 'swap', movement: 'Seated row', to: 'Single-arm dumbbell row' });
  });

  it('after a workout: at most one note, about that session', () => {
    const a = session(8), b = session(1);
    const d = data([a, b], [set(a, 'Seated row', 100, 10), set(b, 'Bench press', 135, 5, 'elbow pain')]);
    expect(afterWorkoutNote(d, b.id, [])?.trigger).toMatch(/Pain noted on Bench press/);
    expect(afterWorkoutNote(d, a.id, [])).toBeUndefined();
  });

  it('a suggestion decided in the last 2 weeks is not repeated', () => {
    const a = session(1);
    const d = data([a], [set(a, 'Bench press', 135, 5, 'shoulder pain')]);
    const [s] = allSuggestions(d, []);
    expect(allSuggestions(d, [{ id: 'x', createdAt: '', kind: 'weekly', trigger: s.trigger, proposal: '', status: 'skipped',
      decidedAt: new Date(NOW.getTime() - 86400000).toISOString() }])).toEqual([]);
  });
});

describe('plan changes', () => {
  let db: CoachDB;
  beforeEach(async () => { db = new CoachDB(`test-${crypto.randomUUID()}`); await ensureSeeded(db); });
  afterEach(async () => { await db.delete(); });

  it('nothing changes until Accept; Skip is stored too', async () => {
    const before = JSON.stringify(await activeDays(db));
    const suggestion = { kind: 'weekly' as const, trigger: 't', proposal: 'p',
      action: { type: 'swap' as const, movement: 'Seated row', to: 'Chest-supported dumbbell row' } };
    allSuggestions(await loadCoachData(db), []);
    expect(JSON.stringify(await activeDays(db))).toBe(before);

    await decide(db, suggestion, false);
    expect(JSON.stringify(await activeDays(db))).toBe(before);
    await decide(db, suggestion, true);
    const after = (await activeDays(db)).flatMap((d) => d.blocks.flatMap((b) => b.items.map((i) => i.movement)));
    expect(after).not.toContain('Seated row');
    expect(after.filter((m) => m === 'Chest-supported dumbbell row')).toHaveLength(2);
    expect(await db.exercises.where('movement').equals('Chest-supported dumbbell row').count()).toBe(1);
    expect((await db.planChanges.toArray()).map((c) => c.status).sort()).toEqual(['accepted', 'skipped']);
  });

  it('adopting a generated plan keeps the old program and adds its exercises', async () => {
    const oldDays = await activeDays(db);
    await adoptPlan(db, generatePlan({ ...profile, daysPerWeek: 3 }), 'New plan');
    const days = await activeDays(db);
    expect(days.map((d) => d.name)).toEqual(['Full body A', 'Full body B', 'Full body C']);
    expect(await db.days.count()).toBe(oldDays.length + 3);
    for (const m of days.flatMap((d) => d.blocks.flatMap((b) => b.items.map((i) => i.movement)))) {
      expect(await db.exercises.where('movement').equals(m).count()).toBeGreaterThan(0);
    }
  });
});
