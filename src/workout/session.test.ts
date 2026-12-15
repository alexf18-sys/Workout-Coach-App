import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CoachDB } from '../db/db';
import { finishSession, lastSetBefore, logSet, openSession, sessionSets, startSession, undoLastSet } from './session';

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
