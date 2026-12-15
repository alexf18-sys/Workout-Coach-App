import { CoachDB } from '../db/db';
import type { Unit } from '../db/types';
import { dbName, type Profile } from '../profiles';
import { toUnit } from './series';

export interface Standing {
  profile: Profile;
  workouts: number;      // finished in the last 7 days
  sets: number;          // working sets in the last 7 days
  volume: number;        // weight × reps in the last 7 days, in the viewer's unit
  month: number;         // workouts finished in the last 28 days
}

/** This week's numbers for one person's database. */
export async function standingFor(db: CoachDB, profile: Profile, unit: Unit, now = new Date()): Promise<Standing> {
  const since = (days: number) => new Date(now.getTime() - days * 86400000).toISOString();
  const finished = (await db.sessions.where('startedAt').aboveOrEqual(since(28)).toArray()).filter((s) => s.finishedAt);
  const week = new Set(finished.filter((s) => s.startedAt >= since(7)).map((s) => s.id));
  const sets = (await db.setLogs.where('loggedAt').aboveOrEqual(since(7)).toArray())
    .filter((s) => week.has(s.sessionId) && !s.isWarmup);
  return {
    profile,
    workouts: week.size,
    sets: sets.length,
    volume: Math.round(sets.reduce((v, s) => v + toUnit(s.weight, s.unit, unit) * s.reps, 0)),
    month: finished.length,
  };
}

/** Everyone on this phone, most workouts first, then most sets, then most volume. */
export async function leaderboard(profiles: Profile[], active: { id: string; db: CoachDB }, unit: Unit): Promise<Standing[]> {
  const rows = await Promise.all(profiles.map(async (p) => {
    if (p.id === active.id) return standingFor(active.db, p, unit);
    const other = new CoachDB(dbName(p.id));
    try { return await standingFor(other, p, unit); } finally { other.close(); }
  }));
  return rows.sort((a, b) => b.workouts - a.workouts || b.sets - a.sets || b.volume - a.volume);
}
