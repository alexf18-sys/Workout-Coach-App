import { useCallback, useState } from 'react';
import { idle, type TimerState } from './timer';

/** Timer state saved per session, so it survives the app being closed in the background. */
export function useTimer(sessionId: string) {
  const key = `timer:${sessionId}`;
  const [timer, setTimerState] = useState<TimerState>(() => {
    try { return JSON.parse(localStorage.getItem(key) ?? '') as TimerState; } catch { return idle; }
  });
  const setTimer = useCallback((t: TimerState) => {
    localStorage.setItem(key, JSON.stringify(t));
    setTimerState(t);
  }, [key]);
  return [timer, setTimer] as const;
}
