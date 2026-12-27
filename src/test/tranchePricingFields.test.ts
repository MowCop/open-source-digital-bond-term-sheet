import { describe, expect, it } from 'vitest';
import { P, tranchePricingChecks, unifiedChecks, type BdtState } from '@/lib/bdt-bridge';
import type { DealWorkspace } from '@/lib/dealWorkspace';
import { FIELDS, buildXML, emptyState } from '@/lib/termsheet/index.js';
import { buildDLTXML, buildToken, dltDefault } from '@/lib/termsheet/dlt.js';
import { scopeOf, trancheFields, trancheValue } from '@/lib/trancheFields';
import { trancheBdtState } from '@/lib/trancheState';
import { addColumn, columnApplies, editCell, eligibleColumns, readCell } from '@/lib/trancheColumns';
import { termSheetView } from '@/lib/termSheetView';
import { templatePaths, pricingCompleteness } from '@/lib/fieldStatus';

const I = 'IssuanceDataGroup/Issuance/';
/** The five named fields and their ten companions, each with a Tranche A value and a different Tranche B value. */
const FIFTEEN: [path: string, a: string, b: string][] = [
  [I + 'ReofferPrice/Value', '99.612', '98.875'],
  [I + 'ReofferSpreadToBenchmark/Value', '112', '145'],
  [I + 'ReofferSpreadtoMidSwapRate/Value', '82', '110'],
  [I + 'Benchmark/Ticker/Ticker', 'UST 4.25 11/34', 'UST 4.625 11/54'],
  [I + 'Benchmark/Price/Yield/Value', '4.10', '4.55'],
  [I + 'MidSwapRate/Rate/Value', '2.64', '2.91'],
  [I + 'MidSwapRate/Term/TermUnit', '10', '30'],
  [I + 'MidSwapRate/Term/TermPeriod', 'YEAR', 'MONTH'],
  [I + 'MidSwapRate/SwapDescription', '10 year USD mid-swaps', '30 year USD mid-swaps'],
  [I + 'Benchmark/Ticker/Source', 'BLOOMBERG', 'TRADEWEB'],
  [I + 'Benchmark/Maturity/MaturityDate', '2034-11-15', '2054-11-15'],
  [I + 'Benchmark/InterestRate', '4.25', '4.625'],
  [I + 'Benchmark/Price/Price/Value', '101.20', '100.40'],
  [I + 'ReofferSpreadToBenchmark/PriceType', 'BASIS_POINT', 'PERCENT'],
  [I + 'ReofferSpreadtoMidSwapRate/PriceType', 'BASIS_POINT', 'PERCENT'],
];
const PATHS = FIFTEEN.map(x => x[0]);
const A = Object.fromEntries(FIFTEEN.map(([p, a]) => [p, a]));
const B = Object.fromEntries(FIFTEEN.map(([p, , b]) => [p, b]));

const ws = (bValues: Record<string, unknown> = {}): DealWorkspace => ({
  version: 1, shared: {}, plannedTotals: {}, fx: {},
  tranches: [
    { id: 'a', label: 'A', rateType: 'fixed', currency: 'USD', amount: 500e6, values: {} },
    { id: 'b', label: 'B', rateType: 'fixed', currency: 'USD', amount: 300e6, values: bValues },
    { id: 'c', label: 'C', rateType: 'floating', currency: 'USD', amount: 200e6, values: {} },
  ],
});
const state = (f: Record<string, string> = {}): BdtState => ({
  ...(emptyState() as object), stage: 5,
  f: { ...(emptyState() as { f: Record<string, string> }).f, [P.currency]: 'USD', [P.nominalAmount]: '500000000', [P.totalAmount]: '500000000', ...f },
} as unknown as BdtState);

