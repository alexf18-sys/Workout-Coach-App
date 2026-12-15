import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import type { SetLog } from '../db/types';
import { deleteSet, sessionSets, updateSet } from '../workout/session';

/** Every set of a session grouped by exercise, in the order first done; tap a set to edit or delete it. */
export default function SessionSets({ sessionId }: { sessionId: string }) {
  const data = useLiveQuery(async () => ({
    sets: await sessionSets(db, sessionId),
    exercises: await db.exercises.toArray(),
  }), [sessionId]);
  const [editing, setEditing] = useState<string>();
  if (!data) return null;
  if (data.sets.length === 0) return <p className="muted">No sets logged.</p>;

  const groups = new Map<string, SetLog[]>();
  for (const s of data.sets) groups.set(s.exerciseId, [...(groups.get(s.exerciseId) ?? []), s]);

  return (
    <>
      {[...groups].map(([exerciseId, sets]) => (
        <section key={exerciseId} className="card">
          <h2>{data.exercises.find((e) => e.id === exerciseId)?.name ?? 'Deleted exercise'}</h2>
          {sets.map((s, i) => editing === s.id
            ? <SetEditor key={s.id} set={s} onClose={() => setEditing(undefined)} />
            : (
              <button key={s.id} className="set-row" onClick={() => setEditing(s.id)} aria-label={`Edit set ${i + 1}`}>
                <span className="muted">{i + 1}</span>
                <span>{s.weight} {s.unit} × {s.reps}</span>
                {s.isWarmup && <span className="tag">warm-up</span>}
                <span className="muted">{s.rir === 4 ? '4+' : s.rir} left</span>
                {s.note && <span className="set-note">{s.note}</span>}
              </button>
            ))}
        </section>
      ))}
    </>
  );
}

function SetEditor({ set, onClose }: { set: SetLog; onClose: () => void }) {
  const [weight, setWeight] = useState(String(set.weight));
  const [reps, setReps] = useState(String(set.reps));
  const [rir, setRir] = useState<SetLog['rir']>(set.rir);
  const [note, setNote] = useState(set.note ?? '');
  const [isWarmup, setIsWarmup] = useState(set.isWarmup);

  async function save() {
    await updateSet(db, set.id, {
      weight: Math.max(0, Number(weight) || 0),
      reps: Math.max(0, Math.round(Number(reps) || 0)),
      rir,
      note: note.trim() || undefined,
      isWarmup,
    });
    onClose();
  }

  return (
    <div className="set-editor">
      <div className="steppers">
        <label className="stack"><span className="muted small">Weight ({set.unit})</span>
          <input type="number" inputMode="decimal" value={weight} onChange={(e) => setWeight(e.target.value)} />
        </label>
        <label className="stack"><span className="muted small">Reps</span>
          <input type="number" inputMode="numeric" value={reps} onChange={(e) => setReps(e.target.value)} />
        </label>
      </div>
      <div className="rir-chips" role="radiogroup" aria-label="Reps left">
        {([0, 1, 2, 3, 4] as const).map((r) => (
          <button key={r} role="radio" aria-checked={rir === r} className={rir === r ? 'active' : ''}
            onClick={() => setRir(r)}>{r === 4 ? '4+' : r}</button>
        ))}
      </div>
      <label className="toggle">
        <span>Warm-up set (left out of progress)</span>
        <input type="checkbox" checked={isWarmup} onChange={(e) => setIsWarmup(e.target.checked)} />
      </label>
      <input className="note" placeholder="Note (optional)" value={note} maxLength={120} onChange={(e) => setNote(e.target.value)} />
      <div className="editor-buttons">
        <button className="danger" onClick={async () => { await deleteSet(db, set.id); onClose(); }}>Delete</button>
        <button className="secondary" onClick={onClose}>Cancel</button>
        <button className="primary compact" onClick={save}>Save</button>
      </div>
    </div>
  );
}
