import { useState } from 'react';
import { MOBILITY, REGIONS, STYLES, type MobilityEntry, type Region, type Style } from '../coach/mobility';

const STYLE_WORD: Record<Style, string> = {
  Stretch: 'stretch', Yoga: 'yoga pose', 'Mat Pilates': 'mat pilates', 'Reformer Pilates': 'reformer pilates', Yogalates: 'yogalates',
  PiYo: 'piyo', Barre: 'barre', 'Stretch & sound healing': 'restorative', 'Strength class': 'exercise', TRX: 'TRX', Bounce: 'rebounder',
  'Bounce Strong': 'rebounder strength', 'Dance cardio': 'dance cardio', 'Twerk & tone': 'twerk tutorial', Step: 'step aerobics',
  'Hip hop dance': 'hip hop dance tutorial', Mobility: 'mobility drill', 'Foam rolling': '', Breathing: 'breathing technique',
};

export const howToVideos = (m: MobilityEntry) =>
  `https://www.youtube.com/results?search_query=${encodeURIComponent(`${m.name} ${STYLE_WORD[m.style]} how to`.replace(/\s+/g, ' '))}`;

const dose = (m: MobilityEntry) => m.sides ? `${m.dose}, each side` : m.dose;

export default function MobilityView() {
  const [q, setQ] = useState('');
  const [style, setStyle] = useState<Style | ''>('');
  const [region, setRegion] = useState<Region | ''>('');
  const [open, setOpen] = useState<MobilityEntry>();
  if (open) return <MobilityDetail m={open} onClose={() => setOpen(undefined)} />;

  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const list = MOBILITY.filter((m) => (!style || m.style === style) && (!region || m.targets.includes(region))
    && words.every((w) => [m.name, m.aka ?? '', m.style, m.kind, m.level, ...m.targets, ...m.props].join(' ').toLowerCase().includes(w)))
    .sort((a, b) => STYLES.indexOf(a.style) - STYLES.indexOf(b.style) || a.name.localeCompare(b.name));

  return (
    <>
      <input type="search" className="search" aria-label="Search moves, classes or body areas" placeholder="Search moves, classes or body areas"
        value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="filters">
        <select aria-label="Style" value={style} onChange={(e) => setStyle(e.target.value as Style | '')}>
          <option value="">Any style</option>
          {STYLES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <select aria-label="Body area" value={region} onChange={(e) => setRegion(e.target.value as Region | '')}>
          <option value="">Any body area</option>
          {REGIONS.map((r) => <option key={r} value={r}>{r}</option>)}
        </select>
      </div>
      <p className="muted small">{list.length} of {MOBILITY.length} moves from stretching, yoga, Pilates and classes. Tap one for how to do it.</p>
      <ul className="history">
        {list.map((m) => (
          <li key={m.name} className="ex-row">
            <button onClick={() => setOpen(m)} aria-label={`Open ${m.name}`}>
              <span className="history-day">{m.name}</span>
              <span className="muted small">{[m.aka, m.style, m.targets.join(', '), dose(m)].filter(Boolean).join(' · ')}</span>
            </button>
            <a className="link video" href={howToVideos(m)} target="_blank" rel="noreferrer" aria-label={`How-to videos for ${m.name}`}>▶ How to</a>
          </li>
        ))}
      </ul>
      {!list.length && <p className="muted">Nothing matches.</p>}
    </>
  );
}

function MobilityDetail({ m, onClose }: { m: MobilityEntry; onClose: () => void }) {
  const rows: [string, string][] = [
    ['Style', `${m.style} · ${m.kind}`],
    ['Level', m.level],
    ['Dose', dose(m)],
    ['Works', m.targets.join(', ')],
    ['Props', m.props.length ? m.props.join(', ') : 'none'],
  ];
  if (m.stresses.length) rows.push(['Take care with', `${m.stresses.join(', ')}: ease off or skip if sore`]);
  return (
    <>
      <button className="link back" onClick={onClose}>‹ Classes & stretch</button>
      <section className="card">
        <h2>{m.name}</h2>
        {m.aka && <p className="muted">{m.aka}</p>}
        <p>{m.how}</p>
        <dl className="facts">
          {rows.map(([k, v]) => <div key={k}><dt className="muted small">{k}</dt><dd>{v}</dd></div>)}
        </dl>
      </section>
      <a className="link" href={howToVideos(m)} target="_blank" rel="noreferrer">▶ Watch how-to videos for {m.name}</a>
    </>
  );
}