describe('pricing and benchmark fields are held per tranche', () => {
  it('all fifteen are dictionary fields with their own value per tranche, for every rate type', () => {
    const dictionary = new Set((FIELDS as { p: string }[]).map(f => f.p));
    expect(PATHS).toHaveLength(15);
    for (const p of PATHS) {
      expect(dictionary.has(p)).toBe(true);
      expect(scopeOf(p)).toBe('own');
      for (const rate of ['fixed', 'floating', 'zero'] as const) expect(trancheFields(rate).map(r => r.p)).toContain(p);
    }
  });

  it('storage: Tranche A writes the main term sheet, a later tranche its own values, and no other tranche is filled', () => {
    for (const [p, a, b] of FIFTEEN) {
      const first = editCell(state(), ws(), 0, p, a);
      expect(first.state.f[p]).toBe(a);
      expect(first.ws.tranches.every(t => !(p in t.values))).toBe(true);
      const second = editCell(first.state, first.ws, 1, p, b);
      expect(second.state.f[p]).toBe(a);                       // Tranche A untouched
      expect(second.ws.tranches[1].values[p]).toBe(b);
      expect(second.ws.tranches[2].values[p]).toBeUndefined();
      expect([0, 1, 2].map(i => readCell(second.state, second.ws, i, p))).toEqual([a, b, '']);
    }
  });

  it('existing deals: the single value stays on Tranche A only, later tranches are empty, and nothing stored is rewritten', () => {
    const saved = state(A); const workspace = ws();
    const before = JSON.stringify({ saved, workspace });
    expect(trancheBdtState(saved, workspace, 0)).toBe(saved);
    for (const i of [1, 2]) {
      const projected = trancheBdtState(saved, workspace, i);
      for (const [p, a] of FIFTEEN) {
        expect(saved.f[p]).toBe(a);
        expect(projected.f[p]).toBeUndefined();
        expect(trancheValue(p, false, saved.f, workspace.tranches[i].values)).toBe('');
        expect(trancheValue(p, true, saved.f, {})).toBe(a);
      }
    }
    expect(JSON.stringify({ saved, workspace })).toBe(before);
  });

  it('a later tranche never inherits Tranche A status or history for these fields', () => {
    const meta = Object.fromEntries(PATHS.map(p => [p, { status: 'set', source: 'Manual', by: 'u', at: 't' }]));
    const projected = trancheBdtState({ ...state(A), fieldMeta: meta } as BdtState, ws(), 1);
    for (const p of PATHS) expect(projected.fieldMeta?.[p]).toBeUndefined();
  });

  it('Standard text shows each tranche its own reoffer price, spread, mid-swap and benchmark', () => {
    const saved = state(A); const workspace = ws(B);
    const view = (i: number) => termSheetView(trancheBdtState(saved, workspace, i), workspace.tranches[i]);
    expect([view(0).reofferPrice, view(0).reofferSpread, view(0).midSwapRate, view(0).benchmark]).toEqual(['99.612', '82', '2.64', 'UST 4.25 11/34']);
    expect([view(1).reofferPrice, view(1).reofferSpread, view(1).midSwapRate, view(1).benchmark]).toEqual(['98.875', '110', '2.91', 'UST 4.625 11/54']);
    expect([view(2).reofferPrice, view(2).reofferSpread, view(2).midSwapRate, view(2).benchmark]).toEqual(['', '', '', '']);
  });

  it('XML carries each tranche its own values and never Tranche A values on a later tranche', () => {
    const saved = state(A); const workspace = ws(B);
    const xml = (i: number) => buildXML(trancheBdtState(saved, workspace, i)) as string;
    const numbers = FIFTEEN.filter(([p]) => !/PriceType|TermPeriod/.test(p));
    for (const [, a, b] of numbers) {
      expect(xml(0)).toContain(`>${a}<`); expect(xml(0)).not.toContain(`>${b}<`);
      expect(xml(1)).toContain(`>${b}<`); expect(xml(1)).not.toContain(`>${a}<`);
      expect(xml(2)).not.toContain(`>${a}<`); expect(xml(2)).not.toContain(`>${b}<`);
    }
    for (const tag of ['ReofferPrice', 'ReofferSpreadToBenchmark', 'ReofferSpreadtoMidSwapRate', 'MidSwapRate', 'Benchmark>']) expect(xml(2)).not.toContain(`<${tag}`);
  });

  it('DLT output carries each tranche its own values', () => {
    const saved = state(A); const workspace = ws(B);
    const dlt = (i: number) => { const s = JSON.parse(JSON.stringify({ ...trancheBdtState(saved, workspace, i), dlt: dltDefault() })); return `${buildDLTXML(s)}\n${JSON.stringify(buildToken(s))}`; };
    expect(dlt(0)).toContain('>99.612<'); expect(dlt(0)).not.toContain('>98.875<');
    expect(dlt(1)).toContain('>98.875<'); expect(dlt(1)).not.toContain('>99.612<');
    expect(dlt(2)).not.toContain('>99.612<'); expect(dlt(2)).not.toContain('>98.875<');
    for (const [, a, b] of FIFTEEN.filter(([p]) => /Benchmark\/|MidSwapRate\/(Rate|Swap)|Spread.*Value/.test(p))) {
      expect(dlt(1)).not.toContain(`>${a}<`); expect(dlt(2)).not.toContain(`>${a}<`); expect(dlt(2)).not.toContain(`>${b}<`);
    }
  });

  it('all fifteen can be added as table columns and apply to every rate type', () => {
    const cols = eligibleColumns();
    for (const p of PATHS) {
      const c = cols.find(x => x.p === p);
      expect(c?.group).toBe('Pricing');
      expect(c?.rate).toBeUndefined();
      for (const rate of ['fixed', 'floating', 'zero'] as const) expect(columnApplies(p, rate)).toBe(true);
      expect(addColumn(ws(), p).table?.columns).toEqual([P.issuePrice, P.reofferYield, p]);
    }
  });

  it('adds no new completeness check: the template lists and the Priced check are unchanged', () => {
    for (const rate of ['fixed', 'floating', 'zero'] as const) for (const p of PATHS) expect(templatePaths(rate)).not.toContain(p);
    const priced = { ...state(), fieldMeta: {} } as BdtState;
    expect(pricingCompleteness(priced).some(c => /Reoffer price|Benchmark|Mid-swap|Spread to/.test(c.t))).toBe(false);
  });
});

