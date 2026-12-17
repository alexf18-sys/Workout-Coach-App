import type { CoachDB } from '../db/db';
import { CM_PER_IN, LB_PER_KG, saveBodyDay, type BodyField } from '../body/body';
import { importWorkouts, type ImportResult } from './imports';

/**
 * The file the Claude app (artifact) version makes with "Send to web app". It names everything,
 * because the web app doesn't have the artifact's exercise list. Weights are lb, lengths inches.
 */
export interface ClaudeTransfer {
  app: 'workout-coach-transfer';
  v: 1;
  person?: string;
  saved?: string;
  workouts: { date: string; title: string; min?: number; ex: { n: string; w?: number | null; r: number[] }[] }[];
  body: ({ date: string } & Partial<Record<'w' | 'wa' | 'ne' | 'hi' | 'bf' | 'sl' | 'st' | 'hr' | 'pr' | 'ae' | 'ce', number>>)[];
}

/** Artifact exercise names that are called something else in this app's program. */
const ALIASES: Record<string, string> = {
  'barbell bench press': 'Bench press',
  'seated cable row': 'Low row',
  'dumbbell lateral raise': 'Lateral raise',
  'overhead cable triceps extension': 'Overhead triceps extension',
  'dumbbell calf raise': 'Calf raise',
  'triceps rope pushdown': 'Rope pushdown',
};

/** The artifact logs leg press as total plates; this app logs plates per side. */
const weightFor = (name: string, w: number) => (/^leg press$/i.test(name) ? w / 2 : w);

/** Reads pasted or saved export text. */
export function parseClaudeText(text: string): unknown {
  try { return JSON.parse(text); } catch { throw new Error('That is not a "Send to web app" export from the Claude app.'); }
}

/** Adds the Claude app's workouts and body log to the current person. Days already logged here are skipped. */
export async function importClaudeApp(db: CoachDB, raw: unknown): Promise<ImportResult & { person?: string }> {
  const t = raw as Partial<ClaudeTransfer> | null;
  if (!t || t.app !== 'workout-coach-transfer' || t.v !== 1 || !Array.isArray(t.workouts) || !Array.isArray(t.body)) {
    throw new Error('This is not a "Send to web app" export from the Claude app.');
  }
  const rows: string[][] = [];
  for (const w of t.workouts) {
    for (const e of w.ex ?? []) {
      const name = ALIASES[e.n.toLowerCase()] ?? e.n;
      for (const reps of e.r ?? []) {
        rows.push([w.date, w.title, name, e.w ? String(weightFor(name, e.w)) : '', String(reps), w.min ? String(w.min) : '']);
      }
    }
  }
  const out: ImportResult = { days: 0, workouts: 0, sets: 0, skipped: 0, files: [] };
  if (rows.length) {
    await importWorkouts(db, ['Date', 'Workout Name', 'Exercise Name', 'Weight (lb)', 'Reps', 'Duration'], rows, 'lb', out);
  }
  for (const b of t.body) {
    if (!/^\d{4}-\d\d-\d\d$/.test(b.date ?? '')) continue;
    const v: Partial<Record<BodyField, number>> = {
      weightKg: b.w && b.w / LB_PER_KG, waistCm: b.wa && b.wa * CM_PER_IN, neckCm: b.ne && b.ne * CM_PER_IN,
      hipsCm: b.hi && b.hi * CM_PER_IN, bodyFatPct: b.bf, sleepH: b.sl, steps: b.st, restingHr: b.hr,
      proteinG: b.pr, activeKcal: b.ae, kcalEaten: b.ce,
    };
    for (const k of Object.keys(v) as BodyField[]) if (typeof v[k] !== 'number' || !v[k]) delete v[k];
    if (Object.keys(v).length) { await saveBodyDay(db, b.date, v, 'import'); out.days++; }
  }
  return { ...out, person: t.person };
}
