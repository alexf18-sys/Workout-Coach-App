import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CoachDB } from '../db/db';
import { saveBodyDay } from '../body/body';
import { importHealthText, parseHealthText, shortcutUrl, workoutForHealth } from './healthSync';

let db: CoachDB;
beforeEach(() => { db = new CoachDB(`test-${crypto.randomUUID()}`); });
afterEach(async () => { await db.delete(); });

describe('parseHealthText', () => {
  it('reads the #health link, converting lb to kg', () => {
    const d = parseHealthText('https://x.github.io/App/#health?date=2026-11-16&weight=180.2&unit=lb&steps=8,432&rhr=55.4&active=512.7', 'kg');
    expect(d?.date).toBe('2026-11-16');
    expect(d?.values.weightKg).toBeCloseTo(81.74, 2);
    expect(d?.values).toMatchObject({ steps: 8432, restingHr: 55, activeKcal: 513 });
  });
  it('reads plain lines, units written on the value, and comma decimals', () => {
    const d = parseHealthText('weight=82,5 kg\nsleep=7,5\nbodyfat=0.18', 'lb', '2026-12-01');
    expect(d).toEqual({ date: '2026-12-01', values: { weightKg: 82.5, sleepH: 7.5, bodyFatPct: 18 } });
  });
  it('uses the app unit when none is given, and treats long sleep as minutes', () => {
    const d = parseHealthText('weight=180&sleep=450', 'lb', '2026-12-01');
    expect(d?.values.weightKg).toBeCloseTo(81.65, 2);
    expect(d?.values.sleepH).toBe(7.5);
  });
  it('ignores text with no Health values, and empty or zero values', () => {
    expect(parseHealthText('hello there', 'lb')).toBeUndefined();
    expect(parseHealthText('weight=&steps=0', 'lb')).toBeUndefined();
  });
});

describe('importHealthText', () => {
  it('fills the body log without replacing typed values', async () => {
    await saveBodyDay(db, '2026-11-16', { weightKg: 80 }, 'typed');
    const msg = await importHealthText(db, 'date=2026-11-16&weight=90&unit=kg&steps=5000', 'kg');
    expect(msg).toBe('Synced steps from Apple Health for 2026-11-16.');
    expect(await db.bodyLogs.get('2026-11-16')).toMatchObject({ weightKg: 80, steps: 5000 });
  });
});

describe('workout to Health', () => {
  it('builds the shortcut link with local times and minutes', () => {
    const text = workoutForHealth(new Date(2026, 11, 16, 6, 5).toISOString(), new Date(2026, 11, 16, 7, 2).toISOString(), 'Lower B');
    expect(JSON.parse(text)).toEqual({ start: '2026-12-16 06:05', end: '2026-12-16 07:02', minutes: 57, title: 'Lower B' });
    expect(shortcutUrl('Workout Coach Log Workout', 'a&b')).toBe('shortcuts://run-shortcut?name=Workout%20Coach%20Log%20Workout&input=text&text=a%26b');
  });
});
