import { describe, it, expect } from 'vitest';
import { trancheBdtState } from './trancheState';
import { ROWS_FOR_TEST } from './trancheState.fixture';
import { P } from './bdt-bridge';
import { externalState, metadataKey } from './fieldStatus';
describe('trancheBdtState', () => {
  const { main, ws, own, copied, deal } = ROWS_FOR_TEST;
  it('Tranche A returns the main state', () => { expect(trancheBdtState(main, ws, 0)).toBe(main); });
  it('Tranche B uses its own values, inherits copied, keeps deal-wide', () => {
    const s = trancheBdtState(main, ws, 1);
    expect(s.f[own]).toBe('B-own');
    expect(s.f[copied]).toBe(copied === P.currency ? ws.tranches[1].currency : 'A-copied');
    expect(s.f[deal]).toBe('A-deal');
  });
  it('Tranche B does not inherit Tranche A own-only values', () => {
    const s = trancheBdtState(main, { ...ws, tranches: [ws.tranches[0], { ...ws.tranches[1], values: {} }] }, 1);
    expect(s.f[own]).toBeUndefined();
  });
  it('projects USD 350m for C into exports without changing the saved USD 600m total', () => {
    const state = { ...main, f: { [P.currency]: 'USD', [P.totalAmount]: '600000000' } };
    const workspace = { ...ws, tranches: [ws.tranches[0], ws.tranches[1], { ...ws.tranches[1], id: 'c', label: 'C', amount: 350000000, values: { [P.nominalAmount]: '350000000' } }] };
    expect(trancheBdtState(state, workspace, 2).f[P.totalAmount]).toBe('350000000');
    expect(state.f[P.totalAmount]).toBe('600000000');
    workspace.tranches[2].amount = null;
    workspace.tranches[2].values[P.nominalAmount] = '';
    expect(trancheBdtState(state, workspace, 2).f[P.totalAmount]).toBeUndefined();
  });
  it('keeps unpublished C amounts out of both nominal and total export fields', () => {
    const state = { ...main, f: { [P.totalAmount]: '600000000' }, fieldMeta: { [metadataKey(P.nominalAmount, 'c')]: { status: 'expected' as const, source: 'test', by: '', at: '' } } };
    const workspace = { ...ws, tranches: [ws.tranches[0], { ...ws.tranches[1], id: 'c', amount: 350000000, values: { [P.nominalAmount]: '350000000' } }] };
    const exported = externalState(trancheBdtState(state, workspace, 1));
    expect(exported.f[P.totalAmount]).toBeUndefined();
    expect(exported.f[P.nominalAmount]).toBeUndefined();
  });
});
