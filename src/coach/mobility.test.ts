import { describe, expect, it } from 'vitest';
import { MOBILITY, REGIONS, STYLES } from './mobility';

describe('classes and stretch library', () => {
  it('is large, with every style covered and unique names', () => {
    expect(MOBILITY.length).toBeGreaterThanOrEqual(300);
    for (const s of STYLES) expect(MOBILITY.some((m) => m.style === s)).toBe(true);
    expect(new Set(MOBILITY.map((m) => m.name)).size).toBe(MOBILITY.length);
  });

  it('gives every entry a how-to, a dose and known body areas', () => {
    for (const m of MOBILITY) {
      expect(m.how.length, m.name).toBeGreaterThan(30);
      expect(m.dose, m.name).toBeTruthy();
      expect(m.targets.length, m.name).toBeGreaterThan(0);
      for (const t of m.targets) expect(REGIONS, m.name).toContain(t);
    }
  });
});
