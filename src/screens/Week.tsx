import { useState, type FormEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, SINGLETON } from '../db/db';
import { getSettings, updateSettings } from '../db/queries';
import { dayKey } from '../body/body';
import { defaultTrainingDays, nextTrainingDate, WEEKDAYS, weekSummary } from '../coach/week';

const longFmt = new Intl.DateTimeFormat(undefined, { weekday: 'long' });

/** This week at a glance: planned training days, what got done, and the weekly score. */
export default function Week() {
  const [editing, setEditing] = useState(false);
  const [logging, setLogging] = useState(false);
  const data = useLiveQuery(async () => {
    const now = new Date();
    const since = new Date(now.getTime() - 8 * 86400000).toISOString();
    const [settings, profile, sessions, logs, days] = await Promise.all([
      getSettings(db), db.goalProfile.get(SINGLETON), db.sessions.where('startedAt').aboveOrEqual(since).toArray(),
      db.bodyLogs.toArray(), db.days.toArray(),
    ]);
    const trainingDays = settings.trainingDays ?? defaultTrainingDays(profile?.daysPerWeek);
    const skipped = settings.skippedDays ?? [];
    return {
      now, trainingDays, skipped,
      week: weekSummary(now, trainingDays, sessions, skipped, logs, settings.body ?? {}, new Map(days.map((d) => [d.id, d.name]))),
    };
  });
  if (!data) return null;
  const { now, trainingDays, skipped, week } = data;
  const today = week.days.find((d) => d.today)!;
  const next = nextTrainingDate(now, trainingDays, skipped);

  const toggleDay = (i: number) => updateSettings(db, { trainingDays: trainingDays.includes(i) ? trainingDays.filter((d) => d !== i) : [...trainingDays, i].sort() });
  const skipToday = () => updateSettings(db, { skippedDays: [...skipped.filter((d) => d >= dayKey(new Date(now.getTime() - 60 * 86400000))), today.date] });
  const unskip = () => updateSettings(db, { skippedDays: skipped.filter((d) => d !== today.date) });

  return (
    <section className="card week" aria-label="This week">
      <div className="card-head">
        <h2>This week</h2>
        <span className="score" aria-label={`Weekly score ${week.score} of 100`}>{week.score}</span>
      </div>
      <ol className="week-days">
        {week.days.map((d) => {
          const state = d.done.length ? 'done' : d.skipped ? 'skipped' : d.planned && d.past ? 'missed' : d.planned ? 'planned' : 'rest';
          const label = `${longFmt.format(new Date(d.date + 'T12:00:00'))}: ${d.done.length ? `done, ${d.done.join(', ')}`
            : d.skipped ? "can't go" : d.planned ? (d.past ? 'missed' : 'training day') : 'rest day'}`;
          return (
            <li key={d.date} className={`${state}${d.today ? ' today' : ''}`} aria-label={label}>
              <span>{WEEKDAYS[d.weekday].slice(0, 1)}</span>
              <b>{d.done.length ? '✓' : d.skipped ? '–' : d.planned ? '●' : ''}</b>
            </li>
          );
        })}
      </ol>
      <ul className="score-parts">
        {week.parts.map((p) => (
          <li key={p.label}>
            <span>{p.label}</span><span className="muted">{p.detail}</span>
            <div className="meter" role="img" aria-label={`${p.label}: ${Math.round(p.value * 100)}%`}><i style={{ width: `${p.value * 100}%` }} /></div>
          </li>
        ))}
      </ul>
      {today.skipped && (
        <p className="small">Taking today off. Your next workout waits for {next ? longFmt.format(next) : 'your next training day'}.{' '}
          <button className="link" onClick={unskip}>Undo</button></p>
      )}
      {editing ? (
        <>
          <p className="muted small">Tap the days you plan to train.</p>
          <div className="weekday-pick" role="group" aria-label="Training days">
            {WEEKDAYS.map((w, i) => (
              <button key={w} aria-pressed={trainingDays.includes(i)} className={trainingDays.includes(i) ? 'active' : ''} onClick={() => toggleDay(i)}>{w}</button>
            ))}
          </div>
          <button className="secondary wide" onClick={() => setEditing(false)}>Done</button>
        </>
      ) : (
        <div className="week-actions">
          {!today.skipped && !today.done.length && today.planned && <button className="secondary" onClick={skipToday}>Can't go today</button>}
          <button className="secondary" onClick={() => setLogging(true)}>Log other workout</button>
          <button className="link" onClick={() => setEditing(true)}>Training days</button>
        </div>
      )}
      {logging && <OtherWorkout onClose={() => setLogging(false)} />}
    </section>
  );
}

const TYPES = ['Run', 'Walk', 'Bike', 'Swim', 'Class', 'Yoga', 'Hike', 'Sport', 'Home workout', 'Other'];
const EFFORT = ['Easy', 'Moderate', 'Hard'];

/** A workout that isn't on the plan: a run, a class, a game. It counts toward the week. */
function OtherWorkout({ onClose }: { onClose: () => void }) {
  const [date, setDate] = useState(dayKey());
  const [type, setType] = useState(TYPES[0]);
  const [minutes, setMinutes] = useState('');
  const [effort, setEffort] = useState(1);
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const m = Number(minutes);
    if (!m || m <= 0 || m > 600) { setErr('Enter how many minutes.'); return; }
    const start = date === dayKey() ? new Date(Date.now() - m * 60000) : new Date(`${date}T12:00:00`);
    await db.sessions.add({ id: crypto.randomUUID(), dayId: '', title: type, startedAt: start.toISOString(),
      finishedAt: new Date(start.getTime() + m * 60000).toISOString(), notes: [EFFORT[effort], note.trim()].filter(Boolean).join(' · ') });
    onClose();
  };
  return (
    <form className="sheet" role="dialog" aria-label="Log other workout" onSubmit={save}>
      <h2>Log other workout</h2>
      <p className="muted small">A run, a class or a game. It counts toward your week and shows in History; it doesn't move your program.</p>
      <div className="body-form">
        <label className="num-field"><span className="small muted">Date</span>
          <input type="date" value={date} max={dayKey()} onChange={(e) => setDate(e.target.value || dayKey())} /></label>
        <label className="num-field"><span className="small muted">Type</span>
          <select value={type} onChange={(e) => setType(e.target.value)}>{TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>
        <label className="num-field"><span className="small muted">Minutes</span>
          <input inputMode="numeric" value={minutes} onChange={(e) => { setMinutes(e.target.value); setErr(''); }} /></label>
        <label className="num-field"><span className="small muted">Effort</span>
          <select value={effort} onChange={(e) => setEffort(Number(e.target.value))}>{EFFORT.map((x, i) => <option key={x} value={i}>{x}</option>)}</select></label>
      </div>
      <label className="stack"><span className="small muted">Notes</span>
        <input value={note} maxLength={140} placeholder="Optional" onChange={(e) => setNote(e.target.value)} /></label>
      {err && <p className="warn small" role="alert">{err}</p>}
      <div className="editor-buttons two">
        <button className="primary compact" type="submit">Save</button>
        <button className="secondary" type="button" onClick={onClose}>Cancel</button>
      </div>
    </form>
  );
}
