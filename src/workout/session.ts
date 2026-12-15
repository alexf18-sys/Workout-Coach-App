import type { CoachDB } from '../db/db';
import type { Session, SetLog } from '../db/types';

export async function startSession(db: CoachDB, dayId: string, gymId: string | undefined): Promise<string> {
  const id = crypto.randomUUID();
  await db.sessions.add({ id, dayId, gymId, startedAt: new Date().toISOString() });
  return id;
}

/** The most recent session that was started but not finished. */
export async function openSession(db: CoachDB): Promise<Session | undefined> {
  return (await db.sessions.orderBy('startedAt').reverse().toArray()).find((s) => !s.finishedAt);
}

export async function sessionSets(db: CoachDB, sessionId: string): Promise<SetLog[]> {
  return (await db.setLogs.where('sessionId').equals(sessionId).toArray())
    .sort((a, b) => a.loggedAt.localeCompare(b.loggedAt));
}

/** The last working set of an exercise from an earlier session, used to pre-fill the draft. */
export async function lastSetBefore(db: CoachDB, exerciseId: string, sessionId: string): Promise<SetLog | undefined> {
  return (await db.setLogs.where('exerciseId').equals(exerciseId).toArray())
    .filter((s) => s.sessionId !== sessionId && !s.isWarmup)
    .sort((a, b) => b.loggedAt.localeCompare(a.loggedAt))[0];
}

/** Writes the set straight to storage so a reload or crash loses nothing. */
export async function logSet(db: CoachDB, set: Omit<SetLog, 'id' | 'loggedAt' | 'setIndex'>): Promise<SetLog> {
  return db.transaction('rw', db.setLogs, async () => {
    const existing = await db.setLogs.where('sessionId').equals(set.sessionId).toArray();
    const setIndex = existing.filter((s) => s.exerciseId === set.exerciseId).length;
    // Keep loggedAt strictly increasing within a session so "most recent set" is never ambiguous.
    const latest = Math.max(0, ...existing.map((s) => Date.parse(s.loggedAt)));
    const loggedAt = new Date(Math.max(Date.now(), latest + 1)).toISOString();
    const row: SetLog = { ...set, id: crypto.randomUUID(), setIndex, loggedAt };
    await db.setLogs.add(row);
    return row;
  });
}

/** Removes the most recent set of the session and returns it so its values can be restored. */
export async function undoLastSet(db: CoachDB, sessionId: string): Promise<SetLog | undefined> {
  const last = (await sessionSets(db, sessionId)).at(-1);
  if (last) await db.setLogs.delete(last.id);
  return last;
}

export async function finishSession(db: CoachDB, sessionId: string): Promise<void> {
  await db.sessions.update(sessionId, { finishedAt: new Date().toISOString() });
}

export async function updateSet(db: CoachDB, id: string, patch: Partial<Pick<SetLog, 'weight' | 'reps' | 'rir' | 'note'>>): Promise<void> {
  await db.setLogs.update(id, patch);
}

export async function deleteSet(db: CoachDB, id: string): Promise<void> {
  await db.setLogs.delete(id);
}

export interface HistoryRow {
  session: Session;
  dayName: string;
  gymName?: string;
  setCount: number;
  minutes: number;
}

/** Finished sessions, newest first. Everything shown is computed from the stored sets. */
export async function historyList(db: CoachDB): Promise<HistoryRow[]> {
  const sessions = (await db.sessions.orderBy('startedAt').reverse().toArray()).filter((s) => s.finishedAt);
  const [days, gyms] = await Promise.all([db.days.toArray(), db.gyms.toArray()]);
  return Promise.all(sessions.map(async (session) => ({
    session,
    dayName: days.find((d) => d.id === session.dayId)?.name ?? 'Deleted day',
    gymName: gyms.find((g) => g.id === session.gymId)?.name,
    setCount: await db.setLogs.where('sessionId').equals(session.id).count(),
    minutes: Math.round((Date.parse(session.finishedAt!) - Date.parse(session.startedAt)) / 60000),
  })));
}
