/**
 * Rest timer kept as timestamps, never as a running counter, so it stays correct
 * while the phone is locked or the app is in the background.
 */
export type TimerState =
  | { status: 'idle' }
  | { status: 'running'; endAt: number; totalMs: number }
  | { status: 'paused'; remainingMs: number; totalMs: number };

export const idle: TimerState = { status: 'idle' };

export function start(sec: number, now: number): TimerState {
  return { status: 'running', endAt: now + sec * 1000, totalMs: sec * 1000 };
}

export function remainingMs(t: TimerState, now: number): number {
  if (t.status === 'running') return Math.max(0, t.endAt - now);
  if (t.status === 'paused') return t.remainingMs;
  return 0;
}

export function pause(t: TimerState, now: number): TimerState {
  return t.status === 'running' ? { status: 'paused', remainingMs: remainingMs(t, now), totalMs: t.totalMs } : t;
}

export function resume(t: TimerState, now: number): TimerState {
  return t.status === 'paused' ? { status: 'running', endAt: now + t.remainingMs, totalMs: t.totalMs } : t;
}

export function addSeconds(t: TimerState, sec: number, now: number): TimerState {
  const ms = sec * 1000;
  if (t.status === 'running') return { ...t, endAt: Math.max(t.endAt, now) + ms, totalMs: t.totalMs + ms };
  if (t.status === 'paused') return { ...t, remainingMs: t.remainingMs + ms, totalMs: t.totalMs + ms };
  return t;
}

export function isDone(t: TimerState, now: number): boolean {
  return t.status === 'running' && now >= t.endAt;
}

export function format(ms: number): string {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
