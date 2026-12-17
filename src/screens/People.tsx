import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { getSettings } from '../db/queries';
import { leaderboard } from '../coach/leaderboard';
import {
  activeProfile, clearProfile, renameProfile, switchProfile, useProfiles,
} from '../profiles';

/** Top-bar dropdown that shows who is training and switches to someone else. */
export function ProfileSwitcher() {
  const profiles = useProfiles();
  const me = activeProfile();
  return (
    <select className="who" aria-label="Who's training" value={me.id} onChange={(e) => switchProfile(e.target.value)}>
      {profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
    </select>
  );
}

/** Settings card: rename people, switch to them, and erase someone's data. */
export function PeopleCard() {
  const profiles = useProfiles();
  const me = activeProfile();
  const [confirm, setConfirm] = useState<string>();
  return (
    <section className="card">
      <h2>People</h2>
      <p className="muted small">Each person has their own program, workouts, body log, settings and coach on this phone. Pick who's training from the name at the top.</p>
      <ul className="people">
        {profiles.map((p) => (
          <li key={p.id}>
            <input aria-label={`Name of ${p.name}`} defaultValue={p.name} maxLength={20}
              onBlur={(e) => renameProfile(p.id, e.target.value)} />
            {p.id === me.id ? <span className="muted small">Using now</span>
              : <button className="link" onClick={() => switchProfile(p.id)}>Switch</button>}
            <button className="link danger-text" onClick={async () => {
              if (confirm !== p.id) { setConfirm(p.id); return; }
              await clearProfile(p.id);
              setConfirm(undefined);
            }}>{confirm === p.id ? `Erase ${p.name}'s data?` : 'Erase'}</button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Progress card comparing everyone on this phone over the last 7 days. */
export function Leaderboard() {
  const profiles = useProfiles();
  const rows = useLiveQuery(async () => {
    if (profiles.length < 2) return undefined;
    const unit = (await getSettings(db)).unit;
    return { unit, rows: await leaderboard(profiles, { id: activeProfile().id, db }, unit) };
  }, [profiles]);
  if (!rows) return null;
  return (
    <section className="card">
      <h2>Leaderboard</h2>
      <p className="muted small">Last 7 days. Most workouts wins; sets break a tie.</p>
      <ol className="standings">
        {rows.rows.map((r, i) => (
          <li key={r.profile.id} className={i === 0 && r.workouts > 0 ? 'lead' : ''}>
            <b>{i + 1}</b>
            <span>{r.profile.name}{r.profile.id === activeProfile().id ? ' (you)' : ''}</span>
            <span className="muted small">{r.workouts} workout{r.workouts === 1 ? '' : 's'} · {r.sets} sets · {r.volume.toLocaleString()} {rows.unit} · {r.month} in 4 weeks</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
