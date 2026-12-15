import { db } from '../db/db';
import { decide } from '../coach/changes';
import type { Suggestion } from '../coach/triggers';

/** One short note after a workout. The plan changes only on Accept. */
export default function AfterWorkout({ suggestion, onDone }: { suggestion: Suggestion; onDone: () => void }) {
  const choose = async (accept: boolean) => { await decide(db, suggestion, accept); onDone(); };
  const info = suggestion.action.type === 'none';
  return (
    <div className="sheet-backdrop">
      <section className="sheet" role="dialog" aria-label="Coach note">
        <h2>{suggestion.trigger}</h2>
        <p className="small">{suggestion.proposal}</p>
        <div className="log-row">
          <button className="primary compact" onClick={() => choose(true)}>{info ? 'Got it' : 'Accept'}</button>
          {!info && <button className="secondary" onClick={() => choose(false)}>Skip</button>}
        </div>
      </section>
    </div>
  );
}
