import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { getSettings } from '../db/queries';
import type { Muscle, SetLog } from '../db/types';
import { bestSet, e1rm, weekStart, weeklySetsPerMuscle } from '../coach/progression';

const MUSCLES: Muscle[] = ['chest', 'back', 'shoulders', 'biceps', 'triceps', 'forearms', 'quads', 'hamstrings', 'glutes', 'calves', 'core'];
const TARGET = 10;
const monthFmt = new Intl.DateTimeFormat(undefined, { month: 'long' });

export default function Progress() {
  const data = useLiveQuery(async () => {
    const now = new Date();
    const exercises = await db.exercises.toArray();
    const week = await db.setLogs.where('loggedAt').aboveOrEqual(weekStart(now).toISOString()).toArray();
    const thisMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const recent = await db.setLogs.where('loggedAt').aboveOrEqual(lastMonth.toISOString()).toArray();
    const settings = await getSettings(db);
    const lifts = settings.mainLifts.map((movement) => {
      const ids = new Set(exercises.filter((e) => e.movement === movement).map((e) => e.id));
      const sets = recent.filter((s) => ids.has(s.exerciseId));
      const inMonth = (s: SetLog) => new Date(s.loggedAt) >= thisMonth;
      return { movement, now: bestSet(sets.filter(inMonth)), before: bestSet(sets.filter((s) => !inMonth(s))) };
    });
    return { perMuscle: weeklySetsPerMuscle(week, exercises), lifts, thisMonth, lastMonth };
  });
  if (!data) return null;

  const max = Math.max(TARGET * 1.5, ...Object.values(data.perMuscle));
  return (
    <>
      <section className="card">
        <h2>Sets per muscle this week</h2>
        <p className="muted small">1 per working set for the main muscle, ½ for muscles it also works. Aim for {TARGET}+.</p>
        <div className="bars">
          {MUSCLES.map((m) => {
            const n = data.perMuscle[m] ?? 0;
            return (
              <div key={m} className="bar-row">
                <span className="bar-label">{m}</span>
                <div className="bar-track" aria-label={`${m}: ${n} sets`}>
                  <div className={`bar-fill${n >= TARGET ? ' met' : ''}`} style={{ width: `${(n / max) * 100}%` }} />
                  <div className="bar-line" style={{ left: `${(TARGET / max) * 100}%` }} />
                </div>
                <span className="bar-value">{n}</span>
              </div>
            );
          })}
        </div>
      </section>

      <section className="card">
        <h2>Monthly check: best sets</h2>
        <p className="muted small">Main lifts, picked in Settings. Best set by estimated 1-rep max.</p>
        <table className="bests">
          <thead><tr><th /><th>{monthFmt.format(data.lastMonth)}</th><th>{monthFmt.format(data.thisMonth)}</th></tr></thead>
          <tbody>
            {data.lifts.map((l) => (
              <tr key={l.movement}>
                <th>{l.movement}</th>
                <td>{l.before ? `${l.before.weight} × ${l.before.reps}` : '–'}</td>
                <td>
                  {l.now ? `${l.now.weight} × ${l.now.reps}` : '–'}
                  {l.now && l.before && e1rm(l.now) > e1rm(l.before) && <span className="up"> ▲</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <p className="muted small">Charts per exercise arrive in Milestone 7.</p>
    </>
  );
}
