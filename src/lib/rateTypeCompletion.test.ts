import { describe, expect, it } from 'vitest';
import { completeRateType } from './rateTypeCompletion';

describe('rate type completion', () => {
  it('completes FR to FRN while retaining FLOATING type semantics', () => {
    expect(completeRateType('FR')).toEqual({ type: 'floating', label: 'FRN' });
  });
  it('completes FX to FXD while retaining FIXED type semantics', () => {
    expect(completeRateType('FX')).toEqual({ type: 'fixed', label: 'FXD' });
    expect(completeRateType('FXD')).toEqual({ type: 'fixed', label: 'FXD' });
  });
  it('supports lower case and zero coupon without accepting ambiguous or invalid types', () => {
    expect(completeRateType('fr')).toEqual({ type: 'floating', label: 'FRN' });
    expect(completeRateType('ze')).toEqual({ type: 'zero', label: 'Zero coupon' });
    expect(completeRateType('F')).toBeUndefined();
    expect(completeRateType('')).toBeUndefined();
    expect(completeRateType('ABC')).toBeUndefined();
  });
});