import type { Exercise, Muscle, PlannedExercise, SetLog } from '../db/types';

/** Working sets of one past session for one exercise, oldest set first. */
export type SessionSets = SetLog[];

export const working = (sets: SetLog[]) => sets.filter((s) => !s.isWarmup);

/** Estimated one-rep max: weight × (1 + reps ÷ 30). */
export const e1rm = (s: Pick<SetLog, 'weight' | 'reps'>) => s.weight * (1 + s.reps / 30);

const roundTo = (v: number, step: number) => Math.round(v / step) * step;

export interface Target {
  weight?: number;
  reps: number;
  reason?: string;
  /** Two sessions in a row below the range: a lighter weight to consider (never applied on its own). */
  suggestDrop?: number;
}

/**
 * Next session's target by double progression. `history` is this exercise's past sessions,
 * most recent first, warm-ups already removed.
 */
export function nextTarget(planned: PlannedExercise, exercise: Exercise, history: SessionSets[]): Target {
  const last = history.find((s) => s.length > 0);
  // A weight accepted from the coach chat holds until the next session of this exercise.
  const c = planned.coachWeight;
  if (c && (!last || last.every((s) => s.loggedAt < c.at))) {
    return { weight: c.weight, reps: planned.repMin, reason: 'Weight from your coach.' };
  }
  if (!last) return { weight: planned.targetWeight, reps: planned.repMin };

  const top = Math.max(...last.map((s) => s.weight));
  const atTop = last.filter((s) => s.weight === top);
  const belowRange = (sets: SetLog[]) => sets.some((s) => s.reps < planned.repMin);

  if (belowRange(last)) {
    const prev = history.slice(history.indexOf(last) + 1).find((s) => s.length > 0);
    if (prev && belowRange(prev)) {
      const drop = Math.max(0, roundTo(top * 0.925, exercise.increment));
      return { weight: top, reps: planned.repMin, suggestDrop: drop,
        reason: `Below ${planned.repMin} reps two sessions running. Consider dropping to ${drop}.` };
    }
    return { weight: top, reps: planned.repMin, reason: `Missed the bottom of the range last time. Same weight.` };
  }

  const hitTop = atTop.length >= planned.sets && atTop.every((s) => s.reps >= planned.repMax && s.rir >= planned.targetRir);
  if (hitTop) {
    return { weight: top + exercise.increment, reps: planned.repMin,
      reason: `Every set hit ${planned.repMax} last time: +${exercise.increment}.` };
  }
  const fewest = Math.min(...atTop.map((s) => s.reps));
  return { weight: top, reps: Math.min(planned.repMax, Math.max(planned.repMin, fewest + 1)),
    reason: `Same weight; aim for ${planned.repMax} reps on every set.` };
}

/** Monday 00:00 local time of the week containing `d`. */
export function weekStart(d: Date): Date {
  const s = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  s.setDate(s.getDate() - ((s.getDay() + 6) % 7));
  return s;
}

/** Working sets per muscle: 1 for each primary muscle, 0.5 for each secondary one. */
export function weeklySetsPerMuscle(sets: SetLog[], exercises: Exercise[]): Record<Muscle, number> {
  const out = {} as Record<Muscle, number>;
  for (const s of working(sets)) {
    const ex = exercises.find((e) => e.id === s.exerciseId);
    if (!ex) continue;
    for (const m of ex.primaryMuscles) out[m] = (out[m] ?? 0) + 1;
    for (const m of ex.secondaryMuscles) out[m] = (out[m] ?? 0) + 0.5;
  }
  return out;
}

/** No better best set (by estimated 1RM) in the last 3 sessions than in any session before them. */
export function isStalled(history: SessionSets[]): boolean {
  const best = history.filter((s) => s.length > 0).map((s) => Math.max(...s.map(e1rm)));
  if (best.length < 4) return false;
  return Math.max(...best.slice(0, 3)) <= Math.max(...best.slice(3));
}

export const EASY_WEEK_EVERY_WEEKS = 6;

/** Suggest an easy week every 6 weeks of training, or sooner when 2+ main lifts stall. */
export function easyWeekDue(trainingSince: Date | undefined, now: Date, stalledMainLifts: number): string | undefined {
  if (stalledMainLifts >= 2) return `${stalledMainLifts} main lifts have stalled for 3 sessions.`;
  if (!trainingSince) return undefined;
  const weeks = (now.getTime() - trainingSince.getTime()) / (7 * 24 * 3600 * 1000);
  return weeks >= EASY_WEEK_EVERY_WEEKS ? `${Math.floor(weeks)} weeks since your last easy week.` : undefined;
}

/** Easy week: same weights, half the sets (rounded up). */
export const easySets = (sets: number) => Math.ceil(sets / 2);

/** Best set by estimated 1RM, or undefined when there are no working sets. */
export function bestSet(sets: SetLog[]): SetLog | undefined {
  return working(sets).reduce<SetLog | undefined>((b, s) => (!b || e1rm(s) > e1rm(b) ? s : b), undefined);
}
