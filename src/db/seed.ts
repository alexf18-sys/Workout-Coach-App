import { type CoachDB, SINGLETON } from './db';
import type { Block, Day, Exercise, Muscle, PlannedExercise, Settings } from './types';

/** Bump when the starting program changes, so phones that already have the app get it once. */
export const PROGRAM_REVISION = 1;

export const DEFAULT_SETTINGS: Settings = {
  unit: 'lb',
  alert: 'flash',
  keepAwake: true,
  transitionRestSec: 30,
  isolationRestSec: 60,
  compoundRestSec: 90,
  heavyRestSec: 150,
  theme: 'system',
  mainLifts: ['Bench press', 'Incline dumbbell press', 'Lat pulldown', 'Low row', 'Box squat', 'Single-leg Romanian deadlift'],
  programRevision: PROGRAM_REVISION,
};

type Kind = 'heavy' | 'compound' | 'isolation';
const REST: Record<Kind, number> = { heavy: 150, compound: 90, isolation: 60 };
const RIR: Record<Kind, number> = { heavy: 2, compound: 2, isolation: 1 };

// One entry per movement in the starting program. Weights are in lb (the default unit).
const CATALOG: [string, Exercise['equipment'], number, Muscle[], Muscle[], Kind, string?][] = [
  ['Bench press', 'barbell', 5, ['chest'], ['triceps', 'shoulders'], 'heavy', 'Set the safety bars'],
  ['Lat pulldown', 'cable', 5, ['back'], ['biceps'], 'compound'],
  ['Incline dumbbell press', 'dumbbell', 5, ['chest'], ['shoulders', 'triceps'], 'compound', 'Weight is per hand'],
  ['Low row', 'machine', 10, ['back'], ['biceps'], 'compound'],
  ['Lateral raise', 'dumbbell', 2.5, ['shoulders'], [], 'isolation', 'Weight is per hand'],
  ['Overhead triceps extension', 'cable', 5, ['triceps'], [], 'isolation'],
  ['Dumbbell curl', 'dumbbell', 5, ['biceps'], ['forearms'], 'isolation', 'Palms up. Weight is per hand'],
  ['Face pull', 'cable', 5, ['shoulders'], ['back'], 'isolation'],
  ['Box squat', 'barbell', 10, ['quads', 'glutes'], ['core'], 'heavy', 'Brace before each rep: big breath into the belly, hold it tight'],
  ['Single-leg Romanian deadlift', 'dumbbell', 5, ['hamstrings', 'glutes'], ['core'], 'compound', 'Back foot on a bench. Reps are per leg'],
  ['Seated leg curl', 'machine', 5, ['hamstrings'], [], 'isolation', 'Pause at the top'],
  ['Calf raise', 'dumbbell', 5, ['calves'], [], 'isolation', 'Weight is per hand. Pause top and bottom, 3 seconds down'],
  ['Seated dumbbell shoulder press', 'dumbbell', 5, ['shoulders'], ['triceps'], 'compound', 'Weight is per hand'],
  ['Rope pushdown', 'cable', 5, ['triceps'], [], 'isolation'],
  ['Hammer curl', 'dumbbell', 5, ['biceps', 'forearms'], [], 'isolation', 'Weight is per hand'],
  ['Leg press', 'machine', 10, ['quads', 'glutes'], [], 'compound', 'Weight is plates per side. Knees track over toes'],
];

const kindOf = new Map(CATALOG.map(([name, , , , , kind]) => [name, kind]));

