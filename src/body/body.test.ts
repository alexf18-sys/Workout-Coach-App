import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CoachDB } from '../db/db';
import { bodyFatFor, cmFrom, cmTo, dayKey, kgFrom, kgTo, navyBodyFat, saveBodyDay, sevenDayAverage } from './body';

let db: CoachDB;
beforeEach(() => { db = new CoachDB(`test-${crypto.randomUUID()}`); });
afterEach(async () => { await db.delete(); });

describe('units', () => {
  it('round-trips lb and inches through the metric store', () => {
    expect(kgTo(kgFrom(180, 'lb'), 'lb')).toBe(180);
    expect(cmTo(cmFrom(33.5, 'lb'), 'lb')).toBe(33.5);
    expect(kgTo(80, 'kg')).toBe(80);
    expect(cmTo(85, 'kg')).toBe(85);
  });
  it('uses the local day', () => {
    expect(dayKey(new Date(2026, 0, 5, 23, 30))).toBe('2026-01-05');
  });
});

describe('navy body fat', () => {
  const inch = (n: number) => n * 2.54;
  it('matches the published formula for a man', () => {
    // 70 in tall, 34 in waist, 15 in neck: about 17.5%
    expect(navyBodyFat('m', inch(70), inch(34), inch(15))).toBeCloseTo(17.5, 1);
  });
  it('needs hips for a woman', () => {
    expect(navyBodyFat('f', inch(65), inch(30), inch(13))).toBeUndefined();
    expect(navyBodyFat('f', inch(65), inch(30), inch(13), inch(38))).toBeCloseTo(28.6, 1);
  });
  it('returns nothing for missing or impossible numbers', () => {
    expect(navyBodyFat(undefined, inch(70), inch(34), inch(15))).toBeUndefined();
    expect(navyBodyFat('m', inch(70), inch(14), inch(15))).toBeUndefined();
  });
  it('prefers a logged number over the estimate', () => {
    const log = { date: '2026-12-01', bodyFatPct: 17, waistCm: inch(34), neckCm: inch(15) };
    expect(bodyFatFor(log, 'm', inch(70))).toEqual({ pct: 17, estimated: false });
    expect(bodyFatFor({ ...log, bodyFatPct: undefined }, 'm', inch(70))?.estimated).toBe(true);
  });
});

describe('saving a day', () => {
  it('merges fields and keeps typed values when an import arrives', async () => {
    await saveBodyDay(db, '2026-12-01', { weightKg: 80 }, 'typed');
    await saveBodyDay(db, '2026-12-01', { weightKg: 81, steps: 9000 }, 'import');
    expect(await db.bodyLogs.get('2026-12-01')).toMatchObject({ weightKg: 80, steps: 9000, typed: ['weightKg'] });
    await saveBodyDay(db, '2026-12-01', { steps: 10000 }, 'typed');
    expect(await db.bodyLogs.get('2026-12-01')).toMatchObject({ weightKg: 80, steps: 10000 });
  });
  it('ignores blank fields', async () => {
    await saveBodyDay(db, '2026-12-02', { weightKg: 80 }, 'typed');
    await saveBodyDay(db, '2026-12-02', { weightKg: undefined, sleepH: 7 }, 'typed');
    expect(await db.bodyLogs.get('2026-12-02')).toMatchObject({ weightKg: 80, sleepH: 7 });
  });
});

describe('7-day average', () => {
  it('averages the readings in the 7 days ending on each date', () => {
    const out = sevenDayAverage([
      { date: '2026-12-01', value: 80 },
      { date: '2026-12-03', value: 82 },
      { date: '2026-12-08', value: 78 },
    ]);
    expect(out.map((p) => p.avg)).toEqual([80, 81, 80]);
  });
});
