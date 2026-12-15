import { describe, expect, it } from 'vitest';
import type { Day, Exercise } from '../db/types';
import { DEFAULT_SETTINGS } from '../db/seed';
import { advance, allPlannedDone, buildPlan, lookAhead, resolveExercise, type Counts } from './plan';

const ex = (id: string, extra: Partial<Exercise> = {}): Exercise => ({
  id, name: id, movement: id, equipment: 'dumbbell', increment: 5,
  primaryMuscles: [], secondaryMuscles: [], defaultRestSec: 90, isHeavy: false, ...extra,
});
const exercises = [
  ex('bench', { isHeavy: true, defaultRestSec: 150 }), ex('pulldown'),
  ex('raise', { defaultRestSec: 60 }), ex('curl', { defaultRestSec: 60 }),
  ex('squat', { isHeavy: true, defaultRestSec: 150 }),
];
const p = (movement: string, sets: number) => ({ movement, sets, repMin: 8, repMax: 10, targetRir: 2 });
const day: Day = {
  id: 'd', programId: 'p', name: 'Test', order: 0, blocks: [
    { letter: 'A', roundRestSec: 150, items: [p('bench', 2), p('pulldown', 2)] },
    { letter: 'B', roundRestSec: 60, items: [p('raise', 3), p('curl', 2)] },
    { letter: 'C', roundRestSec: 150, items: [p('squat', 1)] },
  ],
};
const plan = buildPlan(day, exercises, undefined, []);
const S = DEFAULT_SETTINGS;

describe('advance', () => {
  it('moves to the partner with the transition rest when the partner has fewer sets', () => {
    expect(advance(plan, { bench: 1 }, 'bench', S)).toEqual({ nextId: 'pulldown', restSec: 30, rest: 'transition' });
  });

  it('starts the round rest and returns to the first exercise when the round is finished', () => {
    expect(advance(plan, { bench: 1, pulldown: 1 }, 'pulldown', S))
      .toEqual({ nextId: 'bench', restSec: S.heavyRestSec, rest: 'round' });
  });

  it('uses the isolation rest for a round of small isolation work', () => {
    expect(advance(plan, { bench: 2, pulldown: 2, raise: 1, curl: 1 }, 'curl', S))
      .toEqual({ nextId: 'raise', restSec: S.isolationRestSec, rest: 'round' });
  });

  it('moves to the next block when the block is done', () => {
    expect(advance(plan, { bench: 2, pulldown: 2 }, 'pulldown', S))
      .toEqual({ nextId: 'raise', restSec: S.heavyRestSec, rest: 'round' });
  });

  it('finishes the longer exercise of an uneven superset before moving on', () => {
    // raise has 3 sets, curl 2: after curl's last set, raise still has one to go.
    expect(advance(plan, { bench: 2, pulldown: 2, raise: 2, curl: 2 }, 'curl', S).nextId).toBe('raise');
    expect(advance(plan, { bench: 2, pulldown: 2, raise: 3, curl: 2 }, 'raise', S).nextId).toBe('squat');
  });

  it('stays on the exercise after the last block is finished', () => {
    const counts: Counts = { bench: 2, pulldown: 2, raise: 3, curl: 2, squat: 1 };
    expect(advance(plan, counts, 'squat', S)).toEqual({ nextId: 'squat', restSec: S.heavyRestSec, rest: 'round' });
    expect(allPlannedDone(plan, counts)).toBe(true);
  });

  it('handles an extra set past the plan without bouncing to a finished partner', () => {
    expect(advance(plan, { bench: 3, pulldown: 2 }, 'bench', S))
      .toEqual({ nextId: 'raise', restSec: S.heavyRestSec, rest: 'round' });
  });

  it('goes back to a skipped block once the later ones are done', () => {
    expect(advance(plan, { raise: 3, curl: 2, squat: 1 }, 'squat', S).nextId).toBe('bench');
  });

  it('uses a per-exercise rest override', () => {
    const custom: Day = { ...day, blocks: [{ letter: 'A', roundRestSec: 0, items: [{ ...p('curl', 2), restSec: 45 }] }] };
    expect(advance(buildPlan(custom, exercises, undefined, []), { curl: 1 }, 'curl', S).restSec).toBe(45);
  });
});

describe('lookAhead', () => {
  it('shows the next exercise only on the second-to-last set', () => {
    const counts = { bench: 2, pulldown: 2, raise: 1, curl: 0 };
    expect(lookAhead(plan, counts, 'raise')?.exercise.id).toBe('squat');
    expect(lookAhead(plan, counts, 'curl')?.exercise.id).toBe('raise'); // raise has more sets to go
    expect(lookAhead(plan, { ...counts, raise: 0 }, 'raise')).toBeUndefined();
    expect(lookAhead(plan, { ...counts, raise: 2 }, 'raise')).toBeUndefined();
  });

  it('returns null when nothing is left after the exercise', () => {
    expect(lookAhead(plan, { bench: 0, pulldown: 2, raise: 3, curl: 2, squat: 1 }, 'bench')).toBeNull();
  });
});

describe('buildPlan', () => {
  it('adds exercises from outside the plan as a final block', () => {
    const withExtra = buildPlan(day, [...exercises, ex('shrug')], undefined, ['shrug', 'bench']);
    const last = withExtra.at(-1)!;
    expect(last.letter).toBe('+');
    expect(last.items.map((i) => [i.exercise.id, i.planned])).toEqual([['shrug', undefined]]);
  });

  it("uses the chosen gym's machine version of a movement", () => {
    const list = [ex('row'), ex('row-b', { movement: 'row', gymId: 'gymB' })];
    expect(resolveExercise('row', list, 'gymB')?.id).toBe('row-b');
    expect(resolveExercise('row', list, 'gymA')?.id).toBe('row');
  });
});
