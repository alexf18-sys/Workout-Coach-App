import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import type { Exercise, Muscle } from '../db/types';
import { blankExercise, renameMovement } from '../program/edit';
import { NumField } from './Program';
import { CATALOG, type CatalogEntry } from '../coach/catalog';
import MobilityView from './Mobility';

const MUSCLES: Muscle[] = ['chest', 'back', 'shoulders', 'biceps', 'triceps', 'forearms', 'quads', 'hamstrings', 'glutes', 'calves', 'core'];
const EQUIPMENT: Exercise['equipment'][] = ['barbell', 'dumbbell', 'machine', 'cable', 'bodyweight'];

/** A catalog movement that isn't in this phone's exercise list yet, ready to add. */
function fromCatalog(c: CatalogEntry): Exercise {
  return { ...blankExercise(c.movement), equipment: c.gear, increment: c.increment, primaryMuscles: c.primary,
    secondaryMuscles: c.secondary, defaultRestSec: c.compound ? 90 : 60 };
}

export const formVideos = (movement: string) =>
  `https://www.youtube.com/results?search_query=${encodeURIComponent(`${movement} exercise form`)}`;

export default function ExercisesView() {
  const [tab, setTab] = useState<'lifts' | 'mobility'>('lifts');
  return (
    <>
      <div className="segmented inner" role="tablist" aria-label="Library">
        {([['lifts', 'Lifts'], ['mobility', 'Classes & stretch']] as const).map(([v, label]) => (
          <button key={v} role="tab" aria-selected={tab === v} className={tab === v ? 'active' : ''} onClick={() => setTab(v)}>{label}</button>
        ))}
      </div>
      {tab === 'lifts' ? <LiftsView /> : <MobilityView />}
    </>
  );
}

