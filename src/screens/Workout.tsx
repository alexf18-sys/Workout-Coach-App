import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { getSettings } from '../db/queries';
import type { Exercise, SetLog, Settings } from '../db/types';
import { advance, allPlannedDone, buildPlan, findItem, lookAhead, type Counts, type PlanBlock } from '../workout/plan';
import { logSet, sessionSets, undoLastSet } from '../workout/session';
import { easySets, nextTarget, working, type SessionSets, type Target } from '../coach/progression';
import { easyWeekActive, exerciseHistory } from '../coach/queries';
import { idle, start } from '../workout/timer';
import { useTimer } from '../workout/useTimer';
import { beep, primeSound, useWakeLock, vibrate } from '../workout/device';
import RestTimer from '../workout/RestTimer';
import { setsInUnit, stepIn, toUnit } from '../coach/series';

type Rir = SetLog['rir'];
interface Draft { weight: number; reps: number; rir: Rir; note: string; isWarmup: boolean; }
const RIR_CHOICES: Rir[] = [0, 1, 2, 3, 4];

export default function Workout({ sessionId, onExit, onFinish }: { sessionId: string; onExit: () => void; onFinish: () => void }) {
  const data = useLiveQuery(async () => {
    const session = await db.sessions.get(sessionId);
    const stored = session && await db.days.get(session.dayId);
    if (!session || !stored) return undefined;
    const settings = await getSettings(db);
    // A coach weight is kept in the unit it was given in; show it in today's unit.
    const day = { ...stored, blocks: stored.blocks.map((b) => ({ ...b, items: b.items.map((i) => (!i.coachWeight ? i
      : { ...i, coachWeight: { ...i.coachWeight, unit: settings.unit, weight: Math.round(toUnit(i.coachWeight.weight, i.coachWeight.unit, settings.unit) * 2) / 2 } })) })) };
    // Everything in the chosen unit, so targets carry over after switching between lb and kg.
    const exercises = (await db.exercises.toArray()).map((e) => ({ ...e, increment: stepIn(e.increment, settings.unit) }));
    const step = new Map(exercises.map((e) => [e.id, e.increment]));
    const sets = (await sessionSets(db, sessionId)).map((s) => setsInUnit([s], settings.unit, step.get(s.exerciseId) ?? 1)[0]);
    const history: Record<string, SessionSets[]> = {};
    for (const e of exercises) {
      history[e.id] = (await exerciseHistory(db, e.id, sessionId)).map((ss) => setsInUnit(ss, settings.unit, e.increment));
    }
    return { session, day, exercises, sets, history, settings };
  }, [sessionId]);

  if (!data) return null;
  return <WorkoutView {...data} onExit={onExit} onFinish={onFinish} />;
}

interface ViewProps {
  session: { id: string; gymId?: string };
  day: Parameters<typeof buildPlan>[0];
  exercises: Exercise[];
  sets: SetLog[];
  history: Record<string, SessionSets[]>;
  settings: Settings;
  onExit: () => void;
  onFinish: () => void;
}

