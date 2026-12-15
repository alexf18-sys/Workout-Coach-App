import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { getSettings, updateSettings } from '../db/queries';
import type { Settings } from '../db/types';

const REST_FIELDS: { key: keyof Settings; label: string }[] = [
  { key: 'transitionRestSec', label: 'Between paired exercises' },
  { key: 'isolationRestSec', label: 'After a round of small isolation work' },
  { key: 'compoundRestSec', label: 'After a compound round' },
  { key: 'heavyRestSec', label: 'After heavy sets' },
];

export default function SettingsScreen() {
  const s = useLiveQuery(() => getSettings(db));
  if (!s) return null;
  const save = (patch: Partial<Settings>) => updateSettings(db, patch);

  return (
    <>
      <section className="card">
        <h2>Units</h2>
        <div className="segmented" role="radiogroup" aria-label="Units">
          {(['lb', 'kg'] as const).map((u) => (
            <button key={u} role="radio" aria-checked={s.unit === u} className={s.unit === u ? 'active' : ''}
              onClick={() => save({ unit: u })}>{u}</button>
          ))}
        </div>
      </section>

      <section className="card">
        <h2>Rest times (seconds)</h2>
        {REST_FIELDS.map(({ key, label }) => (
          <label key={key} className="field">
            <span>{label}</span>
            <input type="number" inputMode="numeric" min={0} step={15} value={s[key] as number}
              onChange={(e) => save({ [key]: Math.max(0, Number(e.target.value) || 0) })} />
          </label>
        ))}
      </section>

      <section className="card">
        <h2>End-of-rest alert</h2>
        <select aria-label="End-of-rest alert" value={s.alert}
          onChange={(e) => save({ alert: e.target.value as Settings['alert'] })}>
          <option value="flash">Screen flash</option>
          <option value="flash+vibrate">Screen flash and vibration (Android only)</option>
          <option value="sound">Screen flash and sound</option>
        </select>
        <p className="muted small">The alert never pauses or lowers your music.</p>
      </section>

      <section className="card">
        <label className="toggle">
          <span>Keep screen awake during a workout</span>
          <input type="checkbox" checked={s.keepAwake} onChange={(e) => save({ keepAwake: e.target.checked })} />
        </label>
      </section>

      <p className="muted small">Export and import arrive in Milestone 7.</p>
    </>
  );
}
