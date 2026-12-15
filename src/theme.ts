import { useEffect } from 'react';
import type { Settings } from './db/types';

const light = window.matchMedia?.('(prefers-color-scheme: light)');

/** Sets light or dark colors; "system" follows the phone and updates when it changes. */
export function applyTheme(theme: Settings['theme'] = 'system') {
  const resolved = theme === 'system' ? (light?.matches ? 'light' : 'dark') : theme;
  document.documentElement.dataset.theme = resolved;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', resolved === 'light' ? '#f4f5f7' : '#111315');
}

export function useTheme(theme: Settings['theme']) {
  useEffect(() => {
    applyTheme(theme);
    if (theme !== 'system' && theme !== undefined) return;
    const onChange = () => applyTheme(theme);
    light?.addEventListener('change', onChange);
    return () => light?.removeEventListener('change', onChange);
  }, [theme]);
}
