import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CoachDB } from '../db/db';
import { ensureSeeded } from '../db/seed';
import { activeDays, nextDay } from '../db/queries';
import { addDay, blankExercise, deleteDay, deleteGym, move, moveDay, relabel, renameMovement } from './edit';

let db: CoachDB;
beforeEach(async () => { db = new CoachDB(`test-${crypto.randomUUID()}`); await ensureSeeded(db); });
afterEach(async () => { await db.delete(); });

const names = async () => (await activeDays(db)).map((d) => d.name);

describe('program editing', () => {
  it('relabels blocks by position and moves items', () => {
    expect(relabel([{ letter: 'C', items: [], roundRestSec: 60 }, { letter: 'A', items: [], roundRestSec: 60 }]).map((b) => b.letter))
      .toEqual(['A', 'B']);
    expect(move([1, 2, 3], 0, 1)).toEqual([2, 1, 3]);
    expect(move([1, 2, 3], 0, -1)).toEqual([1, 2, 3]);
  });

  it('reorders, adds and deletes days, and the rotation follows', async () => {
    const [upperA, lowerA] = await activeDays(db);
    await moveDay(db, lowerA.id, -1);
    expect((await names())[0]).toBe('Lower A (squat focus)');
    expect((await nextDay(db))?.name).toBe('Lower A (squat focus)');

    const id = await addDay(db, 'Arms');
    expect((await names()).at(-1)).toBe('Arms');
    await deleteDay(db, upperA.id);
    expect((await activeDays(db)).map((d) => d.order)).toEqual([0, 1, 2, 3]);
    expect((await activeDays(db)).some((d) => d.id === id)).toBe(true);
  });

  it('renames a movement in every exercise version and every day', async () => {
    await db.exercises.add(blankExercise('Seated row', 'someGym'));
    await renameMovement(db, 'Seated row', 'Cable row');
    expect(await db.exercises.where('movement').equals('Cable row').count()).toBe(2);
    const planned = (await activeDays(db)).flatMap((d) => d.blocks.flatMap((b) => b.items.map((i) => i.movement)));
    expect(planned).not.toContain('Seated row');
    expect(planned.filter((m) => m === 'Cable row')).toHaveLength(2);
  });

  it('keeps a gym that still has machine versions, and the last gym', async () => {
    const [first] = await db.gyms.toArray();
    expect(await deleteGym(db, first.id)).toBe(false);
    await db.gyms.add({ id: 'b', name: 'Gym B' });
    await db.exercises.add(blankExercise('Seated row', 'b'));
    expect(await deleteGym(db, 'b')).toBe(false);
    await db.exercises.where('gymId').equals('b').delete();
    expect(await deleteGym(db, 'b')).toBe(true);
  });
});
