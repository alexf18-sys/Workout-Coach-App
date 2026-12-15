import type { Day, Exercise, PlannedExercise, Settings } from '../db/types';

/** One exercise in today's workout, resolved to the machine version for the chosen gym. */
export interface PlanItem {
  exercise: Exercise;
  planned?: PlannedExercise; // undefined for an exercise added during the workout
  blockIndex: number;
}
export interface PlanBlock { letter: string; items: PlanItem[]; }

/** Set counts logged this session, by exercise id. */
export type Counts = Record<string, number>;

export function resolveExercise(movement: string, exercises: Exercise[], gymId?: string): Exercise | undefined {
  const versions = exercises.filter((e) => e.movement === movement);
  return versions.find((e) => gymId && e.gymId === gymId) ?? versions.find((e) => !e.gymId) ?? versions[0];
}

/** Builds the workout from the day, plus a final block for exercises added during the session. */
export function buildPlan(day: Day, exercises: Exercise[], gymId: string | undefined, extraIds: string[]): PlanBlock[] {
  const blocks: PlanBlock[] = day.blocks.map((b, blockIndex) => ({
    letter: b.letter,
    items: b.items.flatMap((planned) => {
      const exercise = resolveExercise(planned.movement, exercises, gymId);
      return exercise ? [{ exercise, planned, blockIndex }] : [];
    }),
  }));
  const planned = new Set(blocks.flatMap((b) => b.items.map((i) => i.exercise.id)));
  const extras = extraIds.filter((id) => !planned.has(id))
    .map((id) => exercises.find((e) => e.id === id))
    .filter((e): e is Exercise => !!e);
  if (extras.length) {
    blocks.push({ letter: '+', items: extras.map((exercise) => ({ exercise, blockIndex: blocks.length })) });
  }
  return blocks;
}

const done = (counts: Counts, item: PlanItem) => counts[item.exercise.id] ?? 0;
const sets = (item: PlanItem) => item.planned?.sets ?? 0;
const unfinished = (counts: Counts, item: PlanItem) => done(counts, item) < sets(item);

export function findItem(plan: PlanBlock[], exerciseId: string): PlanItem | undefined {
  return plan.flatMap((b) => b.items).find((i) => i.exercise.id === exerciseId);
}

/** Rest after a round, from the user's default rest times; heavy lifts get the heavy rest. */
export function exerciseRestSec(item: PlanItem, settings: Settings): number {
  if (item.planned?.restSec !== undefined) return item.planned.restSec;
  if (item.exercise.isHeavy) return settings.heavyRestSec;
  // Seeded exercises carry 60 s (isolation) or 90 s (compound) as their default.
  return item.exercise.defaultRestSec >= 90 ? settings.compoundRestSec : settings.isolationRestSec;
}

export function roundRestSec(block: PlanBlock, settings: Settings): number {
  return Math.max(...block.items.map((i) => exerciseRestSec(i, settings)));
}

export function allPlannedDone(plan: PlanBlock[], counts: Counts): boolean {
  return plan.every((b) => b.items.every((i) => !unfinished(counts, i)));
}

/** First unfinished exercise in a later block, then in an earlier one (skipped blocks). */
function firstUnfinishedOutside(plan: PlanBlock[], counts: Counts, blockIndex: number): PlanItem | undefined {
  const order = [...plan.slice(blockIndex + 1), ...plan.slice(0, blockIndex)];
  return order.flatMap((b) => b.items).find((i) => unfinished(counts, i));
}

export interface Advance {
  nextId: string;           // exercise to select
  restSec: number;
  rest: 'transition' | 'round';
}

/**
 * Where to go after logging a set of `loggedId` (counts already include that set).
 * A partner in the block with fewer sets done gets the short transition rest; otherwise the
 * round rest starts and the first unfinished exercise in the block (or the next block) is selected.
 */
export function advance(plan: PlanBlock[], counts: Counts, loggedId: string, settings: Settings): Advance {
  const item = findItem(plan, loggedId)!;
  const block = plan[item.blockIndex];
  const others = [
    ...block.items.slice(block.items.indexOf(item) + 1),
    ...block.items.slice(0, block.items.indexOf(item)),
  ];
  const partner = others.find((o) => unfinished(counts, o) && done(counts, o) < done(counts, item));
  if (partner) {
    return { nextId: partner.exercise.id, restSec: settings.transitionRestSec, rest: 'transition' };
  }
  const restSec = roundRestSec(block, settings);
  const next = block.items.find((i) => unfinished(counts, i)) ?? firstUnfinishedOutside(plan, counts, item.blockIndex);
  return { nextId: next?.exercise.id ?? loggedId, restSec, rest: 'round' };
}

/**
 * On an exercise's second-to-last set, the exercise that follows once it is finished:
 * a block partner that has more sets to go, otherwise the next unfinished block.
 * Returns undefined when no heads-up applies, and null when nothing is left after it.
 */
export function lookAhead(plan: PlanBlock[], counts: Counts, currentId: string): PlanItem | null | undefined {
  const item = findItem(plan, currentId);
  if (!item?.planned || item.planned.sets < 2 || done(counts, item) !== item.planned.sets - 2) return undefined;
  const after = { ...counts, [currentId]: item.planned.sets };
  const block = plan[item.blockIndex];
  const partner = block.items.find((i) => i !== item && sets(i) > item.planned!.sets && unfinished(after, i));
  return partner ?? firstUnfinishedOutside(plan, after, item.blockIndex) ?? null;
}
