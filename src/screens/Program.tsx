import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { activeDays } from '../db/queries';
import type { Block, PlannedExercise } from '../db/types';
import { addDay, deleteDay, move, moveDay, newPlanned, saveBlocks } from '../program/edit';
import BlockList from './BlockList';
import ExercisesView from './Exercises';
import GymsView from './Gyms';

type View = 'days' | 'exercises' | 'gyms' | 'changes';

export default function ProgramScreen() {
  const [view, setView] = useState<View>('days');
  const [editingDay, setEditingDay] = useState<string>();

  if (editingDay) return <DayEditor dayId={editingDay} onBack={() => setEditingDay(undefined)} />;
  return (
    <>
      <div className="segmented four" role="tablist">
        {(['days', 'exercises', 'gyms', 'changes'] as const).map((v) => (
          <button key={v} role="tab" aria-selected={view === v} className={view === v ? 'active' : ''} onClick={() => setView(v)}>
            {v[0].toUpperCase() + v.slice(1)}
          </button>
        ))}
      </div>
      {view === 'days' && <DaysView onEdit={setEditingDay} />}
      {view === 'exercises' && <ExercisesView />}
      {view === 'gyms' && <GymsView />}
      {view === 'changes' && <ChangesView />}
    </>
  );
}

function DaysView({ onEdit }: { onEdit: (id: string) => void }) {
  const days = useLiveQuery(() => activeDays(db));
  if (!days) return null;
  return (
    <>
      <p className="muted small">Days rotate in this order, whatever the weekday.</p>
      {days.map((d, i) => (
        <section key={d.id} className="card">
          <div className="card-head">
            <h2>{i + 1}. {d.name}</h2>
            <div className="icon-row">
              <button aria-label={`Move ${d.name} up`} disabled={i === 0} onClick={() => moveDay(db, d.id, -1)}>↑</button>
              <button aria-label={`Move ${d.name} down`} disabled={i === days.length - 1} onClick={() => moveDay(db, d.id, 1)}>↓</button>
              <button aria-label={`Edit ${d.name}`} onClick={() => onEdit(d.id)}>Edit</button>
            </div>
          </div>
          <BlockList blocks={d.blocks} />
        </section>
      ))}
      <button className="secondary wide" onClick={async () => onEdit(await addDay(db, `Day ${days.length + 1}`))}>+ Add day</button>
    </>
  );
}

