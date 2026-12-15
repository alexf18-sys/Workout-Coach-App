import type { Exercise, Muscle } from '../db/types';

/** What a movement is for, so the generator can fill a slot and find a swap that trains the same muscles. */
export type Pattern =
  | 'squat' | 'hinge' | 'single-leg' | 'h-push' | 'v-push' | 'h-pull' | 'v-pull'
  | 'quad-iso' | 'ham-iso' | 'calf' | 'side-delt' | 'rear-delt' | 'biceps' | 'triceps' | 'core'
  | 'lateral' | 'power';

export type Gear = 'barbell' | 'dumbbell' | 'cable' | 'machine' | 'bodyweight';
export type Area = 'shoulder' | 'elbow' | 'wrist' | 'lower back' | 'hip' | 'knee' | 'ankle' | 'neck';
export const AREAS: Area[] = ['shoulder', 'elbow', 'wrist', 'lower back', 'hip', 'knee', 'ankle', 'neck'];

export interface CatalogEntry {
  movement: string;
  pattern: Pattern;
  gear: Gear;
  primary: Muscle[];
  secondary: Muscle[];
  compound: boolean;
  /** Body areas this loads hard; skipped when the lifter avoids that area. */
  stresses: Area[];
  unilateral?: boolean;
  increment: number;
}

const e = (movement: string, pattern: Pattern, gear: Gear, primary: Muscle[], secondary: Muscle[],
  compound: boolean, stresses: Area[], extra: Partial<CatalogEntry> = {}): CatalogEntry =>
  ({ movement, pattern, gear, primary, secondary, compound, stresses, increment: gear === 'machine' ? 10 : 5, ...extra });

