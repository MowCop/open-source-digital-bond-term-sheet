import { describe, it, expect } from 'vitest';
import { updateTranche, addTranche, removeTranche, liveCurrencyTotals, allocatedUsd } from '@/lib/trancheRows';
import type { DealWorkspace } from '@/lib/dealWorkspace';

const ws = (): DealWorkspace => ({
  version: 1, plannedTotals: {}, fx: { EUR: { usdPerUnit: 1.2 } }, aggregateUsd: null,
  tranches: [
    { id: 'a', label: 'A', rateType: 'floating', currency: 'EUR', amount: 600e6, values: {} },
    { id: 'b', label: 'B', rateType: 'fixed', currency: 'USD', amount: 500e6, values: {} },
  ],
} as unknown as DealWorkspace);

describe('tranche rows', () => {
  it('editing one tranche amount leaves the others unchanged and totals follow', () => {
    const d = updateTranche(ws(), 1, { amount: 350e6 });
    expect(d.tranches[0].amount).toBe(600e6);
    expect(liveCurrencyTotals(d)).toEqual({ EUR: 600e6, USD: 350e6 });
    expect(allocatedUsd(d)).toBeCloseTo(720e6 + 350e6);
  });
  it('add and delete relabel tranches', () => {
    const d = addTranche(ws());
    expect(d.tranches.map(t => t.label)).toEqual(['A', 'B', 'C']);
    const r = removeTranche(d, 0);
    expect(r.tranches.map(t => [t.id, t.label])).toEqual([['b', 'A'], [d.tranches[2].id, 'B']]);
  });
  it('a tranche without an amount does not block the aggregate', () => {
    const d = addTranche(ws());
    expect(allocatedUsd(d)).toBeCloseTo(1220e6);
  });
});
