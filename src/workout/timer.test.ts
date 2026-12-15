import { describe, expect, it } from 'vitest';
import { addSeconds, format, isDone, pause, remainingMs, resume, start } from './timer';

describe('timer', () => {
  it('counts from the end time, so a locked phone does not slow it down', () => {
    const t = start(90, 0);
    expect(remainingMs(t, 30_000)).toBe(60_000);
    // Two minutes locked: the timer is simply done when the app comes back.
    expect(remainingMs(t, 120_000)).toBe(0);
    expect(isDone(t, 120_000)).toBe(true);
  });

  it('pauses and resumes without losing time', () => {
    const paused = pause(start(60, 0), 10_000);
    expect(remainingMs(paused, 500_000)).toBe(50_000);
    const resumed = resume(paused, 500_000);
    expect(remainingMs(resumed, 520_000)).toBe(30_000);
  });

  it('adds 15 seconds, also after the timer ran out', () => {
    expect(remainingMs(addSeconds(start(60, 0), 15, 10_000), 10_000)).toBe(65_000);
    expect(remainingMs(addSeconds(start(60, 0), 15, 70_000), 70_000)).toBe(15_000);
  });

  it('formats as m:ss, rounding up', () => {
    expect(format(90_000)).toBe('1:30');
    expect(format(4_001)).toBe('0:05');
    expect(format(0)).toBe('0:00');
  });
});
