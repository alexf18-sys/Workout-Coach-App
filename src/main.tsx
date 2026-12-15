import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { db } from './db/db';
import { ensureProgramRevision, ensureSeeded } from './db/seed';
import App from './App';
import { getSettings } from './db/queries';
import { applyTheme } from './theme';
import '@fontsource/barlow/latin-400.css';
import '@fontsource/barlow/latin-500.css';
import '@fontsource/barlow/latin-600.css';
import '@fontsource/barlow/latin-700.css';
import '@fontsource/barlow-condensed/latin-700.css';
import './styles.css';
import { registerSW } from 'virtual:pwa-register';
import { activeProfile } from './profiles';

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
  applyTheme((await getSettings(db)).theme);
  createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
});
