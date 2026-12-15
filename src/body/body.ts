import type { CoachDB } from '../db/db';
import type { BodyLog, Unit } from '../db/types';

// The body log is stored metric. With lb the app shows inches; with kg it shows centimetres.
export const LB_PER_KG = 2.2046226;
export const CM_PER_IN = 2.54;
export const lengthUnit = (unit: Unit) => (unit === 'lb' ? 'in' : 'cm');
const round1 = (n: number) => Math.round(n * 10) / 10;

export const kgTo = (kg: number, unit: Unit) => round1(unit === 'lb' ? kg * LB_PER_KG : kg);
export const kgFrom = (v: number, unit: Unit) => (unit === 'lb' ? v / LB_PER_KG : v);
export const cmTo = (cm: number, unit: Unit) => round1(unit === 'lb' ? cm / CM_PER_IN : cm);
export const cmFrom = (v: number, unit: Unit) => (unit === 'lb' ? v * CM_PER_IN : v);

/** Local calendar day as YYYY-MM-DD. */
export function dayKey(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/**
 * US Navy body fat estimate from tape measurements (inch formulas). Women also need hips.
 * Returns undefined when a measurement is missing or the numbers can't be right.
 */
export function navyBodyFat(sex: 'm' | 'f' | undefined, heightCm?: number, waistCm?: number, neckCm?: number, hipsCm?: number): number | undefined {
  if (!sex || !heightCm || !waistCm || !neckCm) return undefined;
  const h = heightCm / CM_PER_IN, w = waistCm / CM_PER_IN, n = neckCm / CM_PER_IN;
  let pct: number;
  if (sex === 'm') {
    if (w - n <= 0) return undefined;
    pct = 86.01 * Math.log10(w - n) - 70.041 * Math.log10(h) + 36.76;
  } else {
    if (!hipsCm) return undefined;
    const hip = hipsCm / CM_PER_IN;
    if (w + hip - n <= 0) return undefined;
    pct = 163.205 * Math.log10(w + hip - n) - 97.684 * Math.log10(h) - 78.387;
  }
  return pct > 2 && pct < 70 ? round1(pct) : undefined;
}

export type BodyField = Exclude<keyof BodyLog, 'date' | 'typed'>;

/**
 * Saves the fields of one day. Typed values replace what is there and are remembered as typed;
 * imported values only fill fields the user hasn't typed. Blank fields are left alone.
 */
export async function saveBodyDay(db: CoachDB, date: string, values: Partial<Record<BodyField, number>>, source: 'typed' | 'import'): Promise<void> {
  await db.transaction('rw', db.bodyLogs, async () => {
    const old: BodyLog = (await db.bodyLogs.get(date)) ?? { date };
    const typed = new Set(old.typed ?? []);
    const next: BodyLog = { ...old };
    for (const [k, v] of Object.entries(values) as [BodyField, number | undefined][]) {
      if (v === undefined || !Number.isFinite(v)) continue;
      if (source === 'import' && typed.has(k)) continue;
      next[k] = v;
      if (source === 'typed') typed.add(k);
    }
    next.typed = [...typed];
    await db.bodyLogs.put(next);
  });
}

/** Body fat for a day: the typed or imported number, else the tape estimate. */
export function bodyFatFor(log: BodyLog, sex?: 'm' | 'f', heightCm?: number): { pct: number; estimated: boolean } | undefined {
  if (log.bodyFatPct !== undefined) return { pct: log.bodyFatPct, estimated: false };
  const pct = navyBodyFat(sex, heightCm, log.waistCm, log.neckCm, log.hipsCm);
  return pct === undefined ? undefined : { pct, estimated: true };
}

/** Average of the readings from the 7 days ending on each date (days without a reading are skipped). */
export function sevenDayAverage(points: { date: string; value: number }[]): { date: string; value: number; avg: number }[] {
  const sorted = [...points].sort((a, b) => a.date.localeCompare(b.date));
  return sorted.map((p) => {
    const end = new Date(p.date + 'T12:00:00');
    const start = new Date(end);
    start.setDate(start.getDate() - 6);
    const from = dayKey(start);
    const win = sorted.filter((q) => q.date >= from && q.date <= p.date);
    return { ...p, avg: round1(win.reduce((s, q) => s + q.value, 0) / win.length) };
  });
}
