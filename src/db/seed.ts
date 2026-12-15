import { type CoachDB, SINGLETON } from './db';
import type { Block, Day, Exercise, Muscle, PlannedExercise, Settings } from './types';

export const DEFAULT_SETTINGS: Settings = {
  unit: 'lb',
  alert: 'flash',
  keepAwake: true,
  transitionRestSec: 30,
  isolationRestSec: 60,
  compoundRestSec: 90,
  heavyRestSec: 150,
  theme: 'system',
  mainLifts: ['Bench press', 'Squat', 'Leg press', 'Incline dumbbell press', 'Seated row', 'Lat pulldown'],
};

type Kind = 'heavy' | 'compound' | 'isolation';
const REST: Record<Kind, number> = { heavy: 150, compound: 90, isolation: 60 };
const RIR: Record<Kind, number> = { heavy: 2, compound: 2, isolation: 1 };

// One entry per movement in the default program. Weights are in lb (the default unit).
const CATALOG: [string, Exercise['equipment'], number, Muscle[], Muscle[], Kind, string?][] = [
  ['Bench press', 'barbell', 5, ['chest'], ['triceps', 'shoulders'], 'heavy'],
  ['Lat pulldown', 'cable', 5, ['back'], ['biceps'], 'compound'],
  ['Incline dumbbell press', 'dumbbell', 5, ['chest'], ['shoulders', 'triceps'], 'compound'],
  ['Seated row', 'cable', 5, ['back'], ['biceps'], 'compound'],
  ['Lateral raise', 'dumbbell', 5, ['shoulders'], [], 'isolation'],
  ['Overhead triceps extension', 'cable', 5, ['triceps'], [], 'isolation'],
  ['Dumbbell curl', 'dumbbell', 5, ['biceps'], ['forearms'], 'isolation'],
  ['Face pull', 'cable', 5, ['shoulders'], ['back'], 'isolation'],
  ['Squat', 'barbell', 5, ['quads', 'glutes'], ['core'], 'heavy'],
  ['Single-leg Romanian deadlift', 'dumbbell', 5, ['hamstrings', 'glutes'], ['core'], 'compound', 'Reps are per leg'],
  ['Seated leg curl', 'machine', 5, ['hamstrings'], [], 'isolation'],
  ['Calf raise', 'machine', 5, ['calves'], [], 'isolation'],
  ['Seated dumbbell shoulder press', 'dumbbell', 5, ['shoulders'], ['triceps'], 'compound'],
  ['Rope pushdown', 'cable', 5, ['triceps'], [], 'isolation'],
  ['Hammer curl', 'dumbbell', 5, ['biceps', 'forearms'], [], 'isolation'],
  ['Leg press', 'machine', 10, ['quads', 'glutes'], [], 'compound'],
];

const kindOf = new Map(CATALOG.map(([name, , , , , kind]) => [name, kind]));

// [movement, sets, repMin, repMax]; each inner array is one block (a superset when it has 2+ items).
type Row = [string, number, number, number];
export const DEFAULT_DAYS: { name: string; blocks: Row[][] }[] = [
  { name: 'Upper A (bench focus)', blocks: [
    [['Bench press', 4, 4, 6], ['Lat pulldown', 4, 6, 8]],
    [['Incline dumbbell press', 2, 8, 10], ['Seated row', 3, 8, 10]],
    [['Lateral raise', 3, 12, 15], ['Overhead triceps extension', 3, 10, 12]],
    [['Dumbbell curl', 3, 10, 12], ['Face pull', 3, 12, 15]],
  ] },
  { name: 'Lower A (squat focus)', blocks: [
    [['Squat', 4, 4, 6]],
    [['Single-leg Romanian deadlift', 3, 6, 8]],
    [['Seated leg curl', 3, 8, 12]],
    [['Calf raise', 5, 10, 12], ['Lateral raise', 2, 12, 15]],
  ] },
  { name: 'Upper B (incline and overhead focus)', blocks: [
    [['Incline dumbbell press', 4, 6, 10], ['Seated row', 4, 8, 10]],
    [['Seated dumbbell shoulder press', 3, 6, 10], ['Lat pulldown', 3, 8, 10]],
    [['Lateral raise', 3, 12, 15], ['Rope pushdown', 3, 10, 12]],
    [['Hammer curl', 3, 8, 10], ['Face pull', 3, 12, 15]],
  ] },
  { name: 'Lower B (leg press focus)', blocks: [
    [['Leg press', 4, 10, 12]],
    [['Single-leg Romanian deadlift', 3, 8, 10]],
    [['Seated leg curl', 3, 8, 12]],
    [['Calf raise', 5, 10, 12], ['Lateral raise', 2, 12, 15]],
  ] },
];

function toBlock(rows: Row[], i: number): Block {
  const items: PlannedExercise[] = rows.map(([movement, sets, repMin, repMax]) => ({
    movement, sets, repMin, repMax, targetRir: RIR[kindOf.get(movement)!],
  }));
  // Round rest follows the most demanding exercise in the block.
  const roundRestSec = Math.max(...rows.map(([m]) => REST[kindOf.get(m)!]));
  return { letter: String.fromCharCode(65 + i), items, roundRestSec };
}

/** Seeds the default gym, exercises, program and settings once. Safe to call on every start. */
export async function ensureSeeded(db: CoachDB): Promise<void> {
  await db.transaction('rw', [db.gyms, db.exercises, db.programs, db.days, db.settings], async () => {
    if ((await db.programs.count()) > 0) return;

    await db.gyms.add({ id: crypto.randomUUID(), name: 'My gym' });
    await db.exercises.bulkAdd(CATALOG.map(([name, equipment, increment, primary, secondary, kind, cue]) => ({
      id: crypto.randomUUID(),
      name,
      movement: name,
      equipment,
      increment,
      primaryMuscles: primary,
      secondaryMuscles: secondary,
      defaultRestSec: REST[kind],
      isHeavy: kind === 'heavy',
      ...(cue ? { cue } : {}),
    })));

    const programId = crypto.randomUUID();
    await db.programs.add({ id: programId, name: 'Default 4-day upper/lower', active: true });
    await db.days.bulkAdd(DEFAULT_DAYS.map((d, order): Day => ({
      id: crypto.randomUUID(), programId, name: d.name, order, blocks: d.blocks.map(toBlock),
    })));

    if (!(await db.settings.get(SINGLETON))) await db.settings.put(DEFAULT_SETTINGS, SINGLETON);
  });
}
