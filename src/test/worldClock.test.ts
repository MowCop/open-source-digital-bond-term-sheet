import { describe, expect, it } from 'vitest';
import { sunAt } from '@/lib/worldClock';

describe('sunAt', () => {
  it('is within 0.6 degrees of the equator at the March 2026 equinox', () => {
    expect(Math.abs(sunAt(Date.UTC(2026, 2, 20, 14, 46)).lat)).toBeLessThan(0.6);
  });

  it('is about 23.4 degrees north at the June 2026 solstice', () => {
    expect(sunAt(Date.UTC(2026, 5, 21, 12, 0)).lat).toBeCloseTo(23.4, 0);
  });

  it('is about 23.4 degrees south at the December 2026 solstice', () => {
    expect(sunAt(Date.UTC(2026, 11, 21, 12, 0)).lat).toBeCloseTo(-23.4, 0);
  });
});
