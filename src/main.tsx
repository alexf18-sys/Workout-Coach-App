import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { db } from './db/db';
import { ensureSeeded } from './db/seed';
import App from './App';
import { getSettings } from './db/queries';
import { applyTheme } from './theme';
import './styles.css';

// Ask the browser not to evict the workout data when storage runs low.
navigator.storage?.persist?.();

ensureSeeded(db).then(async () => {
  applyTheme((await getSettings(db)).theme);
  createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
});
