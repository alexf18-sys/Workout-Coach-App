import type { CoachDB } from '../db/db';
import { getSettings, updateSettings } from '../db/queries';
import type { PlanChange } from '../db/types';
import { easyWeekDue, isStalled, working, type SessionSets } from './progression';

const EASY = 'Easy week';
const DAY = 24 * 3600 * 1000;

/** Working sets of an exercise per earlier session, most recent session first. */
export async function exerciseHistory(db: CoachDB, exerciseId: string, excludeSessionId?: string): Promise<SessionSets[]> {
  const sets = working(await db.setLogs.where('exerciseId').equals(exerciseId).toArray())
    .filter((s) => s.sessionId !== excludeSessionId);
  const bySession = new Map<string, SessionSets>();
  for (const s of sets.sort((a, b) => a.loggedAt.localeCompare(b.loggedAt))) {
    bySession.set(s.sessionId, [...(bySession.get(s.sessionId) ?? []), s]);
  }
  return [...bySession.values()].sort((a, b) => b[0].loggedAt.localeCompare(a[0].loggedAt));
}

/** History of a movement across all its gym versions, most recent session first. */
export async function movementHistory(db: CoachDB, movement: string): Promise<SessionSets[]> {
  const versions = await db.exercises.where('movement').equals(movement).toArray();
  const all = (await Promise.all(versions.map((v) => exerciseHistory(db, v.id)))).flat();
  return all.sort((a, b) => b[0].loggedAt.localeCompare(a[0].loggedAt));
}

export function easyWeekActive(easyWeekUntil: string | undefined, now: Date): boolean {
  return !!easyWeekUntil && Date.parse(easyWeekUntil) > now.getTime();
}

/** The reason to suggest an easy week now, or undefined. Asks at most once a week. */
export async function easyWeekSuggestion(db: CoachDB, now: Date): Promise<string | undefined> {
  const settings = await getSettings(db);
  if (easyWeekActive(settings.easyWeekUntil, now)) return undefined;
  const decided = (await db.planChanges.toArray())
    .filter((c) => c.trigger.startsWith(EASY) && c.decidedAt)
    .sort((a, b) => b.decidedAt!.localeCompare(a.decidedAt!));
  if (decided[0] && now.getTime() - Date.parse(decided[0].decidedAt!) < 7 * DAY) return undefined;

  const lastAccepted = decided.find((c) => c.status === 'accepted');
  const firstSession = (await db.sessions.orderBy('startedAt').toArray()).find((s) => s.finishedAt);
  const since = lastAccepted ? new Date(lastAccepted.decidedAt!) : firstSession ? new Date(firstSession.startedAt) : undefined;

  let stalled = 0;
  for (const m of settings.mainLifts) if (isStalled(await movementHistory(db, m))) stalled++;
  return easyWeekDue(since, now, stalled);
}

/** Stores the decision with its reason; accepting starts 7 days at half the sets. */
export async function decideEasyWeek(db: CoachDB, reason: string, accept: boolean, now = new Date()): Promise<void> {
  const change: PlanChange = {
    id: crypto.randomUUID(),
    createdAt: now.toISOString(),
    kind: 'weekly',
    trigger: `${EASY}: ${reason}`,
    proposal: 'Easy week: same weights, half the sets for 7 days.',
    status: accept ? 'accepted' : 'skipped',
    decidedAt: now.toISOString(),
  };
  await db.planChanges.add(change);
  if (accept) await updateSettings(db, { easyWeekUntil: new Date(now.getTime() + 7 * DAY).toISOString() });
}