/** Listed in order of preference within each pattern. */
export const CATALOG: CatalogEntry[] = [
  e('Squat', 'squat', 'barbell', ['quads', 'glutes'], ['core'], true, ['knee', 'lower back']),
  e('Box squat', 'squat', 'barbell', ['quads', 'glutes'], ['core'], true, ['knee', 'lower back']),
  e('Leg press', 'squat', 'machine', ['quads', 'glutes'], [], true, ['knee']),
  e('Goblet squat', 'squat', 'dumbbell', ['quads', 'glutes'], ['core'], true, ['knee']),
  e('Romanian deadlift', 'hinge', 'barbell', ['hamstrings', 'glutes'], ['back'], true, ['lower back']),
  e('Dumbbell Romanian deadlift', 'hinge', 'dumbbell', ['hamstrings', 'glutes'], ['back'], true, ['lower back']),
  e('Hip thrust', 'hinge', 'barbell', ['glutes'], ['hamstrings'], true, ['hip']),
  e('Glute bridge', 'hinge', 'bodyweight', ['glutes'], ['hamstrings'], false, []),
  e('Single-leg Romanian deadlift', 'single-leg', 'dumbbell', ['hamstrings', 'glutes'], ['core'], true, ['ankle'], { unilateral: true }),
  e('Bulgarian split squat', 'single-leg', 'dumbbell', ['quads', 'glutes'], [], true, ['knee'], { unilateral: true }),
  e('Step-up', 'single-leg', 'dumbbell', ['quads', 'glutes'], [], true, ['knee'], { unilateral: true }),
  e('Bench press', 'h-push', 'barbell', ['chest'], ['triceps', 'shoulders'], true, ['shoulder']),
  e('Incline dumbbell press', 'h-push', 'dumbbell', ['chest'], ['shoulders', 'triceps'], true, ['shoulder']),
  e('Machine chest press', 'h-push', 'machine', ['chest'], ['triceps', 'shoulders'], true, []),
  e('Push-up', 'h-push', 'bodyweight', ['chest'], ['triceps', 'shoulders'], true, ['wrist']),
  e('Single-arm dumbbell press', 'h-push', 'dumbbell', ['chest'], ['triceps', 'core'], true, ['shoulder'], { unilateral: true }),
  e('Seated dumbbell shoulder press', 'v-push', 'dumbbell', ['shoulders'], ['triceps'], true, ['shoulder']),
  e('Machine shoulder press', 'v-push', 'machine', ['shoulders'], ['triceps'], true, ['shoulder']),
  e('Landmine press', 'v-push', 'barbell', ['shoulders'], ['chest', 'triceps'], true, [], { unilateral: true }),
  e('Seated row', 'h-pull', 'cable', ['back'], ['biceps'], true, []),
  e('Low row', 'h-pull', 'machine', ['back'], ['biceps'], true, []),
  e('Chest-supported dumbbell row', 'h-pull', 'dumbbell', ['back'], ['biceps'], true, []),
  e('Single-arm dumbbell row', 'h-pull', 'dumbbell', ['back'], ['biceps'], true, ['lower back'], { unilateral: true }),
  e('Inverted row', 'h-pull', 'bodyweight', ['back'], ['biceps'], true, []),
  e('Lat pulldown', 'v-pull', 'cable', ['back'], ['biceps'], true, ['shoulder']),
  e('Pull-up', 'v-pull', 'bodyweight', ['back'], ['biceps'], true, ['shoulder', 'elbow']),
  e('Single-arm lat pulldown', 'v-pull', 'cable', ['back'], ['biceps'], true, [], { unilateral: true }),
  e('Leg extension', 'quad-iso', 'machine', ['quads'], [], false, ['knee']),
  e('Seated leg curl', 'ham-iso', 'machine', ['hamstrings'], [], false, []),
  e('Nordic curl', 'ham-iso', 'bodyweight', ['hamstrings'], [], false, ['knee']),
  e('Calf raise', 'calf', 'machine', ['calves'], [], false, ['ankle']),
  e('Dumbbell calf raise', 'calf', 'dumbbell', ['calves'], [], false, ['ankle']),
  e('Lateral raise', 'side-delt', 'dumbbell', ['shoulders'], [], false, ['shoulder']),
  e('Cable lateral raise', 'side-delt', 'cable', ['shoulders'], [], false, [], { unilateral: true }),
  e('Face pull', 'rear-delt', 'cable', ['shoulders'], ['back'], false, []),
  e('Reverse fly', 'rear-delt', 'dumbbell', ['shoulders'], ['back'], false, []),
  e('Dumbbell curl', 'biceps', 'dumbbell', ['biceps'], ['forearms'], false, ['elbow']),
  e('Hammer curl', 'biceps', 'dumbbell', ['biceps', 'forearms'], [], false, []),
  e('Cable curl', 'biceps', 'cable', ['biceps'], [], false, ['elbow']),
  e('Rope pushdown', 'triceps', 'cable', ['triceps'], [], false, ['elbow']),
  e('Overhead triceps extension', 'triceps', 'cable', ['triceps'], [], false, ['elbow', 'shoulder']),
  e('Dumbbell skull crusher', 'triceps', 'dumbbell', ['triceps'], [], false, ['elbow']),
  e('Pallof press', 'core', 'cable', ['core'], [], false, []),
  e('Plank', 'core', 'bodyweight', ['core'], [], false, []),
  e('Cable crunch', 'core', 'cable', ['core'], [], false, ['lower back']),
  e('Lateral lunge', 'lateral', 'dumbbell', ['quads', 'glutes'], [], true, ['knee', 'hip'], { unilateral: true }),
  e('Lateral band walk', 'lateral', 'bodyweight', ['glutes'], [], false, []),
  e('Box jump', 'power', 'bodyweight', ['quads', 'glutes'], ['calves'], true, ['knee', 'ankle']),
  e('Medicine ball slam', 'power', 'bodyweight', ['core', 'back'], ['shoulders'], true, ['shoulder']),
  e('Kettlebell swing', 'power', 'dumbbell', ['glutes', 'hamstrings'], ['core'], true, ['lower back']),
];

export const catalogEntry = (movement: string) => CATALOG.find((c) => c.movement === movement);

/** Turns a catalog entry into a stored exercise (any gym). */
export function toExercise(c: CatalogEntry, heavy: boolean): Exercise {
  return {
    id: crypto.randomUUID(), name: c.movement, movement: c.movement, equipment: c.gear, increment: c.increment,
    primaryMuscles: c.primary, secondaryMuscles: c.secondary,
    defaultRestSec: heavy ? 150 : c.compound ? 90 : 60, isHeavy: heavy,
  };
}

/**
 * Another movement that trains the same muscles (same pattern), skipping the given ones and any
 * that load an avoided area. `unilateral` asks for a single-arm or single-leg version.
 */
export function alternative(movement: string, opts: { avoid?: Area[]; exclude?: string[]; unilateral?: boolean; gear?: Gear[] } = {}): CatalogEntry | undefined {
  const from = catalogEntry(movement);
  if (!from) return undefined;
  return CATALOG.find((c) => c.pattern === from.pattern && c.movement !== movement
    && !(opts.exclude ?? []).includes(c.movement)
    && !c.stresses.some((a) => (opts.avoid ?? []).includes(a))
    && (!opts.gear || opts.gear.includes(c.gear))
    && (!opts.unilateral || c.unilateral));
}