function WorkoutView({ session, day: plannedDay, exercises, sets, history, settings, onExit, onFinish }: ViewProps) {
  // Easy week: same weights, half the sets.
  const easy = easyWeekActive(settings.easyWeekUntil, new Date());
  const day = useMemo(() => (!easy ? plannedDay : {
    ...plannedDay,
    blocks: plannedDay.blocks.map((b) => ({ ...b, items: b.items.map((i) => ({ ...i, sets: easySets(i.sets) })) })),
  }), [plannedDay, easy]);
  const [addedIds, setAddedIds] = useState<string[]>([]);
  const extraIds = useMemo(() => [...new Set([...sets.map((s) => s.exerciseId), ...addedIds])], [sets, addedIds]);
  const plan = useMemo(() => buildPlan(day, exercises, session.gymId, extraIds), [day, exercises, session.gymId, extraIds]);
  const items = plan.flatMap((b) => b.items);
  // Warm-up sets don't count toward the plan.
  const counts = useMemo(() => working(sets).reduce<Counts>((c, s) => ({ ...c, [s.exerciseId]: (c[s.exerciseId] ?? 0) + 1 }), {}), [sets]);

  const [currentId, setCurrentId] = useState(() =>
    (items.find((i) => (counts[i.exercise.id] ?? 0) < (i.planned?.sets ?? 0)) ?? items[0])?.exercise.id);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [timer, setTimer] = useTimer(session.id);
  const [going, setGoing] = useState(false);
  const [choice, setChoice] = useState(false);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  useWakeLock(settings.keepAwake);

  const current = currentId ? findItem(plan, currentId) : undefined;

  const targetFor = (ex: Exercise): Target => {
    const planned = findItem(plan, ex.id)?.planned;
    if (planned) return nextTarget(planned, ex, history[ex.id] ?? []);
    const prev = history[ex.id]?.[0]?.at(-1); // added exercise: repeat the last set
    return { weight: prev?.weight, reps: prev?.reps ?? 8 };
  };

  const draftFor = (ex: Exercise): Draft => {
    if (drafts[ex.id]) return drafts[ex.id];
    // After a reload or returning from Review, carry on from this session's last working set.
    const thisSession = working(sets).filter((s) => s.exerciseId === ex.id).at(-1);
    if (thisSession) return { weight: thisSession.weight, reps: thisSession.reps, rir: 2, note: '', isWarmup: false };
    const t = targetFor(ex);
    return { weight: t.weight ?? 0, reps: t.reps, rir: 2, note: '', isWarmup: false };
  };

  const onTimerDone = useCallback(() => {
    setGoing(true);
    if (settings.alert === 'flash+vibrate') vibrate();
    if (settings.alert === 'sound') beep();
  }, [settings.alert]);

  if (!current) return <p className="muted">This day has no exercises.</p>;
  const ex = current.exercise;
  const draft = draftFor(ex);
  const done = counts[ex.id] ?? 0;
  const planned = current.planned?.sets ?? 0;
  const heads = lookAhead(plan, counts, ex.id);
  const target = done === 0 ? targetFor(ex) : undefined;
  const setDraft = (patch: Partial<Draft>) => setDrafts((d) => ({ ...d, [ex.id]: { ...draft, ...patch } }));

  async function onLog() {
    if (busy) return;
    setBusy(true);
    if (settings.alert === 'sound') primeSound();
    setGoing(false);
    await logSet(db, {
      sessionId: session.id, exerciseId: ex.id, weight: draft.weight, unit: settings.unit,
      reps: draft.reps, rir: draft.rir, isWarmup: draft.isWarmup, ...(draft.note.trim() ? { note: draft.note.trim() } : {}),
    });
    setDrafts((d) => ({ ...d, [ex.id]: { ...draft, rir: 2, note: '' } }));
    if (draft.isWarmup) {
      // A warm-up stays on this exercise with a short rest.
      setTimer(start(settings.transitionRestSec, Date.now()));
      setBusy(false);
      return;
    }
    const next: Counts = { ...counts, [ex.id]: done + 1 };
    const adv = advance(plan, next, ex.id, settings);
    setCurrentId(adv.nextId);
    setTimer(start(adv.restSec, Date.now()));
    if (current!.planned && allPlannedDone(plan, next) && !allPlannedDone(plan, counts)) setChoice(true);
    setBusy(false);
  }

  async function onUndo() {
    const removed = await undoLastSet(db, session.id);
    if (!removed) return;
    setDrafts((d) => ({ ...d, [removed.exerciseId]: {
      weight: removed.weight, reps: removed.reps, rir: removed.rir, note: removed.note ?? '', isWarmup: removed.isWarmup,
    } }));
    setCurrentId(removed.exerciseId);
    setTimer(idle);
    setGoing(false);
  }

  return (
    <div className="workout">
      <header className="topbar">
        <button className="link" onClick={onExit}>‹ Today</button>
        <h1 className="ellipsis">{day.name}</h1>
        <button className="link" onClick={onFinish}>Finish</button>
      </header>

      <div className="workout-body">
        <Chips plan={plan} counts={counts} currentId={ex.id} onPick={setCurrentId} onAdd={() => setAdding(true)} />

        <div className="current">
          <h2>{ex.name}</h2>
          <p className="muted">
            {draft.isWarmup ? 'Warm-up set' : done < planned ? `Set ${done + 1} of ${planned}` : 'Extra set'}
            {current.planned && ` · ${current.planned.repMin}–${current.planned.repMax} reps`}
          </p>
          {ex.cue && <p className="muted small">{ex.cue}</p>}
          {easy && <p className="easy small">Easy week: same weights, half the sets.</p>}
          {target?.reason && <p className="hint small">{target.reason}</p>}
          {heads !== undefined && (
            <p className="lookahead">After the last set: {heads ? heads.exercise.name : 'done for today'}</p>
          )}
        </div>

        <div className="steppers">
          <Stepper label={`Weight (${settings.unit})`} value={draft.weight} step={ex.increment} decimal
            onChange={(weight) => setDraft({ weight })} />
          <Stepper label="Reps" value={draft.reps} step={1} onChange={(reps) => setDraft({ reps })} />
        </div>

        <div className="rir" role="radiogroup" aria-label="Reps left">
          <span className="muted small">Reps left</span>
          <div className="rir-chips">
            {RIR_CHOICES.map((r) => (
              <button key={r} role="radio" aria-checked={draft.rir === r} className={draft.rir === r ? 'active' : ''}
                onClick={() => setDraft({ rir: r })}>{r === 4 ? '4+' : r}</button>
            ))}
          </div>
        </div>

        <input className="note" placeholder="Note (optional)" value={draft.note} maxLength={120}
          onChange={(e) => setDraft({ note: e.target.value })} />
        <div className="quick-chips">
          <button aria-pressed={draft.isWarmup} className={draft.isWarmup ? 'active' : ''}
            onClick={() => setDraft({ isWarmup: !draft.isWarmup })}>Warm-up</button>
          {(['Left', 'Right'] as const).map((side) => {
            const text = `${side} side failed first`;
            return (
              <button key={side} aria-pressed={draft.note === text} className={draft.note === text ? 'active' : ''}
                onClick={() => setDraft({ note: draft.note === text ? '' : text })}>{side} failed first</button>
            );
          })}
        </div>

        <div className="log-row">
          <button className="primary log" onClick={onLog} disabled={busy}>{draft.isWarmup ? 'Log warm-up' : 'Log set'}</button>
          <button className="secondary" onClick={onUndo} disabled={sets.length === 0}>Undo last</button>
        </div>
      </div>

      <RestTimer timer={timer} setTimer={setTimer} onDone={onTimerDone} />

      {going && (
        <button className="go-overlay" onClick={() => setGoing(false)} aria-label="Rest over. Tap to dismiss.">Go</button>
      )}

      {choice && (
        <div className="sheet" role="dialog" aria-label="All planned sets done">
          <h2>All planned sets done</h2>
          <button className="primary" onClick={() => setChoice(false)}>Add more sets</button>
          <button className="secondary wide" onClick={onFinish}>Finish</button>
        </div>
      )}

      {adding && (
        <div className="sheet" role="dialog" aria-label="Add an exercise">
          <h2>Add an exercise</h2>
          <div className="sheet-list">
            {exercises.filter((e) => !items.some((i) => i.exercise.id === e.id)).map((e) => (
              <button key={e.id} onClick={() => { setAddedIds((a) => [...a, e.id]); setCurrentId(e.id); setAdding(false); }}>
                {e.name}
              </button>
            ))}
          </div>
          <button className="secondary wide" onClick={() => setAdding(false)}>Cancel</button>
        </div>
      )}
    </div>
  );
}

