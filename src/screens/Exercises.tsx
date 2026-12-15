import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import type { Exercise, Muscle } from '../db/types';
import { blankExercise, renameMovement } from '../program/edit';
import { NumField } from './Program';

const MUSCLES: Muscle[] = ['chest', 'back', 'shoulders', 'biceps', 'triceps', 'forearms', 'quads', 'hamstrings', 'glutes', 'calves', 'core'];
const EQUIPMENT: Exercise['equipment'][] = ['barbell', 'dumbbell', 'machine', 'cable', 'bodyweight'];

export default function ExercisesView() {
  const data = useLiveQuery(async () => ({ exercises: await db.exercises.toArray(), gyms: await db.gyms.toArray() }));
  const [editing, setEditing] = useState<Exercise>();
  if (!data) return null;
  if (editing) return <ExerciseEditor initial={editing} {...data} onClose={() => setEditing(undefined)} />;

  const sorted = [...data.exercises].sort((a, b) => a.movement.localeCompare(b.movement) || a.name.localeCompare(b.name));
  return (
    <>
      <p className="muted small">Each machine version is its own exercise, tagged with its gym. Days plan the movement.</p>
      <ul className="history">
        {sorted.map((e) => (
          <li key={e.id}>
            <button onClick={() => setEditing(e)}>
              <span className="history-day">{e.name}{e.isHeavy && <span className="tag">heavy</span>}</span>
              <span className="muted small">
                {e.movement}{e.gymId ? ` · ${data.gyms.find((g) => g.id === e.gymId)?.name ?? 'gym'} only` : ''} · {e.equipment} · +{e.increment} lb
              </span>
            </button>
          </li>
        ))}
      </ul>
      <button className="secondary wide" onClick={() => setEditing(blankExercise('New exercise'))}>+ New exercise</button>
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
