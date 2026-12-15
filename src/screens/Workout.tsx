import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { getSettings } from '../db/queries';
import type { Exercise, SetLog, Settings } from '../db/types';
import { advance, allPlannedDone, buildPlan, findItem, lookAhead, type Counts, type PlanBlock } from '../workout/plan';
import { finishSession, lastSetBefore, logSet, sessionSets, undoLastSet } from '../workout/session';
import { idle, start } from '../workout/timer';
import { useTimer } from '../workout/useTimer';
import { beep, primeSound, useWakeLock, vibrate } from '../workout/device';
import RestTimer from '../workout/RestTimer';

type Rir = SetLog['rir'];
interface Draft { weight: number; reps: number; rir: Rir; note: string; }
const RIR_CHOICES: Rir[] = [0, 1, 2, 3, 4];

export default function Workout({ sessionId, onExit }: { sessionId: string; onExit: () => void }) {
  const data = useLiveQuery(async () => {
    const session = await db.sessions.get(sessionId);
    const day = session && await db.days.get(session.dayId);
    if (!session || !day) return undefined;
    const exercises = await db.exercises.toArray();
    const sets = await sessionSets(db, sessionId);
    const last: Record<string, SetLog | undefined> = {};
    for (const e of exercises) last[e.id] = await lastSetBefore(db, e.id, sessionId);
    return { session, day, exercises, sets, last, settings: await getSettings(db) };
  }, [sessionId]);

  if (!data) return null;
  return <WorkoutView {...data} onExit={onExit} />;
}

interface ViewProps {
  session: { id: string; gymId?: string };
  day: Parameters<typeof buildPlan>[0];
  exercises: Exercise[];
  sets: SetLog[];
  last: Record<string, SetLog | undefined>;
  settings: Settings;
  onExit: () => void;
}

function WorkoutView({ session, day, exercises, sets, last, settings, onExit }: ViewProps) {
  const [addedIds, setAddedIds] = useState<string[]>([]);
  const extraIds = useMemo(() => [...new Set([...sets.map((s) => s.exerciseId), ...addedIds])], [sets, addedIds]);
  const plan = useMemo(() => buildPlan(day, exercises, session.gymId, extraIds), [day, exercises, session.gymId, extraIds]);
  const items = plan.flatMap((b) => b.items);
  const counts = useMemo(() => sets.reduce<Counts>((c, s) => ({ ...c, [s.exerciseId]: (c[s.exerciseId] ?? 0) + 1 }), {}), [sets]);

  const [currentId, setCurrentId] = useState(() =>
    (items.find((i) => (counts[i.exercise.id] ?? 0) < (i.planned?.sets ?? 0)) ?? items[0])?.exercise.id);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [timer, setTimer] = useTimer(session.id);
  const [going, setGoing] = useState(false);
  const [choice, setChoice] = useState<'all-done' | 'confirm'>();
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  useWakeLock(settings.keepAwake);

  const current = currentId ? findItem(plan, currentId) : undefined;

  const draftFor = (ex: Exercise): Draft => {
    if (drafts[ex.id]) return drafts[ex.id];
    const item = findItem(plan, ex.id);
    const prev = last[ex.id];
    return {
      weight: item?.planned?.targetWeight ?? prev?.weight ?? 0,
      reps: prev?.reps ?? item?.planned?.repMin ?? 8,
      rir: 2,
      note: '',
    };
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
  const setDraft = (patch: Partial<Draft>) => setDrafts((d) => ({ ...d, [ex.id]: { ...draft, ...patch } }));

  async function onLog() {
    if (busy) return;
    setBusy(true);
    if (settings.alert === 'sound') primeSound();
    setGoing(false);
    await logSet(db, {
      sessionId: session.id, exerciseId: ex.id, weight: draft.weight, unit: settings.unit,
      reps: draft.reps, rir: draft.rir, isWarmup: false, ...(draft.note.trim() ? { note: draft.note.trim() } : {}),
    });
    const next: Counts = { ...counts, [ex.id]: done + 1 };
    setDrafts((d) => ({ ...d, [ex.id]: { ...draft, rir: 2, note: '' } }));
    const adv = advance(plan, next, ex.id, settings);
    setCurrentId(adv.nextId);
    setTimer(start(adv.restSec, Date.now()));
    if (current!.planned && allPlannedDone(plan, next) && !allPlannedDone(plan, counts)) setChoice('all-done');
    setBusy(false);
  }

  async function onUndo() {
    const removed = await undoLastSet(db, session.id);
    if (!removed) return;
    setDrafts((d) => ({ ...d, [removed.exerciseId]: { weight: removed.weight, reps: removed.reps, rir: removed.rir, note: removed.note ?? '' } }));
    setCurrentId(removed.exerciseId);
    setTimer(idle);
    setGoing(false);
  }

  async function onFinish() {
    await finishSession(db, session.id);
    localStorage.removeItem(`timer:${session.id}`);
    onExit();
  }

  return (
    <div className="workout">
      <header className="topbar">
        <button className="link" onClick={onExit}>‹ Today</button>
        <h1 className="ellipsis">{day.name}</h1>
        <button className="link" onClick={() => setChoice('confirm')}>Finish</button>
      </header>

      <div className="workout-body">
        <Chips plan={plan} counts={counts} currentId={ex.id} onPick={setCurrentId} onAdd={() => setAdding(true)} />

        <div className="current">
          <h2>{ex.name}</h2>
          <p className="muted">
            {done < planned ? `Set ${done + 1} of ${planned}` : 'Extra set'}
            {current.planned && ` · ${current.planned.repMin}–${current.planned.repMax} reps`}
          </p>
          {ex.cue && <p className="muted small">{ex.cue}</p>}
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

        <div className="log-row">
          <button className="primary log" onClick={onLog} disabled={busy}>Log set</button>
          <button className="secondary" onClick={onUndo} disabled={sets.length === 0}>Undo last</button>
        </div>
      </div>

      <RestTimer timer={timer} setTimer={setTimer} onDone={onTimerDone} />

      {going && (
        <button className="go-overlay" onClick={() => setGoing(false)} aria-label="Rest over. Tap to dismiss.">Go</button>
      )}

      {choice && (
        <div className="sheet" role="dialog" aria-label={choice === 'all-done' ? 'All planned sets done' : 'Finish workout?'}>
          <h2>{choice === 'all-done' ? 'All planned sets done' : 'Finish workout?'}</h2>
          <button className="primary" onClick={() => setChoice(undefined)}>
            {choice === 'all-done' ? 'Add more sets' : 'Keep going'}
          </button>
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
            <span className="chip-letter">{b.letter}</span> {i.exercise.name} {sets !== undefined ? `${n}/${sets}` : n}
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
