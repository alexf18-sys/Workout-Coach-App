import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { nextDay } from '../db/queries';
import BlockList from './BlockList';

export default function Today() {
  const day = useLiveQuery(() => nextDay(db));
  const gyms = useLiveQuery(() => db.gyms.toArray());
  const [gymId, setGymId] = useState<string>();
  if (!day || !gyms) return null;

  return (
    <>
      <p className="muted">Next up</p>
      <h2>{day.name}</h2>
      <BlockList blocks={day.blocks} />
      <label className="field">
        <span>Gym</span>
        <select value={gymId ?? gyms[0]?.id} onChange={(e) => setGymId(e.target.value)}>
          {gyms.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
        </select>
      </label>
      <button className="primary" disabled>Start</button>
      <p className="muted small">Workout logging arrives in Milestone 2.</p>
    </>
  );
}
