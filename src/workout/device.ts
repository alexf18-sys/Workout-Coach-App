import { useEffect } from 'react';

/** Keeps the screen on while `enabled`; re-acquired when the app returns to the foreground. */
export function useWakeLock(enabled: boolean): void {
  useEffect(() => {
    if (!enabled || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | undefined;
    let cancelled = false;
    const acquire = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        lock = await navigator.wakeLock.request('screen');
        if (cancelled) lock.release();
      } catch { /* denied, e.g. low battery mode */ }
    };
    acquire();
    document.addEventListener('visibilitychange', acquire);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', acquire);
      lock?.release();
    };
  }, [enabled]);
}

export function vibrate(): void {
  navigator.vibrate?.([200, 100, 200]);
}

let audio: AudioContext | undefined;

/**
 * Prepares sound during a tap (iOS only allows audio to start from a user gesture).
 * The audio session is set to "ambient" so the beep mixes with music instead of pausing it.
 */
export function primeSound(): void {
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
  if (session) session.type = 'ambient';
  audio ??= new AudioContext();
  if (audio.state === 'suspended') audio.resume();
}

export function beep(): void {
  if (!audio) return;
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.frequency.value = 880;
  gain.gain.setValueAtTime(0.2, audio.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.4);
  osc.connect(gain).connect(audio.destination);
  osc.start();
  osc.stop(audio.currentTime + 0.4);
}
