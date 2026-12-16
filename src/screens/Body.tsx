import { useState, type FormEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { db } from '../db/db';
import { getSettings, updateSettings } from '../db/queries';
import type { BodyLog, BodyTargets, Unit } from '../db/types';
import Import from './Import';
import HealthSync from './HealthSync';
import {
  bodyFatFor, cmFrom, cmTo, dayKey, kgFrom, kgTo, lengthUnit, saveBodyDay, sevenDayAverage, type BodyField,
} from '../body/body';

type Kind = 'weight' | 'length' | 'plain';
const FIELDS: { key: BodyField; label: (u: Unit) => string; kind: Kind; whole?: boolean }[] = [
  { key: 'weightKg', label: (u) => `Weight (${u})`, kind: 'weight' },
  { key: 'waistCm', label: (u) => `Waist (${lengthUnit(u)})`, kind: 'length' },
  { key: 'neckCm', label: (u) => `Neck (${lengthUnit(u)})`, kind: 'length' },
  { key: 'hipsCm', label: (u) => `Hips (${lengthUnit(u)})`, kind: 'length' },
  { key: 'bodyFatPct', label: () => 'Body fat (%)', kind: 'plain' },
  { key: 'sleepH', label: () => 'Sleep (h)', kind: 'plain' },
  { key: 'steps', label: () => 'Steps', kind: 'plain', whole: true },
  { key: 'restingHr', label: () => 'Resting HR (bpm)', kind: 'plain', whole: true },
  { key: 'proteinG', label: () => 'Protein (g)', kind: 'plain', whole: true },
];

const show = (kind: Kind, v: number | undefined, u: Unit) =>
  v === undefined ? undefined : kind === 'weight' ? kgTo(v, u) : kind === 'length' ? cmTo(v, u) : v;
const store = (kind: Kind, v: number, u: Unit) => (kind === 'weight' ? kgFrom(v, u) : kind === 'length' ? cmFrom(v, u) : v);

const RANGES = [['1M', 1], ['3M', 3], ['6M', 6], ['1Y', 12]] as const;
const dayFmt = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const fmtDay = (d: string) => dayFmt.format(new Date(d + 'T12:00:00'));

export default function Body() {
  const [range, setRange] = useState<number>(3);
  const data = useLiveQuery(async () => {
    const [logs, settings] = await Promise.all([db.bodyLogs.toArray(), getSettings(db)]);
    return { logs: logs.sort((a, b) => b.date.localeCompare(a.date)), settings };
  });
  if (!data) return null;
  const { logs, settings } = data;
  const u = settings.unit;
  const t = settings.body ?? {};
  const from = new Date();
  from.setMonth(from.getMonth() - range);
  const inRange = logs.filter((l) => l.date >= dayKey(from)).reverse();

  return (
    <>
      <CheckIn logs={logs} unit={u} targets={t} />
      <HealthSync unit={u} />
      <Week logs={logs} targets={t} />
      <section className="card">
        <div className="card-head"><h2>Trends</h2></div>
        <div className="segmented four" role="radiogroup" aria-label="Time range">
          {RANGES.map(([label, m]) => (
            <button key={label} role="radio" aria-checked={range === m} className={range === m ? 'active' : ''}
              onClick={() => setRange(m)}>{label}</button>
          ))}
        </div>
        <WeightChart logs={inRange} unit={u} goal={t.goalWeightKg === undefined ? undefined : kgTo(t.goalWeightKg, u)} />
        <SimpleChart title={`Waist (${lengthUnit(u)})`} note="The best sign of fat loss during a recomp."
          points={inRange.filter((l) => l.waistCm !== undefined).map((l) => ({ date: l.date, value: cmTo(l.waistCm!, u) }))}
          goal={t.goalWaistCm === undefined ? undefined : cmTo(t.goalWaistCm, u)} />
        <SimpleChart title="Body fat (%)"
          note={t.sex && t.heightCm ? 'Logged, or estimated from waist and neck (plus hips for women) with the US Navy formula.'
            : 'Logged values. Add your sex and height under Targets to estimate it from tape measurements.'}
          points={inRange.flatMap((l) => {
            const bf = bodyFatFor(l, t.sex, t.heightCm);
            return bf ? [{ date: l.date, value: bf.pct }] : [];
          })} />
      </section>
      <Recent logs={logs} unit={u} />
      <Targets targets={t} unit={u} />
      <Import unit={u} />
    </>
  );
}

function CheckIn({ logs, unit, targets }: { logs: BodyLog[]; unit: Unit; targets: BodyTargets }) {
  const [date, setDate] = useState(dayKey());
  const [vals, setVals] = useState<Partial<Record<BodyField, string>>>({});
  const [msg, setMsg] = useState('');
  const existing = logs.find((l) => l.date === date);
  const fields = FIELDS.filter((f) => f.key !== 'hipsCm' || targets.sex !== 'm');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const out: Partial<Record<BodyField, number>> = {};
    for (const f of fields) {
      const raw = vals[f.key]?.trim();
      if (!raw) continue;
      const n = Number(raw.replace(',', '.'));
      if (!Number.isFinite(n) || n < 0) { setMsg(`Check ${f.label(unit).toLowerCase()}.`); return; }
      out[f.key] = store(f.kind, f.whole ? Math.round(n) : n, unit);
    }
    if (!Object.keys(out).length) { setMsg('Fill in at least one field.'); return; }
    await saveBodyDay(db, date, out, 'typed');
    setVals({});
    setMsg(`Saved ${date === dayKey() ? 'today' : fmtDay(date)}.`);
  };

  return (
    <form className="card" onSubmit={submit}>
      <h2>Daily check-in</h2>
      <p className="muted small">Weigh in at the same time each morning, before eating. Fill in what you have; blank fields stay as they were.</p>
      <div className="body-form">
        <label className="num-field"><span className="small muted">Date</span>
          <input type="date" value={date} max={dayKey()} onChange={(e) => { setDate(e.target.value || dayKey()); setMsg(''); }} /></label>
        {fields.map((f) => {
          const saved = show(f.kind, existing?.[f.key], unit);
          return (
            <label key={f.key} className="num-field"><span className="small muted">{f.label(unit)}</span>
              <input inputMode="decimal" value={vals[f.key] ?? ''} placeholder={saved === undefined ? '' : String(saved)}
                onChange={(e) => { setVals({ ...vals, [f.key]: e.target.value }); setMsg(''); }} /></label>
          );
        })}
      </div>
      <button className="primary" type="submit">Save check-in</button>
      <p className="muted small" role="status">{msg}</p>
    </form>
  );
}

