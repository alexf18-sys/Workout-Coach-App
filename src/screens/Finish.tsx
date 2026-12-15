import { db } from '../db/db';
import { finishSession } from '../workout/session';
import SessionSets from './SessionSets';

/** Review before saving: the session is only marked finished when the user taps Save. */
export default function Finish({ sessionId, onBack, onSaved }: { sessionId: string; onBack: () => void; onSaved: () => void }) {
  async function save() {
    await finishSession(db, sessionId);
    localStorage.removeItem(`timer:${sessionId}`);
    onSaved();
  }
  return (
    <div className="workout">
      <header className="topbar">
        <button className="link" onClick={onBack}>‹ Workout</button>
        <h1>Review</h1>
        <span className="spacer" />
      </header>
      <div className="workout-body">
        <p className="muted small">Tap a set to edit or delete it.</p>
        <SessionSets sessionId={sessionId} />
      </div>
      <div className="finish-bar">
        <button className="secondary" onClick={onBack}>Add more sets</button>
        <button className="primary compact" onClick={save}>Save</button>
      </div>
    </div>
  );
}
