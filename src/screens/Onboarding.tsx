import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { getSettings, updateSettings } from '../db/queries';
import type { GoalProfile, Unit } from '../db/types';
import { AREAS, CATALOG } from '../coach/catalog';
import { generatePlan, type GeneratedPlan } from '../coach/generate';
import { FOUR_WEEKS, saveProfile } from '../coach/changes';
import PlanCompare from './PlanCompare';

type Goal = GoalProfile['goals'][number];
const GOALS: [Goal, string][] = [['strength', 'Get stronger'], ['muscle', 'Build muscle'], ['fat-loss', 'Lose fat'],
  ['sport', 'Perform better at a sport'], ['health', 'General health']];
const GEAR: [GoalProfile['equipment'][number], string][] = [['barbell', 'Barbell and rack'], ['dumbbell', 'Dumbbells'],
  ['cable', 'Cable station'], ['machine', 'Machines']];
const STEPS = 8;

/** A profile that matches the starting 4-day plan, used when the questions are skipped. */
export function defaultProfile(now = new Date()): GoalProfile {
  return {
    goals: ['muscle', 'strength'], experience: 'some', daysPerWeek: 4, minutesPerSession: 60, gymIds: [],
    equipment: ['barbell', 'dumbbell', 'cable', 'machine'], avoid: [], likes: [], dislikes: [],
    updatedAt: now.toISOString(), nextReviewAt: new Date(now.getTime() + FOUR_WEEKS).toISOString(),
  };
}

