import { useState } from 'react';
import { db } from '../db/db';
import type { Unit } from '../db/types';
import { HEALTH_SHORTCUT, importHealthText, lastSync, shortcutUrl } from '../data/healthSync';

/** Brings today's Apple Health numbers in through the Health shortcut and the clipboard. */
export default function HealthSync({ unit }: { unit: Unit }) {
  const [msg, setMsg] = useState(lastSync.message);

  const paste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      const m = await importHealthText(db, text, unit);
      lastSync.message = m;
      setMsg(m);
    } catch {
      setMsg('The clipboard could not be read. Tap Paste when your iPhone asks.');
    }
  };

  return (
    <section className="card">
      <h2>Apple Health</h2>
      <p className="muted small">
        Runs the “{HEALTH_SHORTCUT}” shortcut, which copies today’s weight, steps, sleep and heart rate. Come back
        here and tap Paste. Values you typed yourself are never replaced.
      </p>
      <button className="secondary wide" onClick={() => { location.href = shortcutUrl(HEALTH_SHORTCUT); }}>1. Get Health data</button>
      <button className="secondary wide" onClick={() => void paste()}>2. Paste Health data</button>
      <button className="link" onClick={() => window.open('https://github.com/alexf18-sys/Workout-Coach-App#apple-health', '_blank')}>
        How to set up the shortcut
      </button>
      <p className="muted small" role="status" aria-live="polite">{msg}</p>
    </section>
  );
}
