import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { db } from './db/db';
import { ensureSeeded } from './db/seed';
import App from './App';
import './styles.css';

// Ask the browser not to evict the workout data when storage runs low.
navigator.storage?.persist?.();

ensureSeeded(db).then(() => {
  createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
});