function DayEditor({ dayId, onBack }: { dayId: string; onBack: () => void }) {
  const data = useLiveQuery(async () => ({
    day: await db.days.get(dayId),
    movements: [...new Set((await db.exercises.toArray()).map((e) => e.movement))].sort(),
  }), [dayId]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  if (!data) return null;
  const { day, movements } = data;
  if (!day) return null;

  // Each edit reads the stored day first, so quick taps never undo each other.
  const save = (edit: (blocks: Block[]) => Block[]) => db.transaction('rw', db.days, async () => {
    const fresh = await db.days.get(day.id);
    if (fresh) await saveBlocks(db, day.id, edit(fresh.blocks));
  });
  const setItem = (bi: number, ii: number, patch: Partial<PlannedExercise>) =>
    save((blocks) => blocks.map((b, i) => (i !== bi ? b : { ...b, items: b.items.map((it, j) => (j === ii ? { ...it, ...patch } : it)) })));

  return (
    <>
      <button className="link back" onClick={onBack}>‹ Program</button>
      <label className="stack">
        <span className="muted small">Day name</span>
        <input aria-label="Day name" defaultValue={day.name} onChange={(e) => db.days.update(day.id, { name: e.target.value })} />
      </label>

      {day.blocks.map((b, bi) => (
        <section key={bi} className="card">
          <div className="card-head">
            <h2>Block {b.letter}</h2>
            <div className="icon-row">
              <button aria-label={`Move block ${b.letter} up`} disabled={bi === 0} onClick={() => save((bl) => move(bl, bi, -1))}>↑</button>
              <button aria-label={`Move block ${b.letter} down`} disabled={bi === day.blocks.length - 1} onClick={() => save((bl) => move(bl, bi, 1))}>↓</button>
              <button aria-label={`Delete block ${b.letter}`} onClick={() => save((bl) => bl.filter((_, i) => i !== bi))}>✕</button>
            </div>
          </div>
          {b.items.map((it, ii) => (
            <PlannedEditor key={ii} item={it} movements={movements}
              onChange={(patch) => setItem(bi, ii, patch)}
              onRemove={() => save((bl) => bl.map((x, i) => (i !== bi ? x : { ...x, items: x.items.filter((_, j) => j !== ii) })))} />
          ))}
          {b.items.length < 3 && (
            <button className="secondary wide" onClick={() => save((bl) => bl.map((x, i) => (i !== bi ? x : { ...x, items: [...x.items, newPlanned(movements[0])] })))}>
              + Pair another exercise
            </button>
          )}
        </section>
      ))}

      <button className="secondary wide" onClick={() => save((bl) => [...bl, { letter: '', items: [newPlanned(movements[0])], roundRestSec: 90 }])}>
        + Add block
      </button>
      <button className="danger wide" onClick={async () => {
        if (!confirmDelete) { setConfirmDelete(true); return; }
        await deleteDay(db, day.id);
        onBack();
      }}>{confirmDelete ? 'Tap again to delete this day' : 'Delete day'}</button>
    </>
  );
}

function PlannedEditor({ item, movements, onChange, onRemove }: {
  item: PlannedExercise; movements: string[]; onChange: (p: Partial<PlannedExercise>) => void; onRemove: () => void;
}) {
  return (
    <div className="planned">
      <div className="planned-head">
        <select aria-label="Exercise" value={item.movement} onChange={(e) => onChange({ movement: e.target.value })}>
          {movements.map((m) => <option key={m}>{m}</option>)}
        </select>
        <button className="icon-btn" aria-label={`Remove ${item.movement}`} onClick={onRemove}>✕</button>
      </div>
      <div className="num-grid">
        <NumField label="Sets" value={item.sets} onChange={(v) => onChange({ sets: Math.max(1, v ?? 1) })} />
        <NumField label="Reps min" value={item.repMin} onChange={(v) => onChange({ repMin: v ?? 1 })} />
        <NumField label="Reps max" value={item.repMax} onChange={(v) => onChange({ repMax: v ?? 1 })} />
        <NumField label="Reps left" value={item.targetRir} onChange={(v) => onChange({ targetRir: v ?? 0 })} />
        <NumField label="Target wt" value={item.targetWeight} blank decimal onChange={(v) => onChange({ targetWeight: v })} />
        <NumField label="Rest (s)" value={item.restSec} blank onChange={(v) => onChange({ restSec: v })} />
      </div>
      <input className="note" placeholder="Lighter option for off days (optional)" value={item.lightOption ?? ''}
        onChange={(e) => onChange({ lightOption: e.target.value || undefined })} />
    </div>
  );
}

/** A small number input; with `blank`, an empty field means "not set". */
export function NumField({ label, value, blank, decimal, onChange }: {
  label: string; value?: number; blank?: boolean; decimal?: boolean; onChange: (v: number | undefined) => void;
}) {
  return (
    <label className="num-field">
      <span className="muted small">{label}</span>
      <input type="number" inputMode={decimal ? 'decimal' : 'numeric'} aria-label={label} value={value ?? ''}
        placeholder={blank ? '–' : undefined}
        onChange={(e) => {
          const raw = e.target.value;
          if (raw === '') { onChange(blank ? undefined : 0); return; }
          const n = Number(raw);
          if (!Number.isNaN(n)) onChange(Math.max(0, n));
        }} />
    </label>
  );
}


/** Every suggestion the coach made, with its reason and what was decided. */
function ChangesView() {
  const changes = useLiveQuery(async () => (await db.planChanges.toArray()).sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
  if (!changes) return null;
  if (!changes.length) return <p className="muted small">No suggestions yet. They show up here with the reason and your answer.</p>;
  return (
    <section className="card">
      {changes.map((c) => (
        <div key={c.id} className="change-row">
          <p className="small"><strong>{c.trigger}</strong></p>
          <p className="small">{c.proposal}</p>
          <p className={`muted small status-${c.status}`}>
            {c.status === 'accepted' ? 'Accepted' : c.status === 'skipped' ? 'Skipped' : 'Pending'} · {new Date(c.decidedAt ?? c.createdAt).toLocaleDateString()}
          </p>
        </div>
      ))}
    </section>
  );
}
