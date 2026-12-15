import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { getSettings } from '../db/queries';
import { leaderboard } from '../coach/leaderboard';
import {
  activeProfile, addProfile, deleteProfile, renameProfile, switchProfile, useProfiles,
} from '../profiles';

/** Top-bar button that shows who is training and lets them switch. Hidden with only one person. */
export function ProfileSwitcher() {
  const profiles = useProfiles();
  const [open, setOpen] = useState(false);
  const me = activeProfile();
  if (profiles.length < 2) return null;
  return (
    <>
      <button className="who" aria-label={`Training: ${me.name}. Switch person`} onClick={() => setOpen(true)}>{me.name} ▾</button>
      {open && (
        <div className="sheet" role="dialog" aria-label="Who's training?">
          <h2>Who's training?</h2>
          <div className="sheet-list">
            {profiles.map((p) => (
              <button key={p.id} aria-current={p.id === me.id} onClick={() => (p.id === me.id ? setOpen(false) : switchProfile(p.id))}>
                {p.name}{p.id === me.id ? ' ✓' : ''}
              </button>
            ))}
          </div>
          <button className="secondary wide" onClick={() => setOpen(false)}>Cancel</button>
        </div>
      )}
    </>
  );
}

/** Settings card: add, rename, switch to and delete people. */
export function PeopleCard() {
  const profiles = useProfiles();
  const me = activeProfile();
  const [name, setName] = useState('');
  const [confirm, setConfirm] = useState<string>();
  return (
    <section className="card">
      <h2>People</h2>
      <p className="muted small">Each person has their own program, workouts, body log, settings and coach. Switch with the name at the top.</p>
      <ul className="people">
        {profiles.map((p) => (
          <li key={p.id}>
            <input aria-label={`Name of ${p.name}`} defaultValue={p.name} maxLength={20}
              onBlur={(e) => renameProfile(p.id, e.target.value)} />
            {p.id === me.id ? <span className="muted small">Using now</span>
              : <button className="link" onClick={() => switchProfile(p.id)}>Switch</button>}
            {profiles.length > 1 && (
              <button className="link danger-text" onClick={async () => {
                if (confirm !== p.id) { setConfirm(p.id); return; }
                await deleteProfile(p.id);
                setConfirm(undefined);
              }}>{confirm === p.id ? `Delete ${p.name}'s data?` : 'Delete'}</button>
            )}
          </li>
        ))}
      </ul>
      <form className="add-person" onSubmit={(e) => { e.preventDefault(); addProfile(name); setName(''); }}>
        <input aria-label="New person's name" placeholder="Name" value={name} maxLength={20} onChange={(e) => setName(e.target.value)} />
        <button className="secondary" type="submit">Add person</button>
      </form>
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
