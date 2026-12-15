import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { getSettings } from '../db/queries';
import type { Muscle, SetLog } from '../db/types';
import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { bestSet, e1rm, weekStart, weeklySetsPerMuscle } from '../coach/progression';
import { exerciseSeries, type Point } from '../coach/series';
import { Leaderboard } from './People';
import { consistency, personalRecords } from '../coach/week';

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
      <Leaderboard />
      <Consistency />
      <section className="card">
        <h2>Sets per muscle this week</h2>
        <p className="muted small">1 per working set for the main muscle, ½ for muscles it also works. Aim for {TARGET}+.</p>
        <div className="bars">
          {MUSCLES.map((m) => {
            const n = data.perMuscle[m] ?? 0;
            return (
              <div key={m} className="bar-row">
                <span className="bar-label">{m}</span>
                <div className="bar-track" role="img" aria-label={`${m}: ${n} sets`}>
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
      <ExerciseChart />
    </>
  );
}

const dayFmt = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });

/** Per exercise: top working weight and estimated 1-rep max per session, across all gym versions. */
function ExerciseChart() {
  const [picked, setPicked] = useState<string>();
  const data = useLiveQuery(async () => {
    const [exercises, sets, settings] = await Promise.all([db.exercises.toArray(), db.setLogs.toArray(), getSettings(db)]);
    const movementOf = new Map(exercises.map((e) => [e.id, e.movement]));
    const logged = [...new Set(sets.filter((s) => !s.isWarmup).map((s) => movementOf.get(s.exerciseId)).filter((m): m is string => !!m))].sort();
    const movement = picked && logged.includes(picked) ? picked : logged.find((m) => settings.mainLifts.includes(m)) ?? logged[0];
    const series = movement ? exerciseSeries(sets.filter((s) => movementOf.get(s.exerciseId) === movement), settings.unit) : undefined;
    return { logged, movement, series, unit: settings.unit };
  }, [picked]);
  if (!data) return null;
  if (!data.series) return <section className="card"><h2>Progress per exercise</h2><p className="muted small">Log a workout to see charts here.</p></section>;
  const { series, unit } = data;
  const fmt = (p: Point) => `${p.top} ${unit} · ${dayFmt.format(new Date(p.date))}`;

  return (
    <section className="card">
      <h2>Progress per exercise</h2>
      <select aria-label="Exercise" value={data.movement} onChange={(e) => setPicked(e.target.value)}>
        {data.logged.map((m) => <option key={m} value={m}>{m}</option>)}
      </select>
      <dl className="stats">
        <div><dt>Latest</dt><dd>{fmt(series.latest)}</dd></div>
        <div><dt>Best (est. 1-rep max)</dt><dd>{series.best.e1rm} {unit}</dd></div>
        <div><dt>Change since first</dt><dd>{series.change > 0 ? '+' : ''}{series.change} {unit}</dd></div>
      </dl>
      <div className="chart" role="img" aria-label={`${data.movement}: ${series.points.length} sessions, latest ${fmt(series.latest)}`}>
        <ResponsiveContainer width="100%" height={220}>
          <LineChart data={series.points} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
            <CartesianGrid stroke="var(--line)" vertical={false} />
            <XAxis dataKey="date" tickFormatter={(d: string) => dayFmt.format(new Date(d))} stroke="var(--muted)" fontSize={12} minTickGap={24} />
            <YAxis stroke="var(--muted)" fontSize={12} domain={['auto', 'auto']} />
            <Tooltip labelFormatter={(d) => dayFmt.format(new Date(String(d)))}
              contentStyle={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 8 }} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Line type="monotone" dataKey="top" name="Top weight" stroke="var(--accent-ink)" strokeWidth={2} dot={{ r: 3 }} isAnimationActive={false} />
            <Line type="monotone" dataKey="e1rm" name="Est. 1-rep max" stroke="var(--chart-2)" strokeWidth={2} dot={{ r: 3 }} strokeDasharray="4 3" isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}

const weekFmt = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });

/** Workouts per week for 12 weeks, and best sets with new records marked. */
function Consistency() {
  const data = useLiveQuery(async () => {
    const now = new Date();
    const [sessions, sets, exercises] = await Promise.all([db.sessions.toArray(), db.setLogs.toArray(), db.exercises.toArray()]);
    return { weeks: consistency(sessions, now), prs: personalRecords(sets, exercises, now) };
  });
  if (!data) return null;
  const total = data.weeks.reduce((a, w) => a + w.count, 0);
  return (
    <>
      <section className="card">
        <h2>Consistency</h2>
        <p className="muted small">Workouts per week, last 12 weeks: {total} in all, {(total / 12).toFixed(1)} a week on average.</p>
        <div className="chart" role="img" aria-label={`Workouts per week: ${data.weeks.map((w) => w.count).join(', ')}`}>
          <ResponsiveContainer width="100%" height={160}>
            <BarChart data={data.weeks} margin={{ top: 8, right: 8, bottom: 0, left: -24 }}>
              <CartesianGrid stroke="var(--line)" vertical={false} />
              <XAxis dataKey="week" tickFormatter={(d: string) => weekFmt.format(new Date(d + 'T12:00:00'))} stroke="var(--muted)" fontSize={12} minTickGap={16} />
              <YAxis stroke="var(--muted)" fontSize={12} allowDecimals={false} />
              <Bar dataKey="count" name="Workouts" fill="var(--accent)" radius={[4, 4, 0, 0]} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>
      {data.prs.length > 0 && (
        <section className="card">
          <h2>Personal records</h2>
          <p className="muted small">Best set per exercise by estimated 1-rep max. New means set in the last 2 weeks.</p>
          <ul className="prs">
            {data.prs.slice(0, 12).map((p) => (
              <li key={p.movement}>
                <span>{p.movement}{p.isNew && <span className="tag">New</span>}</span>
                <span>{p.weight} {p.unit} × {p.reps}</span>
                <small className="muted">{weekFmt.format(new Date(p.date + 'T12:00:00'))} · est. 1RM {p.e1rm}</small>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
