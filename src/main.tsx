import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { db } from './db/db';
import { ensureProgramRevision, ensureSeeded } from './db/seed';
import App from './App';
import { getSettings } from './db/queries';
import { applyTheme } from './theme';
import '@fontsource/instrument-sans/latin-400';
import '@fontsource/instrument-sans/latin-500';
import '@fontsource/instrument-sans/latin-600';
import '@fontsource/instrument-sans/latin-700';
import '@fontsource/big-shoulders-display/latin-700';
import '@fontsource/big-shoulders-display/latin-800';
import './styles.css';
import { registerSW } from 'virtual:pwa-register';
import { activeProfile } from './profiles';
import { importHealthText, lastSync } from './data/healthSync';

// Load a new version as soon as it is deployed. A home-screen app on iPhone often resumes
// without reloading, so also check for an update each time the app comes back to the front.
registerSW({
  immediate: true,
  onRegisteredSW(_url, registration) {
    if (!registration) return;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && navigator.onLine) registration.update();
    });
  },
});

// Ask the browser not to evict the workout data when storage runs low.
navigator.storage?.persist?.();

// People added later start the program without the first person's working weights.
ensureSeeded(db, activeProfile().id === 'main').then(() => ensureProgramRevision(db)).then(async () => {
  const settings = await getSettings(db);
  applyTheme(settings.theme);
  // Opened by the Apple Health shortcut: save its values, then drop them from the address.
  if (location.hash.startsWith('#health')) {
    lastSync.message = await importHealthText(db, decodeURIComponent(location.hash), settings.unit);
    history.replaceState(null, '', location.pathname + location.search);
  }
  createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
});
