import type { Block, GoalProfile, PlannedExercise } from '../db/types';
import { CATALOG, type Area, type CatalogEntry, type Gear, type Pattern } from './catalog';

type Slot = [Pattern, Pattern?];
interface Template { name: string; blocks: Slot[]; variant: 0 | 1; sport?: boolean }

const UPPER: Slot[] = [['h-push', 'v-pull'], ['v-push', 'h-pull'], ['side-delt', 'triceps'], ['biceps', 'rear-delt'], ['core'], ['h-push']];
const UPPER_B: Slot[] = [['v-push', 'h-pull'], ['h-push', 'v-pull'], ['side-delt', 'triceps'], ['biceps', 'rear-delt'], ['core'], ['h-pull']];
const LOWER: Slot[] = [['squat'], ['hinge'], ['ham-iso', 'quad-iso'], ['calf', 'core'], ['single-leg'], ['side-delt']];
const LOWER_B: Slot[] = [['hinge'], ['single-leg'], ['ham-iso', 'quad-iso'], ['calf', 'core'], ['squat'], ['side-delt']];
const FULL_A: Slot[] = [['squat'], ['h-push', 'h-pull'], ['hinge'], ['v-push', 'v-pull'], ['side-delt', 'biceps'], ['triceps', 'calf']];
const FULL_B: Slot[] = [['hinge'], ['v-push', 'v-pull'], ['single-leg'], ['h-push', 'h-pull'], ['rear-delt', 'triceps'], ['core', 'calf']];
const FULL_C: Slot[] = [['squat'], ['h-push', 'v-pull'], ['single-leg'], ['v-push', 'h-pull'], ['biceps', 'triceps'], ['core']];
const SPORT: Slot[] = [['power'], ['single-leg', 'h-pull'], ['lateral', 'h-push'], ['core'], ['side-delt', 'rear-delt'], ['calf']];
const FOCUS: Slot[] = [['h-push', 'h-pull'], ['side-delt', 'rear-delt'], ['biceps', 'triceps'], ['calf', 'core'], ['v-pull'], ['quad-iso']];

function templates(p: GoalProfile): Template[] {
  const sport = p.goals.includes('sport');
  const extra = (n: number): Template => sport
    ? { name: `${p.sport ? `${p.sport} ` : 'Sport '}day${n > 1 ? ` ${n}` : ''}`, blocks: SPORT, variant: 0, sport: true }
    : { name: `Focus day${n > 1 ? ` ${n}` : ''}`, blocks: FOCUS, variant: n > 1 ? 1 : 0 };
  const ul: Template[] = [
    { name: 'Upper A', blocks: UPPER, variant: 0 }, { name: 'Lower A', blocks: LOWER, variant: 0 },
    { name: 'Upper B', blocks: UPPER_B, variant: 1 }, { name: 'Lower B', blocks: LOWER_B, variant: 1 },
  ];
  switch (Math.min(6, Math.max(2, p.daysPerWeek))) {
    case 2: return [{ name: 'Full body A', blocks: FULL_A, variant: 0 }, { name: 'Full body B', blocks: FULL_B, variant: 1 }];
    case 3: return [{ name: 'Full body A', blocks: FULL_A, variant: 0 }, { name: 'Full body B', blocks: FULL_B, variant: 1 },
      { name: 'Full body C', blocks: FULL_C, variant: 1 }];
    case 4: return ul;
    case 5: return [...ul, extra(1)];
    default: return [...ul, extra(1), extra(2)];
  }
}

/** Blocks per day for the session length; the lowest-priority blocks (last in a template) go first. */
export const BLOCKS_FOR_MINUTES: Record<number, number> = { 30: 2, 45: 3, 60: 4, 75: 5, 90: 6 };
const blocksFor = (minutes: number) => BLOCKS_FOR_MINUTES[minutes] ?? (minutes < 45 ? 2 : minutes >= 90 ? 6 : 4);

export function candidates(p: GoalProfile, pattern: Pattern): CatalogEntry[] {
  const gear: Gear[] = ['bodyweight', ...p.equipment];
  const avoid = p.avoid.map((a) => a.area as Area);
  const ok = CATALOG.filter((c) => c.pattern === pattern && gear.includes(c.gear)
    && !c.stresses.some((s) => avoid.includes(s)) && !p.dislikes.includes(c.movement));
  return [...ok.filter((c) => p.likes.includes(c.movement)), ...ok.filter((c) => !p.likes.includes(c.movement))];
}

interface Dose { sets: number; repMin: number; repMax: number; targetRir: number; restSec?: number }

function dose(p: GoalProfile, c: CatalogEntry, main: boolean): Dose {
  const top = p.goals[0] ?? 'health';
  const sets = p.experience === 'new' ? (main ? 3 : 2) : p.experience === 'experienced' ? (main ? 4 : 3) : 3;
  const rir = c.compound ? 2 : 1;
  if (c.pattern === 'power') return { sets: 3, repMin: 3, repMax: 5, targetRir: 3 };
  if (!c.compound) {
    const iso = top === 'strength' ? [10, 12] : top === 'health' ? [12, 15] : [10, 15];
    return { sets, repMin: iso[0], repMax: iso[1], targetRir: rir, ...(top === 'fat-loss' ? { restSec: 45 } : {}) };
  }
  const range = top === 'strength' ? (main ? [4, 6] : [6, 8])
    : top === 'sport' ? (main ? [5, 8] : [6, 10])
    : top === 'health' ? [8, 12]
    : main ? [6, 10] : [8, 12];
  const restSec = top === 'fat-loss' ? (main ? 90 : 60) : undefined;
  return { sets, repMin: range[0], repMax: range[1], targetRir: rir, ...(restSec ? { restSec } : {}) };
}

export interface GeneratedDay { name: string; blocks: Block[] }
export interface GeneratedPlan { days: GeneratedDay[]; heavy: string[] }

/** Builds a program from the goal answers. Pure: nothing is stored until the user accepts it. */
export function generatePlan(p: GoalProfile): GeneratedPlan {
  const heavy = new Set<string>();
  const days = templates(p).map((t) => {
    const used = new Set<string>();
    const pick = (pattern: Pattern, unilateral: boolean) => {
      const list = candidates(p, pattern).filter((c) => !used.has(c.movement));
      const pool = unilateral ? [...list.filter((c) => c.unilateral), ...list] : list;
      const c = pool[Math.min(t.variant, pool.length - 1)] ?? pool[0];
      if (c) used.add(c.movement);
      return c;
    };
    // The sport sits in the 2nd goal too: the first blocks favour single-arm and single-leg work.
    const blocks = t.blocks.slice(0, blocksFor(p.minutesPerSession)).flatMap((slot, bi): Block[] => {
      const items: PlannedExercise[] = slot.filter((x): x is Pattern => !!x).flatMap((pattern) => {
        const c = pick(pattern, !!t.sport && pattern !== 'power');
        if (!c) return [];
        const main = bi === 0 && c.compound;
        if (main && p.goals[0] === 'strength' && c.gear === 'barbell') heavy.add(c.movement);
        const d = dose(p, c, main);
        return [{ movement: c.movement, ...d }];
      });
      return items.length ? [{ letter: '', items, roundRestSec: 90 }] : [];
    }).map((b, i) => ({ ...b, letter: String.fromCharCode(65 + i) }));
    return { name: t.name, blocks };
  });
  return { days, heavy: [...heavy] };
}
