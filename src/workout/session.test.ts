import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CoachDB } from '../db/db';
import {
  deleteSet, finishSession, historyList, lastSetBefore, logSet, openSession, sessionSets, startSession, undoLastSet, updateSet,
} from './session';

let db: CoachDB;
beforeEach(() => { db = new CoachDB(`test-${crypto.randomUUID()}`); });
afterEach(async () => { await db.delete(); });

const set = (sessionId: string, exerciseId: string, weight: number) => ({
  sessionId, exerciseId, weight, unit: 'lb' as const, reps: 8, rir: 2 as const, isWarmup: false,
});

describe('session storage', () => {
  it('stores each set immediately, numbered per exercise', async () => {
    const s = await startSession(db, 'day', undefined);
    await logSet(db, set(s, 'bench', 100));
    await logSet(db, set(s, 'row', 80));
    await logSet(db, set(s, 'bench', 100));
    expect((await sessionSets(db, s)).map((x) => [x.exerciseId, x.setIndex])).toEqual([['bench', 0], ['row', 0], ['bench', 1]]);
  });

  it('undo removes and returns the most recent set', async () => {
    const s = await startSession(db, 'day', undefined);
    await logSet(db, set(s, 'bench', 100));
    await logSet(db, set(s, 'row', 80));
    expect((await undoLastSet(db, s))?.exerciseId).toBe('row');
    expect((await sessionSets(db, s)).map((x) => x.exerciseId)).toEqual(['bench']);
  });

  it('pre-fills from the last earlier session, skipping warm-ups', async () => {
    const old = await startSession(db, 'day', undefined);
    await logSet(db, set(old, 'bench', 95));
    await logSet(db, { ...set(old, 'bench', 45), isWarmup: true });
    const now = await startSession(db, 'day', undefined);
    await logSet(db, set(now, 'bench', 200));
    expect((await lastSetBefore(db, 'bench', now))?.weight).toBe(95);
  });

  it('keeps a session open until it is finished', async () => {
    const s = await startSession(db, 'day', undefined);
    expect((await openSession(db))?.id).toBe(s);
    await finishSession(db, s);
    expect(await openSession(db)).toBeUndefined();
  });
});

describe('editing and history', () => {
  it('edits and deletes a stored set', async () => {
    const s = await startSession(db, 'day', undefined);
    const a = await logSet(db, set(s, 'bench', 100));
    const b = await logSet(db, set(s, 'bench', 100));
    await updateSet(db, a.id, { weight: 105, reps: 6, note: 'easy' });
    await deleteSet(db, b.id);
    const left = await sessionSets(db, s);
    expect(left).toHaveLength(1);
    expect(left[0]).toMatchObject({ weight: 105, reps: 6, note: 'easy' });
  });

  it('lists only finished sessions, newest first, with set counts', async () => {
    await db.days.add({ id: 'day', programId: 'p', name: 'Upper A', order: 0, blocks: [] });
    await db.sessions.add({ id: 'old', dayId: 'day', startedAt: '2026-12-01T10:00:00Z', finishedAt: '2026-12-01T10:50:00Z' });
    await db.sessions.add({ id: 'new', dayId: 'day', startedAt: '2026-12-03T10:00:00Z', finishedAt: '2026-12-03T11:05:00Z' });
    await db.sessions.add({ id: 'open', dayId: 'day', startedAt: '2026-12-04T10:00:00Z' });
    await logSet(db, set('new', 'bench', 100));
    await logSet(db, set('new', 'bench', 100));
    await logSet(db, set('open', 'bench', 100));
    const rows = await historyList(db);
    expect(rows.map((r) => [r.session.id, r.dayName, r.setCount, r.minutes])).toEqual([
      ['new', 'Upper A', 2, 65],
      ['old', 'Upper A', 0, 50],
    ]);
  });
});
