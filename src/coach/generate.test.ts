import { describe, expect, it } from 'vitest';
import type { GoalProfile } from '../db/types';
import { catalogEntry } from './catalog';
import { BLOCKS_FOR_MINUTES, generatePlan } from './generate';

const base: GoalProfile = {
  goals: ['muscle'], experience: 'some', daysPerWeek: 4, minutesPerSession: 60, gymIds: [],
  equipment: ['barbell', 'dumbbell', 'cable', 'machine'], avoid: [], likes: [], dislikes: [],
  updatedAt: '2026-12-15T00:00:00Z', nextReviewAt: '2027-01-12T00:00:00Z',
};

const PROFILES: Record<string, GoalProfile> = {
  '2-day beginner': { ...base, goals: ['health', 'muscle'], experience: 'new', daysPerWeek: 2, minutesPerSession: 45,
    equipment: ['dumbbell', 'machine'] },
  '3-day fat loss': { ...base, goals: ['fat-loss', 'muscle'], daysPerWeek: 3, minutesPerSession: 45,
    avoid: [{ area: 'knee', note: 'old ACL' }], dislikes: ['Bulgarian split squat'] },
  '4-day strength': { ...base, goals: ['strength', 'muscle'], experience: 'experienced', daysPerWeek: 4, minutesPerSession: 75,
    avoid: [{ area: 'shoulder' }] },
  '5-day sport': { ...base, goals: ['sport', 'strength'], sport: 'basketball', daysPerWeek: 5, minutesPerSession: 60,
    equipment: ['dumbbell', 'cable'] },
};

const movements = (plan: ReturnType<typeof generatePlan>) => plan.days.flatMap((d) => d.blocks.flatMap((b) => b.items));

describe('plan generator: every sample profile fits its days, minutes, equipment and limits', () => {
  for (const [label, profile] of Object.entries(PROFILES)) {
    it(label, () => {
      const plan = generatePlan(profile);
      expect(plan.days).toHaveLength(profile.daysPerWeek);
      for (const d of plan.days) {
        expect(d.blocks.length).toBeGreaterThanOrEqual(2);
        expect(d.blocks.length).toBeLessThanOrEqual(BLOCKS_FOR_MINUTES[profile.minutesPerSession]);
        expect(d.blocks.map((b) => b.letter).join('')).toBe('ABCDEF'.slice(0, d.blocks.length));
        for (const b of d.blocks) expect(b.items.length).toBeLessThanOrEqual(3);
        const names = d.blocks.flatMap((b) => b.items.map((i) => i.movement));
        expect(new Set(names).size).toBe(names.length); // no repeats within a day
      }
      for (const item of movements(plan)) {
        const c = catalogEntry(item.movement)!;
        expect(['bodyweight', ...profile.equipment]).toContain(c.gear);
        for (const a of profile.avoid) expect(c.stresses).not.toContain(a.area);
        expect(profile.dislikes).not.toContain(item.movement);
        expect(item.repMin).toBeLessThanOrEqual(item.repMax);
      }
    });
  }

  it('2-day beginner: full body twice, fewer sets', () => {
    const plan = generatePlan(PROFILES['2-day beginner']);
    expect(plan.days.map((d) => d.name)).toEqual(['Full body A', 'Full body B']);
    expect(Math.max(...movements(plan).map((i) => i.sets))).toBeLessThanOrEqual(3);
    expect(plan.heavy).toEqual([]);
  });

  it('3-day fat loss: three full-body days with shorter rests, nothing that loads the knee', () => {
    const plan = generatePlan(PROFILES['3-day fat loss']);
    expect(plan.days).toHaveLength(3);
    expect(movements(plan).every((i) => i.restSec !== undefined && i.restSec <= 90)).toBe(true);
    expect(movements(plan).map((i) => i.movement)).not.toContain('Squat');
  });

  it('4-day strength: upper/lower, main lifts at 4–6 tagged heavy, 5 blocks for 75 minutes', () => {
    const plan = generatePlan(PROFILES['4-day strength']);
    expect(plan.days.map((d) => d.name)).toEqual(['Upper A', 'Lower A', 'Upper B', 'Lower B']);
    expect(plan.days.every((d) => d.blocks.length === 5)).toBe(true);
    const lowerMain = plan.days[1].blocks[0].items[0];
    expect(lowerMain).toMatchObject({ movement: 'Squat', repMin: 4, repMax: 6, sets: 4 });
    expect(plan.heavy).toContain('Squat');
    expect(movements(plan).map((i) => i.movement)).not.toContain('Bench press'); // shoulder avoided
  });

  it('5-day sport: upper/lower plus a sport day with power, side-to-side and single-limb work', () => {
    const plan = generatePlan(PROFILES['5-day sport']);
    expect(plan.days.map((d) => d.name)).toEqual(['Upper A', 'Lower A', 'Upper B', 'Lower B', 'basketball day']);
    const sport = plan.days[4].blocks.flatMap((b) => b.items.map((i) => catalogEntry(i.movement)!));
    expect(sport.some((c) => c.pattern === 'power')).toBe(true);
    expect(sport.some((c) => c.pattern === 'lateral')).toBe(true);
    expect(sport.filter((c) => c.unilateral).length).toBeGreaterThanOrEqual(2);
  });

  it('puts liked exercises first', () => {
    const plan = generatePlan({ ...base, likes: ['Machine chest press'] });
    expect(plan.days[0].blocks[0].items[0].movement).toBe('Machine chest press');
  });
});
