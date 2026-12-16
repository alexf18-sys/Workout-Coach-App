import type { CoachDB } from '../db/db';
import type { Unit } from '../db/types';
import { dayKey, kgFrom, saveBodyDay, type BodyField } from '../body/body';

/**
 * Apple Health sync through Shortcuts. A web app can't read Health, so a Shortcut reads it and
 * hands the app a line such as `date=2026-12-16&weight=180.2&unit=lb&steps=8432&rhr=55`, either by
 * opening the app's #health link or through the clipboard.
 */
export const HEALTH_SHORTCUT = 'Workout Coach Health';
export const WORKOUT_SHORTCUT = 'Workout Coach Log Workout';

const KEYS: Record<string, BodyField> = {
  weight: 'weightKg',
  bodyfat: 'bodyFatPct',
  steps: 'steps',
  sleep: 'sleepH',
  rhr: 'restingHr',
  active: 'activeKcal',
  calories: 'kcalEaten',
  protein: 'proteinG',
};

/** Reads a number the way Shortcuts writes it: "8,432", "180.2 lb", "7,5". */
function num(raw: string): number | undefined {
  let s = raw.trim().match(/-?[\d.,]+/)?.[0];
  if (!s) return undefined;
  s = /^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s) ? s.replace(/,/g, '') : s.replace(',', '.');
  const n = Number(s);
  return Number.isFinite(n) ? n : undefined;
}

export interface HealthDay { date: string; values: Partial<Record<BodyField, number>> }

/** Parses the Shortcut's text. Returns undefined when it holds no Health values. */
export function parseHealthText(text: string, appUnit: Unit, today = dayKey()): HealthDay | undefined {
  const q = text.includes('?') ? text.slice(text.indexOf('?') + 1) : text.replace(/^#?health/, '');
  const params = new URLSearchParams(q.trim().replace(/\s*\n\s*/g, '&'));
  const get = (k: string) => {
    for (const [key, v] of params) if (key.trim().toLowerCase() === k) return v;
    return undefined;
  };
  const rawUnit = get('unit') ?? get('weight')?.match(/\b(lb|lbs|kg)\b/i)?.[1];
  const unit: Unit = rawUnit ? (/kg/i.test(rawUnit) ? 'kg' : 'lb') : appUnit;
  const values: HealthDay['values'] = {};
  for (const [key, field] of Object.entries(KEYS)) {
    const raw = get(key);
    let v = raw === undefined ? undefined : num(raw);
    if (v === undefined || v <= 0) continue;
    if (field === 'weightKg') v = kgFrom(v, unit);
    if (field === 'bodyFatPct' && v <= 1) v *= 100;
    if (field === 'sleepH' && v > 24) v /= 60; // minutes
    if (field === 'steps' || field === 'restingHr' || field === 'activeKcal' || field === 'kcalEaten' || field === 'proteinG') v = Math.round(v);
    else v = Math.round(v * 100) / 100;
    values[field] = v;
  }
  if (Object.keys(values).length === 0) return undefined;
  const date = get('date')?.trim().slice(0, 10);
  return { date: date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : today, values };
}

const LABELS: Record<BodyField, string> = {
  weightKg: 'weight', bodyFatPct: 'body fat', steps: 'steps', sleepH: 'sleep', restingHr: 'resting heart rate',
  activeKcal: 'active calories', kcalEaten: 'calories', proteinG: 'protein', waistCm: 'waist', neckCm: 'neck', hipsCm: 'hips',
};

/** Saves the Shortcut's values into the body log and says what came in. Typed values are kept. */
export async function importHealthText(db: CoachDB, text: string, appUnit: Unit): Promise<string> {
  const day = parseHealthText(text, appUnit);
  if (!day) return 'No Health values found. Run the Health shortcut first, then try again.';
  const typed = new Set((await db.bodyLogs.get(day.date))?.typed ?? []);
  await saveBodyDay(db, day.date, day.values, 'import');
  const names = (Object.keys(day.values) as BodyField[]).filter((k) => !typed.has(k)).map((k) => LABELS[k]);
  if (names.length === 0) return 'Nothing new from Apple Health: you already typed those values in.';
  return `Synced ${names.join(', ')} from Apple Health for ${day.date === dayKey() ? 'today' : day.date}.`;
}

/** The last sync message, so the Body tab can show it after the app opened from a #health link. */
export const lastSync = { message: '' };

/** Opens a Shortcut by name, optionally passing it text. */
export function shortcutUrl(name: string, text?: string): string {
  const base = `shortcuts://run-shortcut?name=${encodeURIComponent(name)}`;
  return text === undefined ? base : `${base}&input=text&text=${encodeURIComponent(text)}`;
}

const localTime = (iso: string) => {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${dayKey(d)} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

/** The text handed to the Log Workout shortcut: a dictionary with local start/end times and minutes. */
export function workoutForHealth(startedAt: string, finishedAt: string, title: string): string {
  const minutes = Math.max(1, Math.round((Date.parse(finishedAt) - Date.parse(startedAt)) / 60000));
  return JSON.stringify({ start: localTime(startedAt), end: localTime(finishedAt), minutes, title });
}
