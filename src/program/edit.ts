import type { CoachDB } from '../db/db';
import { activeDays } from '../db/queries';
import type { Block, Day, Exercise, PlannedExercise } from '../db/types';

/** Blocks are lettered A, B, C… by position. */
export function relabel(blocks: Block[]): Block[] {
  return blocks.map((b, i) => ({ ...b, letter: String.fromCharCode(65 + i) }));
}

export function move<T>(list: T[], index: number, by: -1 | 1): T[] {
  const to = index + by;
  if (to < 0 || to >= list.length) return list;
  const next = [...list];
  [next[index], next[to]] = [next[to], next[index]];
  return next;
}

export function newPlanned(movement: string): PlannedExercise {
  return { movement, sets: 3, repMin: 8, repMax: 12, targetRir: 2 };
}

export async function saveBlocks(db: CoachDB, dayId: string, blocks: Block[]): Promise<void> {
  await db.days.update(dayId, { blocks: relabel(blocks) });
}

/** Moves a day up or down the rotation and renumbers every day 0..n-1. */
export async function moveDay(db: CoachDB, dayId: string, by: -1 | 1): Promise<void> {
  const days = await activeDays(db);
  const reordered = move(days, days.findIndex((d) => d.id === dayId), by);
  await db.transaction('rw', db.days, () => Promise.all(reordered.map((d, order) => db.days.update(d.id, { order }))));
}

export async function addDay(db: CoachDB, name: string): Promise<string> {
  const days = await activeDays(db);
  const program = (await db.programs.toArray()).find((p) => p.active)!;
  const day: Day = { id: crypto.randomUUID(), programId: program.id, name, order: days.length, blocks: [] };
  await db.days.add(day);
  return day.id;
}

export async function deleteDay(db: CoachDB, dayId: string): Promise<void> {
  await db.days.delete(dayId);
  const days = await activeDays(db);
  await Promise.all(days.map((d, order) => db.days.update(d.id, { order })));
}

/** Renames a movement everywhere: every gym version of it and every day that plans it. */
export async function renameMovement(db: CoachDB, from: string, to: string): Promise<void> {
  if (!to.trim() || from === to) return;
  await db.transaction('rw', db.exercises, db.days, async () => {
    await db.exercises.where('movement').equals(from).modify({ movement: to });
    for (const day of await db.days.toArray()) {
      if (!day.blocks.some((b) => b.items.some((i) => i.movement === from))) continue;
      await db.days.update(day.id, {
        blocks: day.blocks.map((b) => ({ ...b, items: b.items.map((i) => (i.movement === from ? { ...i, movement: to } : i)) })),
      });
    }
  });
}

/** A gym can be removed only when no machine version is tied to it. */
export async function deleteGym(db: CoachDB, gymId: string): Promise<boolean> {
  if ((await db.exercises.where('gymId').equals(gymId).count()) > 0) return false;
  if ((await db.gyms.count()) <= 1) return false;
  await db.gyms.delete(gymId);
  return true;
}

export function blankExercise(movement: string, gymId?: string): Exercise {
  return {
    id: crypto.randomUUID(), name: movement, movement, equipment: 'machine', increment: 5,
    primaryMuscles: [], secondaryMuscles: [], defaultRestSec: 90, isHeavy: false, ...(gymId ? { gymId } : {}),
  };
}