describe('Deal Checker runs the existing pricing rules on each tranche', () => {
  const titles = (items: { t: string }[]) => items.map(c => c.t);
  it('reoffer price out of range fires on the tranche that holds it, not on the others', () => {
    const saved = state({ [P.reofferPrice]: '99.6' });
    const workspace = ws({ [P.reofferPrice]: '150' });
    expect(titles(unifiedChecks(saved))).not.toContain('Reoffer price out of normal range');
    const b = tranchePricingChecks(trancheBdtState(saved, workspace, 1), 'B', 1);
    expect(b).toEqual([expect.objectContaining({ l: unifiedChecks(state({ [P.reofferPrice]: '150' })).find(c => c.t === 'Reoffer price out of normal range')!.l, t: 'Tranche B: Reoffer price out of normal range', tranche: 1, src: 'vdr' })]);
    expect(tranchePricingChecks(trancheBdtState(saved, workspace, 2), 'C', 2)).toEqual([]);
  });
  it('a bad Tranche A value is not reported against later tranches', () => {
    const saved = state({ [P.reofferPrice]: '150' });
    expect(titles(unifiedChecks(saved))).toContain('Reoffer price out of normal range');
    for (const i of [1, 2]) expect(tranchePricingChecks(trancheBdtState(saved, ws(), i), 'X', i)).toEqual([]);
  });
  it('spread and mid-swap against reoffer yield is checked with the tranche own figures', () => {
    const ok = { [P.midSwapRate]: '3.00', [P.spreadToMS]: '100', [P.reofferYield]: '4.00' };
    const saved = state(ok);
    expect(tranchePricingChecks(trancheBdtState(saved, ws(ok), 1), 'B', 1)).toEqual([]);
    const bad = tranchePricingChecks(trancheBdtState(saved, ws({ ...ok, [P.reofferYield]: '5.50' }), 1), 'B', 1);
    expect(titles(bad)).toEqual(['Tranche B: Spread + mid-swap ≠ reoffer yield']);
    // Tranche B's own mid-swap rate is used, never Tranche A's.
    expect(tranchePricingChecks(trancheBdtState(saved, ws({ [P.spreadToMS]: '100', [P.reofferYield]: '5.50' }), 1), 'B', 1)).toEqual([]);
  });
  it('price, coupon and yield direction is checked per tranche', () => {
    const consistent = { [P.issuePrice]: '99.5', [P.coupon]: '4.00', 'IssuanceDataGroup/Issuance/IndicationOfYield/Value': '4.10' };
    const saved = state(consistent);
    const off = { ...consistent, [P.issuePrice]: '101.5' };
    const zero = (v: Record<string, unknown>) => { const w = ws(v); w.tranches[1].rateType = 'zero'; return w; };
    expect(titles(tranchePricingChecks(trancheBdtState(saved, zero(off), 1), 'B', 1))).toEqual(['Tranche B: Price, coupon and yield disagree']);
    expect(tranchePricingChecks(trancheBdtState(saved, zero(consistent), 1), 'B', 1)).toEqual([]);
  });
});