/** Last 7 days against the daily targets. */
function Week({ logs, targets }: { logs: BodyLog[]; targets: BodyTargets }) {
  const start = new Date();
  start.setDate(start.getDate() - 6);
  const week = logs.filter((l) => l.date >= dayKey(start));
  const avg = (k: 'sleepH' | 'steps' | 'proteinG') => {
    const v = week.map((l) => l[k]).filter((x): x is number => x !== undefined);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : undefined;
  };
  const rows = [
    { label: 'Sleep', v: avg('sleepH'), goal: targets.sleepH, fmt: (n: number) => `${n.toFixed(1)} h` },
    { label: 'Steps', v: avg('steps'), goal: targets.steps, fmt: (n: number) => Math.round(n).toLocaleString() },
    { label: 'Protein', v: avg('proteinG'), goal: targets.proteinG, fmt: (n: number) => `${Math.round(n)} g` },
  ];
  if (rows.every((r) => r.v === undefined)) return null;
  return (
    <section className="card">
      <h2>Last 7 days</h2>
      <p className="muted small">Daily averages{rows.some((r) => r.goal) ? ' against your targets' : ''}.</p>
      <dl className="stats">
        {rows.map((r) => (
          <div key={r.label}><dt>{r.label}</dt>
            <dd>{r.v === undefined ? '–' : r.fmt(r.v)}
              {r.v !== undefined && r.goal ? <span className={r.v >= r.goal ? 'up' : 'muted'}> / {r.fmt(r.goal)}</span> : null}</dd></div>
        ))}
      </dl>
    </section>
  );
}

const tipStyle = { background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 8 };

function WeightChart({ logs, unit, goal }: { logs: BodyLog[]; unit: Unit; goal?: number }) {
  const pts = sevenDayAverage(logs.filter((l) => l.weightKg !== undefined).map((l) => ({ date: l.date, value: kgTo(l.weightKg!, unit) })));
  const last = pts.at(-1);
  return (
    <div className="body-chart">
      <h3>Body weight ({unit})</h3>
      {!last ? <p className="muted small">Log your weight to see it here.</p> : (
        <>
          <p className="muted small">Daily weigh-ins (dots) and the 7-day average (line). Latest average: {last.avg} {unit}
            {goal !== undefined ? `, goal ${goal} ${unit}` : ''}.</p>
          <div className="chart" role="img" aria-label={`Body weight: ${pts.length} weigh-ins, 7-day average ${last.avg} ${unit}`}>
            <ResponsiveContainer width="100%" height={200}>
              <LineChart data={pts} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
                <CartesianGrid stroke="var(--line)" vertical={false} />
                <XAxis dataKey="date" tickFormatter={fmtDay} stroke="var(--muted)" fontSize={12} minTickGap={24} />
                <YAxis stroke="var(--muted)" fontSize={12} domain={['auto', 'auto']} />
                <Tooltip labelFormatter={(d) => fmtDay(String(d))} contentStyle={tipStyle} />
                {goal !== undefined && <ReferenceLine y={goal} stroke="var(--muted)" strokeDasharray="4 3" />}
                <Line dataKey="value" name="Weigh-in" stroke="none" dot={{ r: 2.5, fill: 'var(--chart-2)', fillOpacity: 0.5 }} isAnimationActive={false} />
                <Line type="monotone" dataKey="avg" name="7-day average" stroke="var(--accent-ink)" strokeWidth={2} dot={false} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </>
      )}
    </div>
  );
}

