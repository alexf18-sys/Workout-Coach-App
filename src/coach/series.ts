import type { SetLog, Unit } from '../db/types';
import { e1rm, working } from './progression';

const LB_PER_KG = 2.20462;
export const toUnit = (weight: number, from: Unit, to: Unit) =>
  from === to ? weight : from === 'kg' ? weight * LB_PER_KG : weight / LB_PER_KG;

export interface Point { date: string; top: number; e1rm: number }
export interface Summary { latest: Point; best: Point; change: number; points: Point[] }

const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * One point per session: the heaviest working weight, and the best estimated 1-rep max.
 * Warm-ups are left out and every weight is shown in the chosen unit.
 */
export function exerciseSeries(sets: SetLog[], unit: Unit): Summary | undefined {
  const bySession = new Map<string, SetLog[]>();
  for (const s of working(sets)) bySession.set(s.sessionId, [...(bySession.get(s.sessionId) ?? []), s]);
  const points = [...bySession.values()].map((ss) => {
    const conv = ss.map((s) => ({ weight: toUnit(s.weight, s.unit, unit), reps: s.reps }));
    return {
      date: ss.map((s) => s.loggedAt).sort()[0],
      top: round1(Math.max(...conv.map((s) => s.weight))),
      e1rm: round1(Math.max(...conv.map(e1rm))),
    };
  }).sort((a, b) => a.date.localeCompare(b.date));
  if (!points.length) return undefined;
  const best = points.reduce((b, p) => (p.e1rm > b.e1rm ? p : b));
  return { latest: points.at(-1)!, best, change: round1(points.at(-1)!.e1rm - points[0].e1rm), points };
}

/** Weight steps are stored in lb. In kg they are halved: 5 lb → 2.5 kg, 10 lb → 5 kg. */
export const stepIn = (incrementLb: number, unit: Unit) => (unit === 'kg' ? incrementLb / 2 : incrementLb);

/** Sets shown in the chosen unit, rounded to the exercise's step, so targets work after switching lb and kg. */
export function setsInUnit(sets: SetLog[], unit: Unit, step: number): SetLog[] {
  return sets.map((s) => (s.unit === unit ? s
    : { ...s, unit, weight: Math.round(toUnit(s.weight, s.unit, unit) / step) * step }));
}
