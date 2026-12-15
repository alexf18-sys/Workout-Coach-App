import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { deleteGym } from '../program/edit';

export default function GymsView() {
  const gyms = useLiveQuery(() => db.gyms.toArray());
  const [message, setMessage] = useState<string>();
  if (!gyms) return null;
  return (
    <>
      <p className="muted small">Machine versions of an exercise can be tied to one gym. Today's gym picker swaps them in.</p>
      {gyms.map((g) => (
        <div key={g.id} className="field">
          <input aria-label="Gym name" defaultValue={g.name} onChange={(e) => db.gyms.update(g.id, { name: e.target.value })} />
          <button className="danger" onClick={async () => {
            setMessage((await deleteGym(db, g.id)) ? undefined
              : gyms.length <= 1 ? 'You need at least one gym.' : `Move or delete ${g.name}'s machine versions first.`);
          }}>Delete</button>
        </div>
      ))}
      {message && <p className="warn small">{message}</p>}
      <button className="secondary wide" onClick={() => db.gyms.add({ id: crypto.randomUUID(), name: `Gym ${gyms.length + 1}` })}>
        + Add gym
      </button>
    </>
  );
}
