import { describe, it, expect } from 'vitest';
import { trancheBdtState, guidanceText, editStructureGuidance } from './trancheState';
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

describe('guidanceText', () => {
  const { main, ws } = ROWS_FOR_TEST;
  it('shows the most advanced recorded spread indication', () => {
    expect(guidanceText({ [P.ipt]: 'MS + 110 area' })).toBe('MS + 110 area');
    expect(guidanceText({ [P.ipt]: 'MS + 110 area', [P.guidance]: 'MS + 85 area (+/- 3)' })).toBe('MS + 85 area (+/- 3)');
    expect(guidanceText({ [P.ipt]: 'MS + 110 area', [P.guidance]: 'MS + 85 area (+/- 3)', [P.spreadSet]: 'MS + 82' })).toBe('MS + 82');
  });
  it('is blank when nothing is recorded', () => {
    expect(guidanceText({})).toBe('');
    expect(guidanceText({ [P.guidance]: '   ' })).toBe('');
  });
  it('a tranche with no own guidance stays blank instead of inheriting A', () => {
    const state = { ...main, f: { ...main.f, [P.ipt]: 'MS + 110 area' } };
    expect(guidanceText(trancheBdtState(state, ws, 1).f)).toBe('');
    const withOwn = { ...ws, tranches: [ws.tranches[0], { ...ws.tranches[1], values: { ...ws.tranches[1].values, [P.guidance]: 'MS + 65 (±2) WPIR' } }] };
    expect(guidanceText(trancheBdtState(state, withOwn, 1).f)).toBe('MS + 65 (±2) WPIR');
    expect(state.f[P.guidance]).toBeUndefined();
  });
});

describe('editable structure guidance', () => {
  const { main, ws } = ROWS_FOR_TEST;
  it.each(['50bp area', '50bp a'])('preserves spaces while typing %s in an individual tranche', text => {
    let edited = { state: main, ws };
    let typed = '';
    for (const character of text) {
      typed += character;
      edited = editStructureGuidance(edited.state, edited.ws, 1, typed);
      expect(guidanceText(trancheBdtState(edited.state, edited.ws, 1).f)).toBe(typed);
    }
    expect(edited.ws.tranches[1].values[P.ipt]).toBe(text);
    expect(guidanceText(trancheBdtState(edited.state, edited.ws, 0).f)).toBe('');
  });
  it('writes A IPTs to the main record and leaves the original unchanged', () => {
    const edited = editStructureGuidance(main, ws, 0, 'MS + 75bp');
    expect(edited.state.f[P.ipt]).toBe('MS + 75bp');
    expect(main.f[P.ipt]).toBeUndefined();
    expect(externalState(edited.state).f[P.ipt]).toBeUndefined();
  });
  it('writes a separate B indication, keeping A unchanged and unpublished', () => {
    const state = { ...main, f: { ...main.f, [P.guidance]: 'MS + 85bp' } };
    const edited = editStructureGuidance(state, ws, 1, 'MS + 65bp');
    expect(edited.ws.tranches[1].values[P.ipt]).toBe('MS + 65bp');
    expect(edited.state.f[P.guidance]).toBe('MS + 85bp');
    expect(guidanceText(trancheBdtState(edited.state, edited.ws, 1).f)).toBe('MS + 65bp');
    expect(externalState(trancheBdtState(edited.state, edited.ws, 1)).f[P.ipt]).toBeUndefined();
  });
  it('allows a tranche indication to be cleared without restoring an inherited value', () => {
    const state = { ...main, f: { ...main.f, [P.ipt]: 'MS + 75bp' } };
    const edited = editStructureGuidance(state, ws, 1, '');
    expect(guidanceText(trancheBdtState(edited.state, edited.ws, 1).f)).toBe('');
  });
  it('typing 50bp into A leaves B through E blank and each subsequent edit independent', () => {
    const workspace = { ...ws, tranches: ['A', 'B', 'C', 'D', 'E'].map((label, i) => ({ ...ws.tranches[0], id: `t${i}`, label, values: {} })) };
    let edited = editStructureGuidance(main, workspace, 0, '50bp');
    expect(workspace.tranches.map((_, i) => guidanceText(trancheBdtState(edited.state, edited.ws, i).f))).toEqual(['50bp', '', '', '', '']);
    edited = editStructureGuidance(edited.state, edited.ws, 2, '75bp');
    expect(workspace.tranches.map((_, i) => guidanceText(trancheBdtState(edited.state, edited.ws, i).f))).toEqual(['50bp', '', '75bp', '', '']);
  });
  it.each([P.ipt, P.guidance, P.spreadSet])('does not inherit %s or its confirmation metadata into B', path => {
    const state = { ...main, f: { ...main.f, [path]: '50bp' }, fieldMeta: { [path]: { status: 'set' as const, source: 'test', by: '', at: '' } } };
    const projected = trancheBdtState(state, ws, 1);
    expect(projected.f[path]).toBeUndefined();
    expect(projected.fieldMeta?.[path]).toBeUndefined();
    expect(guidanceText(projected.f)).toBe('');
  });
});
