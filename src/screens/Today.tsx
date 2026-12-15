import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { activeDays, nextDay } from '../db/queries';
import { openSession, startSession } from '../workout/session';
import BlockList from './BlockList';

export default function Today({ onOpenWorkout }: { onOpenWorkout: (sessionId: string) => void }) {
  const next = useLiveQuery(() => nextDay(db));
  const days = useLiveQuery(() => activeDays(db));
  const [dayId, setDayId] = useState<string>();
  const gyms = useLiveQuery(() => db.gyms.toArray());
  const open = useLiveQuery(async () => {
    const s = await openSession(db);
    return { session: s, day: s && await db.days.get(s.dayId) };
  });
  const [gymId, setGymId] = useState<string>();
  if (!days || !gyms || !open) return null;
  const day = days.find((d) => d.id === dayId) ?? next;
  if (!day) return <p className="muted">No days in the program yet. Add one under Program.</p>;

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
      <label className="field">
        <span className="muted">{day.id === next?.id ? 'Next up' : 'Instead of the next day'}</span>
        <select aria-label="Day" value={day.id} onChange={(e) => setDayId(e.target.value)}>
          {days.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
      </label>
      <h2>{day.name}</h2>
      <BlockList blocks={day.blocks} />
      <label className="field">
        <span>Gym</span>
        <select aria-label="Gym" value={chosenGym} onChange={(e) => setGymId(e.target.value)}>
          {gyms.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
        </select>
      </label>
      <button className="primary" onClick={async () => onOpenWorkout(await startSession(db, day.id, chosenGym))}>Start</button>
    </>
  );
}