export default function Onboarding({ initial, onDone }: { initial?: GoalProfile; onDone: () => void }) {
  const [p, setP] = useState<GoalProfile>(initial ?? { ...defaultProfile(), goals: [] });
  const [step, setStep] = useState(0);
  const [unit, setUnit] = useState<Unit>();
  const [plan, setPlan] = useState<GeneratedPlan>();
  const data = useLiveQuery(async () => ({ gyms: await db.gyms.toArray(), settings: await getSettings(db) }));
  if (!data) return null;
  const set = (patch: Partial<GoalProfile>) => setP((x) => ({ ...x, ...patch }));
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  if (plan) {
    return <PlanCompare plan={plan} reason={initial ? 'Your goals changed.' : 'Welcome.'} onDone={onDone} />;
  }

  async function finish() {
    const now = new Date();
    const profile = { ...p, gymIds: data!.gyms.map((g) => g.id), updatedAt: now.toISOString(),
      nextReviewAt: new Date(now.getTime() + FOUR_WEEKS).toISOString() };
    await saveProfile(db, profile);
    if (unit) await updateSettings(db, { unit });
    setPlan(generatePlan(profile));
  }

  async function skip() {
    await saveProfile(db, defaultProfile());
    onDone();
  }

  const canNext = step !== 0 || p.goals.length > 0;
  const screens = [
    <>
      <h2>What are your goals?</h2>
      <p className="muted small">Tap in order of importance. Tap again to remove.</p>
      <div className="choice-list">
        {GOALS.map(([g, label]) => {
          const rank = p.goals.indexOf(g);
          return (
            <button key={g} aria-pressed={rank >= 0} className={rank >= 0 ? 'active' : ''} onClick={() => set({ goals: toggle(p.goals, g) })}>
              {rank >= 0 && <span className="rank">{rank + 1}</span>}{label}
            </button>
          );
        })}
      </div>
      {p.goals.includes('sport') && (
        <input className="note" placeholder="Which sport?" value={p.sport ?? ''} onChange={(e) => set({ sport: e.target.value || undefined })} />
      )}
    </>,
    <>
      <h2>How long have you been lifting?</h2>
      <div className="choice-list">
        {([['new', 'Under 6 months'], ['some', '6 months to 2 years'], ['experienced', 'More than 2 years']] as const).map(([v, label]) => (
          <button key={v} aria-pressed={p.experience === v} className={p.experience === v ? 'active' : ''} onClick={() => set({ experience: v })}>{label}</button>
        ))}
      </div>
    </>,
    <>
      <h2>How often, and for how long?</h2>
      <p className="muted small">Days per week</p>
      <div className="segmented five">
        {[2, 3, 4, 5, 6].map((n) => (
          <button key={n} aria-pressed={p.daysPerWeek === n} className={p.daysPerWeek === n ? 'active' : ''} onClick={() => set({ daysPerWeek: n })}>{n}</button>
        ))}
      </div>
      <p className="muted small">Minutes per session</p>
      <div className="segmented five">
        {[30, 45, 60, 75, 90].map((n) => (
          <button key={n} aria-pressed={p.minutesPerSession === n} className={p.minutesPerSession === n ? 'active' : ''} onClick={() => set({ minutesPerSession: n })}>{n}</button>
        ))}
      </div>
    </>,
    <>
      <h2>What equipment do you have?</h2>
      <p className="muted small">Bodyweight moves are always included. You can add more gyms and their machines under Program.</p>
      <div className="choice-list">
        {GEAR.map(([g, label]) => (
          <button key={g} aria-pressed={p.equipment.includes(g)} className={p.equipment.includes(g) ? 'active' : ''}
            onClick={() => set({ equipment: toggle(p.equipment, g) })}>{label}</button>
        ))}
      </div>
      {p.equipment.includes('dumbbell') && (
        <label className="field"><span>Heaviest dumbbell</span>
          <input type="number" inputMode="numeric" aria-label="Heaviest dumbbell" value={p.maxDumbbell ?? ''}
            onChange={(e) => set({ maxDumbbell: Number(e.target.value) || undefined })} />
        </label>
      )}
    </>,
    <>
      <h2>Anything to avoid?</h2>
      <p className="muted small">Injuries, pain or movements to stay away from.</p>
      <div className="muscle-chips">
        {AREAS.map((a) => {
          const on = p.avoid.some((x) => x.area === a);
          return <button key={a} aria-pressed={on} className={on ? 'active' : ''}
            onClick={() => set({ avoid: on ? p.avoid.filter((x) => x.area !== a) : [...p.avoid, { area: a }] })}>{a}</button>;
        })}
      </div>
      {p.avoid.map((x, i) => (
        <input key={x.area} className="note" placeholder={`Note about your ${x.area} (optional)`} value={x.note ?? ''}
          onChange={(e) => set({ avoid: p.avoid.map((y, j) => (j === i ? { ...y, note: e.target.value || undefined } : y)) })} />
      ))}
    </>,
    <>
      <h2>Exercises you like or dislike</h2>
      <p className="muted small">Tap once to like, twice to dislike, again to clear.</p>
      <div className="muscle-chips">
        {CATALOG.map((c) => {
          const state = p.likes.includes(c.movement) ? 'like' : p.dislikes.includes(c.movement) ? 'dislike' : '';
          return (
            <button key={c.movement} className={state === 'like' ? 'active' : state === 'dislike' ? 'disliked' : ''}
              aria-label={`${c.movement}${state ? `: ${state}` : ''}`}
              onClick={() => set(state === '' ? { likes: [...p.likes, c.movement] }
                : state === 'like' ? { likes: p.likes.filter((m) => m !== c.movement), dislikes: [...p.dislikes, c.movement] }
                : { dislikes: p.dislikes.filter((m) => m !== c.movement) })}>
              {state === 'like' ? '♥ ' : state === 'dislike' ? '✕ ' : ''}{c.movement}
            </button>
          );
        })}
      </div>
    </>,
    <>
      <h2>Body weight (optional)</h2>
      <div className="num-grid two">
        <label className="num-field"><span className="muted small">Now</span>
          <input type="number" inputMode="decimal" aria-label="Body weight" value={p.bodyWeight ?? ''}
            onChange={(e) => set({ bodyWeight: Number(e.target.value) || undefined })} /></label>
        <label className="num-field"><span className="muted small">Target</span>
          <input type="number" inputMode="decimal" aria-label="Target body weight" value={p.targetBodyWeight ?? ''}
            onChange={(e) => set({ targetBodyWeight: Number(e.target.value) || undefined })} /></label>
      </div>
    </>,
    <>
      <h2>Pounds or kilograms?</h2>
      <div className="segmented">
        {(['lb', 'kg'] as const).map((u) => {
          const on = (unit ?? data.settings.unit) === u;
          return <button key={u} aria-pressed={on} className={on ? 'active' : ''} onClick={() => setUnit(u)}>{u}</button>;
        })}
      </div>
    </>,
  ];

  return (
    <div className="workout">
      <header className="topbar">
        {step > 0 ? <button className="link" onClick={() => setStep(step - 1)}>‹ Back</button> : <span className="spacer" />}
        <h1>{step + 1} of {STEPS}</h1>
        {!initial ? <button className="link" onClick={skip}>Skip</button> : <button className="link" onClick={onDone}>Cancel</button>}
      </header>
      <div className="workout-body">{screens[step]}</div>
      <div className="finish-bar single">
        {step < STEPS - 1
          ? <button className="primary compact" disabled={!canNext} onClick={() => setStep(step + 1)}>Next</button>
          : <button className="primary compact" onClick={finish}>Build my plan</button>}
      </div>
    </div>
  );
}