function SimpleChart({ title, note, points, goal }: { title: string; note: string; points: { date: string; value: number }[]; goal?: number }) {
  const last = points.at(-1);
  return (
    <div className="body-chart">
      <h3>{title}</h3>
      <p className="muted small">{note}</p>
      {!last ? <p className="muted small">No entries in this range yet.</p> : (
        <div className="chart" role="img" aria-label={`${title}: ${points.length} entries, latest ${last.value}`}>
          <ResponsiveContainer width="100%" height={160}>
            <LineChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
              <CartesianGrid stroke="var(--line)" vertical={false} />
              <XAxis dataKey="date" tickFormatter={fmtDay} stroke="var(--muted)" fontSize={12} minTickGap={24} />
              <YAxis stroke="var(--muted)" fontSize={12} domain={['auto', 'auto']} />
              <Tooltip labelFormatter={(d) => fmtDay(String(d))} contentStyle={tipStyle} />
              {goal !== undefined && <ReferenceLine y={goal} stroke="var(--muted)" strokeDasharray="4 3" />}
              <Line type="monotone" dataKey="value" name={title} stroke="var(--accent-ink)" strokeWidth={2} dot={{ r: 2.5 }} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}

function Recent({ logs, unit }: { logs: BodyLog[]; unit: Unit }) {
  const [all, setAll] = useState(false);
  if (!logs.length) return null;
  const rows = all ? logs : logs.slice(0, 14);
  return (
    <section className="card">
      <h2>Recent entries</h2>
      <ul className="body-list">
        {rows.map((l) => (
          <li key={l.date} className="body-row">
            <div>
              <div className="history-day">{fmtDay(l.date)}</div>
              <div className="muted small">
                {[
                  l.weightKg !== undefined && `${kgTo(l.weightKg, unit)} ${unit}`,
                  l.waistCm !== undefined && `waist ${cmTo(l.waistCm, unit)} ${lengthUnit(unit)}`,
                  l.bodyFatPct !== undefined && `${l.bodyFatPct}% fat`,
                  l.sleepH !== undefined && `sleep ${l.sleepH} h`,
                  l.steps !== undefined && `${l.steps.toLocaleString()} steps`,
                  l.restingHr !== undefined && `RHR ${l.restingHr}`,
                  l.proteinG !== undefined && `protein ${l.proteinG} g`,
                ].filter(Boolean).join(' · ') || 'No values'}
              </div>
            </div>
            <button className="link" aria-label={`Delete ${fmtDay(l.date)}`} onClick={() => db.bodyLogs.delete(l.date)}>Delete</button>
          </li>
        ))}
      </ul>
      {logs.length > 14 && <button className="secondary wide" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${logs.length}`}</button>}
    </section>
  );
}

function Targets({ targets, unit }: { targets: BodyTargets; unit: Unit }) {
  const save = (patch: Partial<BodyTargets>) => updateSettings(db, { body: { ...targets, ...patch } });
  const num = (v: string) => (v.trim() === '' ? undefined : Number(v) || undefined);
  const L = lengthUnit(unit);
  const items: { label: string; value?: number; set: (n?: number) => void }[] = [
    { label: `Height (${L})`, value: targets.heightCm === undefined ? undefined : cmTo(targets.heightCm, unit), set: (n) => save({ heightCm: n === undefined ? undefined : cmFrom(n, unit) }) },
    { label: `Goal weight (${unit})`, value: targets.goalWeightKg === undefined ? undefined : kgTo(targets.goalWeightKg, unit), set: (n) => save({ goalWeightKg: n === undefined ? undefined : kgFrom(n, unit) }) },
    { label: `Goal waist (${L})`, value: targets.goalWaistCm === undefined ? undefined : cmTo(targets.goalWaistCm, unit), set: (n) => save({ goalWaistCm: n === undefined ? undefined : cmFrom(n, unit) }) },
    { label: 'Protein (g a day)', value: targets.proteinG, set: (n) => save({ proteinG: n }) },
    { label: 'Steps a day', value: targets.steps, set: (n) => save({ steps: n }) },
    { label: 'Sleep (h a night)', value: targets.sleepH, set: (n) => save({ sleepH: n }) },
  ];
  return (
    <section className="card">
      <h2>Targets</h2>
      <p className="muted small">Used for the goal lines and the body fat estimate. {unit === 'lb' ? '5′10″ is 70 in.' : ''}</p>
      <div className="segmented" role="radiogroup" aria-label="Sex, for the body fat formula">
        {([['m', 'Male'], ['f', 'Female']] as const).map(([v, label]) => (
          <button key={v} type="button" role="radio" aria-checked={targets.sex === v} className={targets.sex === v ? 'active' : ''}
            onClick={() => save({ sex: v })}>{label}</button>
        ))}
      </div>
      {items.map((it) => (
        <label key={it.label} className="field">
          <span>{it.label}</span>
          <input inputMode="decimal" defaultValue={it.value ?? ''} key={`${it.label}-${it.value}`}
            onBlur={(e) => { const n = num(e.target.value); if (n !== it.value) it.set(n); }} />
        </label>
      ))}
    </section>
  );
}
