import type { BodyLog, BodyTargets, Exercise, Session, SetLog } from '../db/types';
import { dayKey } from '../body/body';
import { e1rm, weekStart, working } from './progression';

/**
 * The week view: which weekdays the lifter plans to train, what got done, and a weekly score.
 * The program itself still rotates by order (brief), so a missed day simply waits for the next
 * training day. Weekdays are 0 = Monday … 6 = Sunday.
 */
export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const weekdayOf = (d: Date) => (d.getDay() + 6) % 7;

export function defaultTrainingDays(perWeek = 4): number[] {
  return ({ 2: [0, 3], 3: [0, 2, 4], 4: [0, 1, 3, 4], 5: [0, 1, 2, 3, 4], 6: [0, 1, 2, 3, 4, 5] } as Record<number, number[]>)[perWeek]
    ?? [0, 1, 3, 4];
}

export interface WeekDay { date: string; weekday: number; planned: boolean; done: string[]; skipped: boolean; today: boolean; past: boolean }
export interface ScorePart { label: string; value: number; detail: string }
export interface WeekSummary { days: WeekDay[]; planned: number; done: number; score: number; parts: ScorePart[] }

const sessionName = (s: Session, dayNames: Map<string, string>) => s.title ?? dayNames.get(s.dayId) ?? 'Workout';

export function weekSummary(now: Date, trainingDays: number[], sessions: Session[], skipped: string[], logs: BodyLog[],
  targets: BodyTargets, dayNames: Map<string, string>): WeekSummary {
  const start = weekStart(now);
  const todayKey = dayKey(now);
  const days: WeekDay[] = WEEKDAYS.map((_, i) => {
    const d = new Date(start);
    d.setDate(d.getDate() + i);
    const date = dayKey(d);
    return {
      date, weekday: i, planned: trainingDays.includes(i), skipped: skipped.includes(date), today: date === todayKey, past: date < todayKey,
      done: sessions.filter((s) => s.finishedAt && dayKey(new Date(s.startedAt)) === date).map((s) => sessionName(s, dayNames)),
    };
  });
  const planned = trainingDays.length;
  const done = days.filter((d) => d.done.length).length;
  const parts: ScorePart[] = [{ label: 'Workouts', value: planned ? Math.min(1, done / planned) : 0, detail: `${done} of ${planned}` }];
  const week = logs.filter((l) => l.date >= days[0].date && l.date <= todayKey);
  const avg = (k: 'steps' | 'sleepH' | 'proteinG') => {
    const v = week.map((l) => l[k]).filter((x): x is number => x !== undefined);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : undefined;
  };
  const goal = (label: string, v: number | undefined, target: number | undefined, fmt: (n: number) => string) => {
    if (v !== undefined && target) parts.push({ label, value: Math.min(1, v / target), detail: `${fmt(v)} of ${fmt(target)}` });
  };
  goal('Steps', avg('steps'), targets.steps, (n) => Math.round(n).toLocaleString());
  goal('Sleep', avg('sleepH'), targets.sleepH, (n) => `${n.toFixed(1)} h`);
  goal('Protein', avg('proteinG'), targets.proteinG, (n) => `${Math.round(n)} g`);
  // Workouts count for half the score; the daily habits share the rest.
  const habits = parts.slice(1);
  const score = habits.length
    ? 0.5 * parts[0].value + 0.5 * habits.reduce((a, p) => a + p.value, 0) / habits.length
    : parts[0].value;
  return { days, planned, done, score: Math.round(score * 100), parts };
}

/** The next planned training day after today that isn't marked as skipped. */
export function nextTrainingDate(now: Date, trainingDays: number[], skipped: string[]): Date | undefined {
  if (!trainingDays.length) return undefined;
  for (let i = 1; i <= 14; i++) {
    const d = new Date(now);
    d.setDate(d.getDate() + i);
    if (trainingDays.includes(weekdayOf(d)) && !skipped.includes(dayKey(d))) return d;
  }
  return undefined;
}

/** Finished workouts per week, oldest first, for the last `weeks` weeks including this one. */
export function consistency(sessions: Session[], now: Date, weeks = 12): { week: string; count: number }[] {
  const thisWeek = weekStart(now);
  return Array.from({ length: weeks }, (_, i) => {
    const s = new Date(thisWeek);
    s.setDate(s.getDate() - 7 * (weeks - 1 - i));
    const e = new Date(s);
    e.setDate(e.getDate() + 7);
    return { week: dayKey(s), count: sessions.filter((x) => x.finishedAt && new Date(x.startedAt) >= s && new Date(x.startedAt) < e).length };
  });
}

export interface PR { movement: string; weight: number; reps: number; unit: string; e1rm: number; date: string; isNew: boolean }

/**
 * Best set per movement by estimated 1-rep max. A record is "new" when it was set in the last
 * 14 days and beats everything before it.
 */
export function personalRecords(sets: SetLog[], exercises: Exercise[], now: Date): PR[] {
  const movementOf = new Map(exercises.map((e) => [e.id, e.movement]));
  const by = new Map<string, SetLog[]>();
  for (const s of working(sets)) {
    const m = movementOf.get(s.exerciseId);
    if (m && s.weight > 0) by.set(m, [...(by.get(m) ?? []), s]);
  }
  const recent = new Date(now.getTime() - 14 * 86400000).toISOString();
  const out: PR[] = [];
  for (const [movement, list] of by) {
    const best = list.reduce((b, s) => (e1rm(s) > e1rm(b) ? s : b));
    const before = list.filter((s) => s.loggedAt < recent);
    const isNew = best.loggedAt >= recent && (!before.length || e1rm(best) > Math.max(...before.map(e1rm)));
    out.push({ movement, weight: best.weight, reps: best.reps, unit: best.unit, e1rm: Math.round(e1rm(best)), date: best.loggedAt.slice(0, 10), isNew });
  }
  return out.sort((a, b) => Number(b.isNew) - Number(a.isNew) || b.date.localeCompare(a.date));
}
