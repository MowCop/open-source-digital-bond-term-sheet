import { describe, expect, it } from 'vitest';
import { P, type BdtState } from '@/lib/bdt-bridge';
import type { DealWorkspace } from '@/lib/dealWorkspace';
import { metadataKey } from '@/lib/fieldStatus';
import { buildMsgText } from '@/lib/msgFormat';
import { syncTrancheDetails, updateTranche } from '@/lib/trancheRows';

const state = (): BdtState => ({
  stage: 5, deal: 'Acme', ver: '1', seq: 1, contacts: [],
  parties: [{ PartyName: 'Acme SA', Roles: ['ISSUER'], LEIIdentifier: '', Ratings: [] } as never],
  f: {
    [P.currency]: 'USD', [P.nominalCurrency]: 'USD',
    [P.totalAmount]: '500000000', [P.nominalAmount]: '500000000',
    [P.interestType]: 'FIXED', [P.coupon]: '4.25',
    [P.maturityDate]: '2031-06-15', [P.settlementDate]: '2026-06-15',
  },
  ratings: [], ids: [], docs: [], releases: [], suggestions: [], files: [],
});

const ws = (): DealWorkspace => ({
  version: 1, shared: {}, plannedTotals: {}, fx: {}, tranches: [
    { id: 'a', label: 'A', rateType: 'fixed', currency: 'USD', amount: 500e6, tenor: '5Y', values: {} },
    { id: 'b', label: 'B', rateType: 'floating', currency: 'EUR', amount: 350e6, tenor: '7Y', values: { [P.nominalAmount]: '350000000' } },
    { id: 'c', label: 'C', rateType: 'fixed', currency: 'USD', amount: 300e6, tenor: '10Y', values: { [P.nominalAmount]: '300000000', [P.totalAmount]: '300000000' } },
  ],
});

const message = (s: BdtState, w: DealWorkspace) => buildMsgText({ state: s, ws: w, borrower: 'Acme SA', event: 'pricing' });

describe('shared tranche detail synchronisation', () => {
  it('applies a table-saved Tranche A amount and rate type to Standard Text', () => {
    const originalState = state();
    const originalWs = ws();
    const edited = updateTranche(originalWs, 0, { amount: 650e6, rateType: 'floating' });
    const synced = syncTrancheDetails(originalState, edited, 'a', edited.tranches[0]);

    expect(synced.ws.tranches[0]).toMatchObject({ amount: 650e6, rateType: 'floating' });
    expect(synced.state.f[P.nominalAmount]).toBe('650000000');
    expect(synced.state.f[P.totalAmount]).toBe('650000000');
    expect(synced.state.f[P.interestType]).toBe('FLOATING');
    expect(synced.state.template).toBe('floating');
    expect(message(synced.state, synced.ws)).toContain('TRANCHE A USD 650m 5Y FLOATING');
    expect(message(synced.state, synced.ws)).toContain('SIZE            : USD 650m');
    expect(originalState.f[P.nominalAmount]).toBe('500000000');
    expect(originalWs.tranches[0].amount).toBe(500e6);
  });

  it('applies a table-saved Tranche C amount after fieldMeta exists, never BENCHMARK', () => {
    const s = state();
    s.fieldMeta = {
      [metadataKey(P.ipt, 'c')]: { status: 'expected', source: 'test', by: '', at: '' },
    };
    const edited = updateTranche(ws(), 2, { amount: 350e6 });
    const synced = syncTrancheDetails(s, edited, 'c', edited.tranches[2]);

    expect(synced.ws.tranches[2].values[P.nominalAmount]).toBe('350000000');
    expect(synced.ws.tranches[2].values[P.totalAmount]).toBe('350000000');
    const trancheC = message(synced.state, synced.ws).split('TRANCHE C')[1];
    expect(trancheC).toContain('SIZE            : USD 350m');
    expect(trancheC).not.toContain('USD 300m');
    expect(trancheC).not.toContain('BENCHMARK');
    expect(synced.state.fieldMeta).toEqual(s.fieldMeta);
  });

  it('synchronises currency aliases without changing another tranche', () => {
    const edited = updateTranche(ws(), 2, { currency: 'EUR', rateType: 'floating' });
    const synced = syncTrancheDetails(state(), edited, 'c', edited.tranches[2]);
    expect(synced.ws.tranches[2].values).toMatchObject({
      [P.currency]: 'EUR', [P.nominalCurrency]: 'EUR', [P.interestType]: 'FLOATING',
    });
    expect(synced.ws.tranches[1]).toBe(edited.tranches[1]);
    expect(synced.state.f[P.nominalAmount]).toBe('500000000');
  });
});
