import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { activeDays, nextDay } from '../db/queries';
import { openSession, startSession } from '../workout/session';
import BlockList from './BlockList';
import { getSettings } from '../db/queries';
import { decideEasyWeek, easyWeekActive, easyWeekSuggestion } from '../coach/queries';
import Reviews from './Reviews';
import Week from './Week';
import type { GoalProfile } from '../db/types';
import type { GeneratedPlan } from '../coach/generate';

const dateFmt = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' });

interface Props {
  onOpenWorkout: (sessionId: string) => void;
  onEditGoals: (profile: GoalProfile) => void;
  onReplan: (plan: GeneratedPlan, reason: string) => void;
}

export default function Today({ onOpenWorkout, onEditGoals, onReplan }: Props) {
  const next = useLiveQuery(() => nextDay(db));
  const days = useLiveQuery(() => activeDays(db));
  const [dayId, setDayId] = useState<string>();
  const gyms = useLiveQuery(() => db.gyms.toArray());
  const open = useLiveQuery(async () => {
    const s = await openSession(db);
    return { session: s, day: s && await db.days.get(s.dayId) };
  });
  const [gymId, setGymId] = useState<string>();
  const coach = useLiveQuery(async () => ({
    suggestion: await easyWeekSuggestion(db, new Date()),
    easyUntil: (await getSettings(db)).easyWeekUntil,
  }));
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
      {coach?.easyUntil && easyWeekActive(coach.easyUntil, new Date()) && (
        <p className="easy small">Easy week until {dateFmt.format(new Date(coach.easyUntil))}: same weights, half the sets.</p>
      )}
      <Week />
      <Reviews onEditGoals={onEditGoals} onReplan={onReplan} />
      {coach?.suggestion && (
        <section className="card suggestion" aria-label="Suggestion">
          <h2>Time for an easy week?</h2>
          <p className="small">{coach.suggestion} Same weights, half the sets for 7 days.</p>
          <div className="log-row">
            <button className="primary compact" onClick={() => decideEasyWeek(db, coach.suggestion!, true)}>Accept</button>
            <button className="secondary" onClick={() => decideEasyWeek(db, coach.suggestion!, false)}>Skip</button>
          </div>
        </section>
      )}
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
