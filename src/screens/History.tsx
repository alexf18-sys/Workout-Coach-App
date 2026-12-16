import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { historyList } from '../workout/session';
import SessionSets from './SessionSets';
import { shortcutUrl, workoutForHealth, WORKOUT_SHORTCUT } from '../data/healthSync';

const dateFmt = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' });

export default function History() {
  const rows = useLiveQuery(() => historyList(db));
  const [openId, setOpenId] = useState<string>();
  if (!rows) return null;

  const open = rows.find((r) => r.session.id === openId);
  if (open) {
    return (
      <>
        <button className="link back" onClick={() => setOpenId(undefined)}>‹ All sessions</button>
        <h2>{open.dayName}</h2>
        <p className="muted small">{dateFmt.format(new Date(open.session.startedAt))}{open.gymName && ` · ${open.gymName}`} · {open.minutes} min</p>
        <SessionSets sessionId={open.session.id} />
        {open.session.finishedAt && (
          <button className="secondary wide" onClick={() => {
            location.href = shortcutUrl(WORKOUT_SHORTCUT, workoutForHealth(open.session.startedAt, open.session.finishedAt!, open.dayName));
          }}>Log to Apple Health</button>
        )}
      </>
    );
  }

  if (rows.length === 0) return <p className="muted">No workouts yet. Finished sessions show up here.</p>;
  return (
    <ul className="history">
      {rows.map((r) => (
        <li key={r.session.id}>
          <button onClick={() => setOpenId(r.session.id)}>
            <span className="history-day">{r.dayName}</span>
            <span className="muted small">
              {dateFmt.format(new Date(r.session.startedAt))}{r.gymName && ` · ${r.gymName}`} · {r.minutes} min · {r.setCount} sets
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