function Chips({ plan, counts, currentId, onPick, onAdd }: {
  plan: PlanBlock[]; counts: Counts; currentId: string; onPick: (id: string) => void; onAdd: () => void;
}) {
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    row.current?.querySelector('.chip.current')?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  }, [currentId]);
  return (
    <div className="chips" ref={row}>
      {plan.flatMap((b) => b.items.map((i) => {
        const n = counts[i.exercise.id] ?? 0;
        const sets = i.planned?.sets;
        const finished = sets !== undefined && n >= sets;
        return (
          <button key={i.exercise.id} onClick={() => onPick(i.exercise.id)}
            className={`chip${i.exercise.id === currentId ? ' current' : ''}${finished ? ' finished' : ''}`}>
            <span className="chip-letter" data-l={b.letter}>{b.letter}</span> {i.exercise.name} {sets !== undefined ? `${n}/${sets}` : n}
          </button>
        );
      }))}
      <button className="chip" onClick={onAdd} aria-label="Add an exercise">+ Add</button>
    </div>
  );
}

function Stepper({ label, value, step, decimal, onChange }: {
  label: string; value: number; step: number; decimal?: boolean; onChange: (v: number) => void;
}) {
  const round = (v: number) => Math.max(0, Math.round(v * 100) / 100);
  return (
    <div className="stepper">
      <span className="muted small">{label}</span>
      <div className="stepper-row">
        <button aria-label={`Less ${label}`} onClick={() => onChange(round(value - step))}>−</button>
        <input aria-label={label} type="number" inputMode={decimal ? 'decimal' : 'numeric'} value={value}
          onChange={(e) => onChange(round(Number(e.target.value) || 0))} />
        <button aria-label={`More ${label}`} onClick={() => onChange(round(value + step))}>+</button>
      </div>
    </div>
  );
}
