import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CoachDB } from './db';
import { DEFAULT_SETTINGS, ensureSeeded } from './seed';
import { activeDays, getSettings, nextDay, updateSettings } from './queries';

let db: CoachDB;
beforeEach(async () => {
  db = new CoachDB(`test-${crypto.randomUUID()}`);
  await ensureSeeded(db);
});
afterEach(async () => { await db.delete(); });

const summary = (days: Awaited<ReturnType<typeof activeDays>>) => days.map((d) => ({
  name: d.name,
  blocks: d.blocks.map((b) => `${b.letter}: ` + b.items.map((i) => `${i.movement} ${i.sets}x${i.repMin}-${i.repMax}`).join(' + ')),
}));

describe('seed', () => {
  it('creates one active program with the four default days in rotation order', async () => {
    const programs = await db.programs.toArray();
    expect(programs).toHaveLength(1);
    expect(programs[0].active).toBe(true);
    expect(summary(await activeDays(db))).toEqual([
      { name: 'Upper A (bench focus)', blocks: [
        'A: Bench press 4x4-6 + Lat pulldown 4x6-8',
        'B: Incline dumbbell press 2x8-10 + Seated row 3x8-10',
        'C: Lateral raise 3x12-15 + Overhead triceps extension 3x10-12',
        'D: Dumbbell curl 3x10-12 + Face pull 3x12-15',
      ] },
      { name: 'Lower A (squat focus)', blocks: [
        'A: Squat 4x4-6',
        'B: Single-leg Romanian deadlift 3x6-8',
        'C: Seated leg curl 3x8-12',
        'D: Calf raise 5x10-12 + Lateral raise 2x12-15',
      ] },
      { name: 'Upper B (incline and overhead focus)', blocks: [
        'A: Incline dumbbell press 4x6-10 + Seated row 4x8-10',
        'B: Seated dumbbell shoulder press 3x6-10 + Lat pulldown 3x8-10',
        'C: Lateral raise 3x12-15 + Rope pushdown 3x10-12',
        'D: Hammer curl 3x8-10 + Face pull 3x12-15',
      ] },
      { name: 'Lower B (leg press focus)', blocks: [
        'A: Leg press 4x10-12',
        'B: Single-leg Romanian deadlift 3x8-10',
        'C: Seated leg curl 3x8-12',
        'D: Calf raise 5x10-12 + Lateral raise 2x12-15',
      ] },
    ]);
  });

  it('leaves every target weight blank', async () => {
    const items = (await activeDays(db)).flatMap((d) => d.blocks.flatMap((b) => b.items));
    expect(items.every((i) => i.targetWeight === undefined)).toBe(true);
  });

  it('has an exercise for every planned movement', async () => {
    const movements = new Set((await db.exercises.toArray()).map((e) => e.movement));
    const planned = (await activeDays(db)).flatMap((d) => d.blocks.flatMap((b) => b.items.map((i) => i.movement)));
    for (const m of planned) expect(movements).toContain(m);
  });

  it('tags only bench press and squat as heavy, with the 2–3 min rest', async () => {
    const heavy = (await db.exercises.toArray()).filter((e) => e.isHeavy);
    expect(heavy.map((e) => e.movement).sort()).toEqual(['Bench press', 'Squat']);
    expect(heavy.every((e) => e.defaultRestSec >= 120 && e.defaultRestSec <= 180)).toBe(true);
  });

  it('sets round rest from the most demanding exercise in the block', async () => {
    const [upperA, lowerA] = await activeDays(db);
    expect(upperA.blocks.map((b) => b.roundRestSec)).toEqual([150, 90, 60, 60]);
    expect(lowerA.blocks.map((b) => b.roundRestSec)).toEqual([150, 90, 60, 60]);
  });

  it('seeds one gym and default settings', async () => {
    expect(await db.gyms.count()).toBe(1);
    expect(await getSettings(db)).toEqual(DEFAULT_SETTINGS);
  });

  it('does nothing when run again', async () => {
    await ensureSeeded(db);
    expect(await db.programs.count()).toBe(1);
    expect(await db.days.count()).toBe(4);
    expect(await db.gyms.count()).toBe(1);
  });

  it('does not reset settings the user changed', async () => {
    await updateSettings(db, { unit: 'kg', keepAwake: false });
    await ensureSeeded(db);
    expect(await getSettings(db)).toMatchObject({ unit: 'kg', keepAwake: false, transitionRestSec: 30 });
  });

  it('opens a table for every record type', () => {
    expect(db.tables.map((t) => t.name).sort()).toEqual([
      'days', 'exercises', 'goalProfile', 'gyms', 'planChanges', 'programs', 'sessions', 'setLogs', 'settings',
    ]);
  });
});

describe('nextDay', () => {
  it('starts with the first day and follows the last finished session, wrapping around', async () => {
    const days = await activeDays(db);
    expect((await nextDay(db))?.name).toBe(days[0].name);

    await db.sessions.add({ id: 's1', dayId: days[3].id, startedAt: '2026-12-01T10:00:00Z', finishedAt: '2026-12-01T11:00:00Z' });
    expect((await nextDay(db))?.name).toBe(days[0].name);

    await db.sessions.add({ id: 's2', dayId: days[1].id, startedAt: '2026-12-03T10:00:00Z', finishedAt: '2026-12-03T11:00:00Z' });
    expect((await nextDay(db))?.name).toBe(days[2].name);
  });

  it('ignores a session that was never finished', async () => {
    const days = await activeDays(db);
    await db.sessions.add({ id: 's1', dayId: days[0].id, startedAt: '2026-12-01T10:00:00Z' });
    expect((await nextDay(db))?.name).toBe(days[0].name);
  });
});
