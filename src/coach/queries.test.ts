import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CoachDB } from '../db/db';
import { ensureSeeded } from '../db/seed';
import { getSettings } from '../db/queries';
import { logSet, startSession, finishSession } from '../workout/session';
import { decideEasyWeek, easyWeekActive, easyWeekSuggestion, exerciseHistory } from './queries';

let db: CoachDB;
beforeEach(async () => { db = new CoachDB(`test-${crypto.randomUUID()}`); await ensureSeeded(db); });
afterEach(async () => { await db.delete(); });

async function session(startedAt: string, exerciseId: string, weight: number, reps: number) {
  const id = await startSession(db, 'day', undefined);
  await db.sessions.update(id, { startedAt });
  await logSet(db, { sessionId: id, exerciseId, weight, reps, unit: 'lb', rir: 2, isWarmup: false });
  await logSet(db, { sessionId: id, exerciseId, weight: 45, reps: 10, unit: 'lb', rir: 4, isWarmup: true });
  await finishSession(db, id);
  return id;
}

describe('coach queries', () => {
  it('groups an exercise history by session, newest first, without warm-ups', async () => {
    await session('2026-12-01T10:00:00Z', 'x', 100, 8);
    await new Promise((r) => setTimeout(r, 5));
    const latest = await session('2026-12-03T10:00:00Z', 'x', 105, 8);
    const h = await exerciseHistory(db, 'x');
    expect(h.map((s) => s.map((x) => x.weight))).toEqual([[105], [100]]);
    expect((await exerciseHistory(db, 'x', latest)).length).toBe(1);
  });

  it('suggests an easy week after 6 weeks, stores the decision and halves sets for 7 days', async () => {
    await session('2026-10-01T10:00:00Z', 'x', 100, 8);
    expect(await easyWeekSuggestion(db, new Date('2026-10-20'))).toBeUndefined();
    const reason = await easyWeekSuggestion(db, new Date('2026-11-20'));
    expect(reason).toMatch(/weeks since/);

    const now = new Date('2026-11-20T12:00:00Z');
    await decideEasyWeek(db, reason!, true, now);
    const [change] = await db.planChanges.toArray();
    expect(change).toMatchObject({ status: 'accepted', kind: 'weekly' });
    expect(change.trigger).toContain(reason);
    const { easyWeekUntil } = await getSettings(db);
    expect(easyWeekActive(easyWeekUntil, new Date('2026-11-26'))).toBe(true);
    expect(easyWeekActive(easyWeekUntil, new Date('2026-11-28'))).toBe(false);
    // The 6-week clock restarts from the accepted easy week.
    expect(await easyWeekSuggestion(db, new Date('2026-12-20'))).toBeUndefined();
  });

  it('a skip is stored and not asked again for a week', async () => {
    await session('2026-10-01T10:00:00Z', 'x', 100, 8);
    await decideEasyWeek(db, 'test', false, new Date('2026-11-20T12:00:00Z'));
    expect((await db.planChanges.toArray())[0].status).toBe('skipped');
    expect(await easyWeekSuggestion(db, new Date('2026-11-25'))).toBeUndefined();
    expect(await easyWeekSuggestion(db, new Date('2026-11-28'))).toBeDefined();
    expect((await getSettings(db)).easyWeekUntil).toBeUndefined();
  });
});
