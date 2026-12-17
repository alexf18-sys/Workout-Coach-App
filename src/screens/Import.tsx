import { useState } from 'react';
import { db } from '../db/db';
import type { Unit } from '../db/types';
import { importFile, type ImportResult } from '../data/imports';
import { importClaudeApp, parseClaudeText } from '../data/claudeApp';

/** Brings in Apple Health exports and CSV files from other apps. Files are read on the phone. */
export default function Import({ unit }: { unit: Unit }) {
  const [busy, setBusy] = useState<number>();
  const [msg, setMsg] = useState('');

  const run = async (read: () => Promise<ImportResult>) => {
    setMsg('');
    setBusy(0);
    try {
      const r = await read();
      const parts = [
        r.days && `${r.days} day${r.days === 1 ? '' : 's'} of body data`,
        r.workouts && `${r.workouts} workout${r.workouts === 1 ? '' : 's'} (${r.sets} sets)`,
      ].filter(Boolean);
      setMsg(parts.length ? `Imported ${parts.join(' and ')}.${r.skipped ? ` Skipped ${r.skipped} rows that were already here or had no date.` : ''}`
        : 'Nothing new to import in that file.');
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'That file could not be read.');
    } finally {
      setBusy(undefined);
    }
  };
  const pick = (file?: File) => file && run(() => importFile(db, file, unit, setBusy));
  const paste = () => run(async () => {
    let text: string;
    try { text = await navigator.clipboard.readText(); } catch { throw new Error('The clipboard could not be read. Tap Paste when your iPhone asks.'); }
    return importClaudeApp(db, parseClaudeText(text));
  });

  const picker = (label: string, accept: string) => (
    <label className={`file-pick${busy !== undefined ? ' disabled' : ''}`}>
      <input type="file" accept={accept} disabled={busy !== undefined}
        onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} />
      {label}
    </label>
  );

  return (
    <section className="card">
      <h2>Import</h2>
      <p className="muted small">Files are read on this phone and never uploaded. Only daily totals are kept, and values you typed in yourself are never replaced.</p>

      <h3 className="sub-head">Claude app</h3>
      <p className="muted small">Moves workouts and body log entries from the Workout coach in the Claude app into the person picked at the top. Days already logged here are skipped, so it's safe to do again.</p>
      <ol className="steps small">
        <li>In the Claude app, open Workout coach, go to <b>Profile</b> and tap <b>Send to web app</b>.</li>
        <li>Come back here and tap <b>Paste from Claude app</b>.</li>
      </ol>
      <button type="button" className="secondary wide" disabled={busy !== undefined}
        onClick={() => void paste()}>Paste from Claude app</button>
      <p className="muted small">If the Claude app saved a file instead, pick it here.</p>
      {picker('Choose the saved file', '.json,application/json')}

      <h3 className="sub-head">Apple Health</h3>
      <p className="muted small">Weight, body fat, waist, steps, sleep, resting heart rate, active calories and protein from the last 12 months.</p>
      <ol className="steps small">
        <li>Open <b>Health</b> and tap your picture at the top right.</li>
        <li>Tap <b>Export All Health Data</b>, then <b>Export</b>.</li>
        <li>Save <b>export.zip</b> to Files, then pick it here.</li>
      </ol>
      {picker('Choose export.zip', '.zip,.xml,application/zip,text/xml')}
      {busy !== undefined && <progress className="import-progress" value={busy} max={1} aria-label="Reading the file" />}

      <h3 className="sub-head">Other apps</h3>
      <ul className="steps small">
        <li><b>Strong, Hevy or Fitbod</b>: export your workouts as CSV. Each workout goes into History with its sets. Days you already logged here are skipped.</li>
        <li><b>MyFitnessPal</b>: request a data export in its settings and pick the zip it emails you, for calories, protein and weight.</li>
        <li><b>Cronometer, Lose It!, scales and watches</b> (Renpho, Withings, Fitbit, Garmin): export a CSV.</li>
        <li><b>A spreadsheet</b>: one row per day, a Date column, then any of weight, waist, body fat, steps, sleep, resting heart rate, active calories, calories or protein. A column named "Weight (kg)" or "Sleep (min)" is converted.</li>
      </ul>
      <pre className="csv-example">Date,Weight,Steps,Sleep{'\n'}2026-12-01,180.4,9120,7.5</pre>
      {picker('Choose a CSV or zip file', '.csv,.txt,.zip,text/csv,text/plain,application/zip')}
      <p className="muted small" role="status" aria-live="polite">{msg}</p>
    </section>
  );
}
