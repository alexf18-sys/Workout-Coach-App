import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { getSettings, updateSettings } from '../db/queries';
import { easyWeekActive } from '../coach/queries';
import type { Settings } from '../db/types';
import { checkKey } from '../coach/claude';
import { setsCsv } from '../data/csv';
import { makeBackup, restoreBackup } from '../data/backup';
import { saveFile, today } from '../data/download';
import { PeopleCard } from './People';

const REST_FIELDS: { key: keyof Settings; label: string }[] = [
  { key: 'transitionRestSec', label: 'Between paired exercises' },
  { key: 'isolationRestSec', label: 'After a round of small isolation work' },
  { key: 'compoundRestSec', label: 'After a compound round' },
  { key: 'heavyRestSec', label: 'After heavy sets' },
];

export default function SettingsScreen({ onEditGoals }: { onEditGoals: () => void }) {
  const s = useLiveQuery(() => getSettings(db));
  const movements = useLiveQuery(async () => [...new Set((await db.exercises.toArray()).map((e) => e.movement))].sort());
  if (!s || !movements) return null;
  const save = (patch: Partial<Settings>) => updateSettings(db, patch);

  return (
    <>
      <section className="card">
        <h2>Goals</h2>
        <p className="muted small">Change your goals, days or equipment and see a new plan next to your current one.</p>
        <button className="secondary wide" onClick={onEditGoals}>Edit goals</button>
      </section>

      <PeopleCard />

      <ClaudeKey value={s.anthropicApiKey} onSave={(k) => save({ anthropicApiKey: k || undefined })} />

      <section className="card">
        <h2>Units</h2>
        <div className="segmented" role="radiogroup" aria-label="Units">
          {(['lb', 'kg'] as const).map((u) => (
            <button key={u} role="radio" aria-checked={s.unit === u} className={s.unit === u ? 'active' : ''}
              onClick={() => save({ unit: u })}>{u}</button>
          ))}
        </div>
        <p className="muted small">Past sets keep the unit they were logged in. Targets and charts convert.</p>
      </section>

      <section className="card">
        <h2>Appearance</h2>
        <div className="segmented three" role="radiogroup" aria-label="Appearance">
          {([['system', 'Match phone'], ['dark', 'Dark'], ['light', 'Light']] as const).map(([t, label]) => {
            const on = (s.theme ?? 'system') === t;
            return <button key={t} role="radio" aria-checked={on} className={on ? 'active' : ''} onClick={() => save({ theme: t })}>{label}</button>;
          })}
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

      <section className="card">
        <h2>Main lifts</h2>
        <p className="muted small">Pick 5–6. They get a monthly best-set check, and 2 stalling suggests an easy week.</p>
        <div className="muscle-chips">
          {movements.map((m) => {
            const on = s.mainLifts.includes(m);
            return (
              <button key={m} aria-pressed={on} className={on ? 'active' : ''}
                onClick={() => save({ mainLifts: on ? s.mainLifts.filter((x) => x !== m) : [...s.mainLifts, m] })}>{m}</button>
            );
          })}
        </div>
      </section>

      {easyWeekActive(s.easyWeekUntil, new Date()) && (
        <section className="card">
          <h2>Easy week</h2>
          <p className="muted small">On until {new Date(s.easyWeekUntil!).toLocaleDateString()}.</p>
          <button className="secondary wide" onClick={() => save({ easyWeekUntil: undefined })}>End easy week now</button>
        </section>
      )}

      <DataSection />

      <p className="muted small version">Version {__APP_VERSION__}</p>
    </>
  );
}

function ClaudeKey({ value, onSave }: { value?: string; onSave: (key: string) => void }) {
  const [draft, setDraft] = useState(value ?? '');
  const [status, setStatus] = useState<string>();
  async function check() {
    setStatus('Checking…');
    try { await checkKey(draft.trim()); setStatus('Key works.'); }
    catch (e) { setStatus(`That didn't work: ${e instanceof Error ? e.message : String(e)}`); }
  }
  return (
    <section className="card">
      <h2>Claude coach</h2>
      <p className="muted small">
        With an Anthropic API key, Claude writes the weekly check and answers you in the Coach tab. The key stays on this phone and is sent only to Anthropic.
        Without one, the built-in rules do the check and the chat is off.
      </p>
      <label className="field">
        <span>Anthropic API key</span>
        <input type="password" autoComplete="off" spellCheck={false} value={draft} placeholder="sk-ant-…"
          onChange={(e) => { setDraft(e.target.value); setStatus(undefined); }}
          onBlur={() => onSave(draft.trim())} />
      </label>
      <div className="log-row">
        <button className="secondary" disabled={!draft.trim()} onClick={check}>Check key</button>
        {value && <button className="secondary" onClick={() => { setDraft(''); onSave(''); }}>Remove key</button>}
      </div>
      {status && <p className="small" role="status">{status}</p>}
    </section>
  );
}

function DataSection() {
  const [file, setFile] = useState<File>();
  const [status, setStatus] = useState<string>();
  async function restore() {
    try {
      const { sessions, sets } = await restoreBackup(db, JSON.parse(await file!.text()));
      setStatus(`Restored ${sessions} workouts and ${sets} sets.`);
    } catch (e) {
      setStatus(e instanceof SyntaxError ? 'This file is not a Workout Coach backup.' : (e as Error).message);
    }
    setFile(undefined);
  }
  return (
    <section className="card">
      <h2>Your data</h2>
      <p className="muted small">The spreadsheet has one row per set. The backup holds everything except your API key, for moving to a new phone.</p>
      <button className="secondary wide" onClick={async () => saveFile(`workout-sets-${today()}.csv`, 'text/csv', await setsCsv(db))}>
        Export sets (CSV)
      </button>
      <button className="secondary wide" onClick={async () => saveFile(`workout-backup-${today()}.json`, 'application/json',
        JSON.stringify(await makeBackup(db)))}>Back up everything (JSON)</button>
      <label className="secondary wide file-btn">
        Restore from backup…
        <input type="file" accept="application/json,.json" aria-label="Backup file"
          onChange={(e) => { setFile(e.target.files?.[0]); setStatus(undefined); e.target.value = ''; }} />
      </label>
      {file && (
        <div className="confirm" role="alertdialog" aria-label="Confirm restore">
          <p className="small">Replace everything on this phone with {file.name}? This can't be undone.</p>
          <div className="log-row">
            <button className="primary compact" onClick={restore}>Replace</button>
            <button className="secondary" onClick={() => setFile(undefined)}>Cancel</button>
          </div>
        </div>
      )}
      {status && <p className="small" role="status">{status}</p>}
    </section>
  );
}
