import { type CoachDB, SINGLETON } from '../db/db';
import { activeDays, getSettings, updateSettings } from '../db/queries';
import type { Day, GoalProfile, PlanAction, PlanChange } from '../db/types';
import { catalogEntry, toExercise } from './catalog';
import type { GeneratedPlan } from './generate';
import type { CoachData, Suggestion } from './triggers';
import { weekStart } from './progression';

export async function loadCoachData(db: CoachDB, now = new Date()): Promise<CoachData> {
  return {
    days: await activeDays(db),
    sessions: (await db.sessions.orderBy('startedAt').reverse().toArray()).filter((s) => s.finishedAt),
    sets: await db.setLogs.toArray(),
    exercises: await db.exercises.toArray(),
    profile: await db.goalProfile.get(SINGLETON),
    now,
  };
}

/** Adds a stored exercise for a catalog movement the user doesn't have yet. */
async function ensureExercise(db: CoachDB, movement: string, heavy = false): Promise<void> {
  if ((await db.exercises.where('movement').equals(movement).count()) > 0) return;
  const c = catalogEntry(movement);
  if (c) await db.exercises.add(toExercise(c, heavy));
}

async function editItems(db: CoachDB, days: Day[], edit: (d: Day) => Day): Promise<void> {
  await Promise.all(days.map((d) => db.days.put(edit(d))));
}

export async function applyAction(db: CoachDB, action: PlanAction): Promise<void> {
  const days = await activeDays(db);
  const mapItems = (fn: (i: Day['blocks'][number]['items'][number]) => typeof i) => (d: Day): Day =>
    ({ ...d, blocks: d.blocks.map((b) => ({ ...b, items: b.items.map(fn) })) });
  switch (action.type) {
    case 'swap':
      await ensureExercise(db, action.to);
      await editItems(db, days, mapItems((i) => (i.movement === action.movement ? { ...i, movement: action.to } : i)));
      break;
    case 'set-reps':
      await editItems(db, days, mapItems((i) => (i.movement === action.movement ? { ...i, repMin: action.repMin, repMax: action.repMax } : i)));
      break;
    case 'add-set':
    case 'remove-set': {
      // Only the first day that plans it changes.
      const day = days.find((d) => d.blocks.some((b) => b.items.some((i) => i.movement === action.movement)));
      if (!day) return;
      let done = false;
      await db.days.put(mapItems((i) => {
        if (done || i.movement !== action.movement) return i;
        done = true;
        return { ...i, sets: Math.max(1, i.sets + (action.type === 'add-set' ? 1 : -1)) };
      })(day));
      break;
    }
    case 'easy-week':
      await updateSettings(db, { easyWeekUntil: new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString() });
      break;
    case 'none':
      break;
  }
}

/** Stores the suggestion with its reason; the plan changes only on Accept. */
export async function decide(db: CoachDB, s: Suggestion, accept: boolean, now = new Date()): Promise<void> {
  const change: PlanChange = {
    id: crypto.randomUUID(), createdAt: now.toISOString(), kind: s.kind, trigger: s.trigger, proposal: s.proposal,
    status: accept ? 'accepted' : 'skipped', decidedAt: now.toISOString(), action: s.action,
  };
  await db.planChanges.add(change);
  if (accept) await applyAction(db, s.action);
}

/** Replaces the active program with a generated one. The old program and its sessions stay in History. */
export async function adoptPlan(db: CoachDB, plan: GeneratedPlan, name: string): Promise<void> {
  await db.transaction('rw', db.programs, db.days, db.exercises, async () => {
    for (const p of await db.programs.toArray()) if (p.active) await db.programs.update(p.id, { active: false });
    const programId = crypto.randomUUID();
    await db.programs.add({ id: programId, name, active: true });
    for (const m of new Set(plan.days.flatMap((d) => d.blocks.flatMap((b) => b.items.map((i) => i.movement))))) {
      await ensureExercise(db, m, plan.heavy.includes(m));
    }
    await db.days.bulkAdd(plan.days.map((d, order) => ({ id: crypto.randomUUID(), programId, name: d.name, order, blocks: d.blocks })));
  });
}

export async function saveProfile(db: CoachDB, profile: GoalProfile): Promise<void> {
  await db.goalProfile.put(profile, SINGLETON);
}

export const FOUR_WEEKS = 28 * 24 * 3600 * 1000;
export const BLOCK_WEEKS = 10; // a training block runs 8–12 weeks

/** What the 4-week and block-end checks need to know. */
export async function reviewsDue(db: CoachDB, now = new Date()) {
  const profile = await db.goalProfile.get(SINGLETON);
  const settings = await getSettings(db);
  if (!profile) return { onboarding: true, goalCheck: false, blockEnd: false, weeklyCheck: false };
  const program = (await db.programs.toArray()).find((p) => p.active);
  const lastReplan = (await db.planChanges.toArray()).filter((c) => c.kind === 'block-end' && c.decidedAt)
    .map((c) => Date.parse(c.decidedAt!)).sort().at(-1) ?? Date.parse(profile.updatedAt);
  return {
    onboarding: false,
    goalCheck: Date.parse(profile.nextReviewAt) <= now.getTime(),
    blockEnd: !!program && now.getTime() - lastReplan >= BLOCK_WEEKS * 7 * 24 * 3600 * 1000,
    weeklyCheck: settings.lastWeeklyCheck !== mondayIso(now),
  };
}

export const mondayIso = (now: Date) => weekStart(now).toISOString().slice(0, 10);
