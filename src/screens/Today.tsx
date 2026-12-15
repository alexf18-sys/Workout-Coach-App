import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { nextDay } from '../db/queries';
import { openSession, startSession } from '../workout/session';
import BlockList from './BlockList';

export default function Today({ onOpenWorkout }: { onOpenWorkout: (sessionId: string) => void }) {
  const day = useLiveQuery(() => nextDay(db));
  const gyms = useLiveQuery(() => db.gyms.toArray());
  const open = useLiveQuery(async () => {
    const s = await openSession(db);
    return { session: s, day: s && await db.days.get(s.dayId) };
  });
  const [gymId, setGymId] = useState<string>();
  if (!day || !gyms || !open) return null;

  if (open.session) {
    return (
      <>
        <p className="muted">Workout in progress</p>
        <h2>{open.day?.name}</h2>
        <button className="primary" onClick={() => onOpenWorkout(open.session!.id)}>Resume workout</button>
      </>
    );
  }

  const chosenGym = gymId ?? gyms[0]?.id;
  return (
    <>
      <p className="muted">Next up</p>
      <h2>{day.name}</h2>
      <BlockList blocks={day.blocks} />
      <label className="field">
        <span>Gym</span>
        <select value={chosenGym} onChange={(e) => setGymId(e.target.value)}>
          {gyms.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
        </select>
      </label>
      <button className="primary" onClick={async () => onOpenWorkout(await startSession(db, day.id, chosenGym))}>Start</button>
    </>
  );
}