// [movement, sets, repMin, repMax, next target weight]; each inner array is one block
// (a superset when it has 2+ items). Targets are the lifter's current working weights.
type Row = [string, number, number, number, number?];
export const PROGRAM_NAME = '4-day upper/lower';
export const DEFAULT_DAYS: { name: string; blocks: Row[][] }[] = [
  { name: 'Upper A (bench focus)', blocks: [
    [['Bench press', 4, 4, 6, 145], ['Lat pulldown', 4, 6, 8, 160]],
    [['Incline dumbbell press', 2, 8, 10, 60], ['Low row', 3, 8, 10, 180]],
    [['Lateral raise', 3, 12, 15, 17.5], ['Overhead triceps extension', 3, 10, 12, 40]],
    [['Dumbbell curl', 3, 10, 12, 25], ['Face pull', 3, 12, 15, 45]],
  ] },
  { name: 'Lower A (squat focus)', blocks: [
    [['Box squat', 4, 4, 6, 185]],
    [['Single-leg Romanian deadlift', 3, 8, 10, 53]],
    [['Seated leg curl', 3, 8, 12, 60]],
    [['Calf raise', 5, 10, 12, 35], ['Lateral raise', 2, 12, 15, 17.5]],
  ] },
  { name: 'Upper B (incline and overhead focus)', blocks: [
    [['Incline dumbbell press', 4, 6, 10, 60], ['Low row', 4, 8, 10, 180]],
    [['Seated dumbbell shoulder press', 3, 6, 10, 40], ['Lat pulldown', 3, 8, 10, 150]],
    [['Lateral raise', 3, 12, 15, 17.5], ['Rope pushdown', 3, 10, 12, 40]],
    [['Hammer curl', 3, 8, 10, 30], ['Face pull', 3, 12, 15, 45]],
  ] },
  { name: 'Lower B (leg press focus)', blocks: [
    [['Leg press', 4, 10, 12, 90]],
    [['Single-leg Romanian deadlift', 3, 8, 10, 53]],
    [['Seated leg curl', 3, 8, 12, 60]],
    [['Calf raise', 5, 10, 12, 35], ['Lateral raise', 2, 12, 15, 17.5]],
  ] },
];

function toBlock(rows: Row[], i: number): Block {
  const items: PlannedExercise[] = rows.map(([movement, sets, repMin, repMax, targetWeight]) => ({
    movement, sets, repMin, repMax, targetRir: RIR[kindOf.get(movement)!],
    ...(targetWeight !== undefined ? { targetWeight } : {}),
  }));
  // Round rest follows the most demanding exercise in the block.
  const roundRestSec = Math.max(...rows.map(([m]) => REST[kindOf.get(m)!]));
  return { letter: String.fromCharCode(65 + i), items, roundRestSec };
}

const toExercise = ([name, equipment, increment, primary, secondary, kind, cue]: (typeof CATALOG)[number]): Exercise => ({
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
});

async function addProgram(db: CoachDB, withWeights = true): Promise<void> {
  const programId = crypto.randomUUID();
  await db.programs.add({ id: programId, name: PROGRAM_NAME, active: true });
  await db.days.bulkAdd(DEFAULT_DAYS.map((d, order): Day => ({
    id: crypto.randomUUID(), programId, name: d.name, order,
    blocks: d.blocks.map(toBlock).map((b) => withWeights ? b
      : { ...b, items: b.items.map(({ targetWeight: _, ...it }) => it) }),
  })));
}

/**
 * For a phone set up before the tailored program: adds it as the active program (the old one and
 * every logged workout stay in History), adds any missing exercises, and fills in their cues.
 * Runs once; a fresh install already starts on the current revision.
 */
export async function ensureProgramRevision(db: CoachDB): Promise<boolean> {
  return db.transaction('rw', [db.exercises, db.programs, db.days, db.settings], async () => {
    const stored = await db.settings.get(SINGLETON);
    if (!stored || (stored.programRevision ?? 0) >= PROGRAM_REVISION) return false;
    const existing = await db.exercises.toArray();
    for (const row of CATALOG) {
      const versions = existing.filter((e) => e.movement === row[0]);
      if (!versions.length) await db.exercises.add(toExercise(row));
      const cue = row[6];
      for (const v of versions) {
        if (!v.cue && cue) await db.exercises.update(v.id, { cue });
        if (row[5] === 'heavy' && !v.isHeavy) await db.exercises.update(v.id, { isHeavy: true });
      }
    }
    for (const p of await db.programs.toArray()) if (p.active) await db.programs.update(p.id, { active: false });
    await addProgram(db);
    await db.settings.put({ ...stored, mainLifts: DEFAULT_SETTINGS.mainLifts, programRevision: PROGRAM_REVISION }, SINGLETON);
    return true;
  });
}

/** Seeds the default gym, exercises, program and settings once. Safe to call on every start. */
/** First open of a profile. Profiles added later start the program with blank weights. */
export async function ensureSeeded(db: CoachDB, withWeights = true): Promise<void> {
  await db.transaction('rw', [db.gyms, db.exercises, db.programs, db.days, db.settings], async () => {
    if ((await db.programs.count()) > 0) return;

    await db.gyms.add({ id: crypto.randomUUID(), name: 'My gym' });
    await db.exercises.bulkAdd(CATALOG.map(toExercise));
    await addProgram(db, withWeights);

    if (!(await db.settings.get(SINGLETON))) await db.settings.put(DEFAULT_SETTINGS, SINGLETON);
  });
}
