import { describe, expect, it } from 'vitest';
import { emptyState } from '@/lib/termsheet/index.js';
import { P, type BdtState } from '@/lib/bdt-bridge';
import { termSheetView } from '@/lib/termSheetView';
import { trancheBdtState } from '@/lib/trancheState';
import type { DealWorkspace } from '@/lib/dealWorkspace';

describe('View follows the authoritative working term sheet', () => {
  const workspace = (): DealWorkspace => ({
    version: 1, shared: {}, plannedTotals: {}, fx: {},
    tranches: [
      { id: 'a', label: 'A', currency: 'EUR', amount: 600000000, tenor: '5yr', rateType: 'floating', values: {} },
      { id: 'b', label: 'B', currency: 'USD', amount: 500000000, tenor: '10yr', rateType: 'floating', values: {} },
      { id: 'c', label: 'C', currency: 'USD', amount: 350000000, tenor: '25yr', rateType: 'floating', values: { [P.nominalAmount]: '350000000' } },
    ],
  });

  it('shows Tranche C size as USD 350m, not the USD 600m issuance cache', () => {
    const state = emptyState() as BdtState;
    state.f = { [P.currency]: 'USD', [P.totalAmount]: '600000000' };
    const ws = workspace();
    const projected = trancheBdtState(state, ws, 2);
    expect(termSheetView(projected, ws.tranches[2]).size).toBe('USD 350m');
    expect(state.f[P.totalAmount]).toBe('600000000');
  });

  it('switches currency, size and tenor together for every selected tranche', () => {
    const state = emptyState() as BdtState;
    state.f = { [P.currency]: 'USD', [P.totalAmount]: '600000000' };
    const ws = workspace();
    expect(ws.tranches.map((t, i) => {
      const { currency, size, tenor } = termSheetView(trancheBdtState(state, ws, i), t);
      return { currency, size, tenor };
    })).toEqual([
      { currency: 'EUR', size: 'EUR 600m', tenor: '5yr' },
      { currency: 'USD', size: 'USD 500m', tenor: '10yr' },
      { currency: 'USD', size: 'USD 350m', tenor: '25yr' },
    ]);
  });

  it('reflects tranche changes and clears without falling back to another tranche', () => {
    const state = emptyState() as BdtState;
    state.f = { [P.currency]: 'USD', [P.totalAmount]: '600000000' };
    const ws = workspace();
    const t = ws.tranches[2];
    t.amount = 375000000;
    expect(termSheetView(trancheBdtState(state, ws, 2), t).size).toBe('USD 375m');
    t.amount = null; t.currency = ''; t.tenor = '';
    expect(termSheetView(trancheBdtState(state, ws, 2), t)).toMatchObject({ size: '', currency: '', tenor: '' });
  });

  it('reflects accepted document fields and subsequent edits without saving', () => {
    const state = emptyState() as BdtState;
    state.f = { [P.currency]: 'USD', [P.totalAmount]: '500000000', [P.coupon]: '4.5', [P.issueDate]: '2026-10-10', [P.maturityDate]: '2031-10-10', [P.benchmarkTicker]: 'UST 5Y' };
    state.parties = [{ PartyName: 'Meridian Gulf Sukuk Limited', LEIIdentifier: '', Roles: ['ISSUER'], Ratings: [] }, { PartyName: 'JPMorgan', LEIIdentifier: '', Roles: ['JOINT_BOOKRUNNER'], Ratings: [] }];
    expect(termSheetView(state)).toMatchObject({ issuerName: 'Meridian Gulf Sukuk Limited', currency: 'USD', size: 'USD 500m', coupon: '4.5%', tenor: '5Y', benchmark: 'UST 5Y', bookrunners: [{ name: 'JPMorgan', role: 'active', isGlobalCoordinator: false }] });
    state.f[P.coupon] = '5';
    expect(termSheetView(state).coupon).toBe('5%');
  });

  it('cleared values stay empty rather than retaining saved cache values', () => {
    const state = emptyState() as BdtState;
    state.f[P.coupon] = '4.5';
    expect(termSheetView(state).coupon).toBe('4.5%');
    state.f[P.coupon] = '';
    expect(termSheetView(state).coupon).toBe('');
    expect(termSheetView(state).issuerName).toBe('');
    expect(termSheetView(state).bookrunners).toEqual([]);
  });

  it('reads shared fields missing from the legacy deal cache', () => {
    const state = emptyState() as BdtState;
    state.f = { [P.issuanceType]: 'PROGRAMME_NOTE', [P.legalTitleForm]: 'REGISTERED', [P.seniority]: 'SENIOR', [P.secured]: 'UNSECURED', [P.subordinated]: 'UNSUBORDINATED', [P.bizDay]: 'FOLLOWING', [P.optionality]: 'CALLABLE', 'IssuanceDataGroup/Product/ESGLabel': 'GREEN' };
    expect(termSheetView(state)).toMatchObject({ issuanceType: 'PROGRAMME_NOTE', formOfNote: 'REGISTERED', statusOfNote: 'SENIOR / UNSUBORDINATED / UNSECURED', businessDayConvention: 'FOLLOWING', optionality: 'CALLABLE', taxonomy: 'GREEN' });
  });
});