function LiftsView() {
  const data = useLiveQuery(async () => ({ exercises: await db.exercises.toArray(), gyms: await db.gyms.toArray() }));
  const [editing, setEditing] = useState<Exercise>();
  const [q, setQ] = useState('');
  const [muscle, setMuscle] = useState<Muscle | ''>('');
  const [gear, setGear] = useState<Exercise['equipment'] | ''>('');
  if (!data) return null;
  if (editing) return <ExerciseEditor initial={editing} {...data} onClose={() => setEditing(undefined)} />;

  const have = new Set(data.exercises.map((e) => e.movement.toLowerCase()));
  const extra = CATALOG.filter((c) => !have.has(c.movement.toLowerCase())).map(fromCatalog);
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const match = (e: Exercise) => (!muscle || e.primaryMuscles.includes(muscle) || e.secondaryMuscles.includes(muscle))
    && (!gear || e.equipment === gear)
    && words.every((w) => [e.name, e.movement, e.equipment, ...e.primaryMuscles, ...e.secondaryMuscles].join(' ').toLowerCase().includes(w));
  const byName = (a: Exercise, b: Exercise) => a.movement.localeCompare(b.movement) || a.name.localeCompare(b.name);
  const mine = data.exercises.filter(match).sort(byName);
  const more = extra.filter(match).sort(byName);
  const row = (e: Exercise, added: boolean) => (
    <li key={e.id} className="ex-row">
      <button onClick={() => setEditing(e)} aria-label={added ? `Edit ${e.name}` : `Add ${e.name}`}>
        <span className="history-day">{e.name}{e.isHeavy && <span className="tag">heavy</span>}</span>
        <span className="muted small">
          {[e.name !== e.movement ? e.movement : '', e.primaryMuscles.join(', '), e.equipment, e.gymId ? `${data.gyms.find((g) => g.id === e.gymId)?.name ?? 'gym'} only` : '']
            .filter(Boolean).join(' · ')}
        </span>
      </button>
      <a className="link video" href={formVideos(e.movement)} target="_blank" rel="noreferrer" aria-label={`Form videos for ${e.movement}`}>▶ Form</a>
    </li>
  );

  return (
    <>
      <input type="search" className="search" aria-label="Search exercises or muscles" placeholder="Search exercises or muscles"
        value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="filters">
        <select aria-label="Muscle" value={muscle} onChange={(e) => setMuscle(e.target.value as Muscle | '')}>
          <option value="">Any muscle</option>
          {MUSCLES.map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
        <select aria-label="Equipment filter" value={gear} onChange={(e) => setGear(e.target.value as Exercise['equipment'] | '')}>
          <option value="">Any equipment</option>
          {EQUIPMENT.map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
      </div>
      <p className="muted small">Your exercises ({mine.length}). Each machine version is its own exercise, tagged with its gym; days plan the movement.</p>
      <ul className="history">{mine.map((e) => row(e, true))}</ul>
      <button className="secondary wide" onClick={() => setEditing(blankExercise(q.trim() || 'New exercise'))}>+ Add your own</button>
      {more.length > 0 && (
        <>
          <h3 className="sub-head">More to add ({more.length})</h3>
          <p className="muted small">From the coach's catalog. Tap one to add it to your list.</p>
          <ul className="history">{more.map((e) => row(e, false))}</ul>
        </>
      )}
      {!mine.length && !more.length && <p className="muted">No exercises match.</p>}
    </>
  );
}

function ExerciseEditor({ initial, exercises, gyms, onClose }: {
  initial: Exercise; exercises: Exercise[]; gyms: { id: string; name: string }[]; onClose: () => void;
}) {
  const [ex, setEx] = useState(initial);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const isNew = !exercises.some((e) => e.id === initial.id);
  const set = (patch: Partial<Exercise>) => setEx((e) => ({ ...e, ...patch }));
  const toggle = (key: 'primaryMuscles' | 'secondaryMuscles', m: Muscle) =>
    set({ [key]: ex[key].includes(m) ? ex[key].filter((x) => x !== m) : [...ex[key], m] });

  async function save() {
    const movement = ex.movement.trim() || ex.name.trim();
    const row = { ...ex, name: ex.name.trim() || movement, movement };
    if (!row.gymId) delete row.gymId;
    const others = exercises.filter((e) => e.id !== ex.id && e.movement === initial.movement);
    // The only version of a movement renames it everywhere, so days that plan it follow.
    if (!isNew && movement !== initial.movement && others.length === 0) await renameMovement(db, initial.movement, movement);
    await db.exercises.put(row);
    onClose();
  }

  return (
    <>
      <button className="link back" onClick={onClose}>‹ Exercises</button>
      <a className="link" href={formVideos(ex.movement)} target="_blank" rel="noreferrer">▶ Watch form videos for {ex.movement}</a>
      <label className="stack"><span className="muted small">Name</span>
        <input aria-label="Name" value={ex.name} onChange={(e) => set({ name: e.target.value, ...(isNew ? { movement: e.target.value } : {}) })} />
      </label>
      <label className="stack"><span className="muted small">Movement (shared by every gym version)</span>
        <input aria-label="Movement" list="movements" value={ex.movement} onChange={(e) => set({ movement: e.target.value })} />
        <datalist id="movements">{[...new Set(exercises.map((e) => e.movement))].map((m) => <option key={m} value={m} />)}</datalist>
      </label>
      <label className="field"><span>Gym</span>
        <select aria-label="Gym" value={ex.gymId ?? ''} onChange={(e) => set({ gymId: e.target.value || undefined })}>
          <option value="">Any gym</option>
          {gyms.map((g) => <option key={g.id} value={g.id}>{g.name} only</option>)}
        </select>
      </label>
      <label className="field"><span>Equipment</span>
        <select aria-label="Equipment" value={ex.equipment} onChange={(e) => set({ equipment: e.target.value as Exercise['equipment'] })}>
          {EQUIPMENT.map((q) => <option key={q}>{q}</option>)}
        </select>
      </label>
      <div className="num-grid two">
        <NumField label="Weight step (lb)" value={ex.increment} decimal onChange={(v) => set({ increment: v || 1 })} />
        <NumField label="Default rest (s)" value={ex.defaultRestSec} onChange={(v) => set({ defaultRestSec: v ?? 0 })} />
      </div>
      <label className="toggle">
        <span>Heavy lift (gets the heavy rest)</span>
        <input type="checkbox" checked={ex.isHeavy} onChange={(e) => set({ isHeavy: e.target.checked })} />
      </label>
      {(['primaryMuscles', 'secondaryMuscles'] as const).map((key) => (
        <div key={key}>
          <span className="muted small">{key === 'primaryMuscles' ? 'Main muscles' : 'Also works'}</span>
          <div className="muscle-chips">
            {MUSCLES.map((m) => (
              <button key={m} aria-pressed={ex[key].includes(m)} className={ex[key].includes(m) ? 'active' : ''} onClick={() => toggle(key, m)}>{m}</button>
            ))}
          </div>
        </div>
      ))}
      <input className="note" placeholder="Cue (optional)" value={ex.cue ?? ''} onChange={(e) => set({ cue: e.target.value || undefined })} />
      <div className="editor-buttons">
        {!isNew
          ? <button className="danger" onClick={async () => {
              if (!confirmDelete) { setConfirmDelete(true); return; }
              await db.exercises.delete(ex.id);
              onClose();
            }}>{confirmDelete ? 'Tap again' : 'Delete'}</button>
          : <span />}
        <button className="secondary" onClick={onClose}>Cancel</button>
        <button className="primary compact" onClick={save}>Save</button>
      </div>
    </>
  );
}
