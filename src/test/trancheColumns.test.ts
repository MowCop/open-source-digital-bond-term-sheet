import { describe, expect, it } from 'vitest';
import { P, type BdtState } from '@/lib/bdt-bridge';
import type { DealWorkspace } from '@/lib/dealWorkspace';
import { FIELDS } from '@/lib/termsheet/index.js';
import { scopeOf } from '@/lib/trancheFields';
import {
  addColumn, columnApplies, editCell, eligibleColumns, moveColumn, pinnedColumns, readCell, removeColumn, setFrozen, slotColumns, stepSlot, slotIndexAt, DEFAULT_TABLE_COLUMNS, hasSavedLayout, tableSettings, togglePin,
} from '@/lib/trancheColumns';

const COUPON = P.coupon;
const ws = (table?: DealWorkspace['table']): DealWorkspace => ({
  version: 1, shared: {}, plannedTotals: {}, fx: {}, ...(table ? { table } : {}),
  tranches: [
    { id: 'a', label: 'A', rateType: 'fixed', currency: 'USD', amount: 500e6, values: {} },
    { id: 'b', label: 'B', rateType: 'fixed', currency: 'USD', amount: 300e6, values: {} },
    { id: 'c', label: 'C', rateType: 'floating', currency: 'USD', amount: 200e6, values: {} },
  ],
});
const state = (f: Record<string, string> = {}): BdtState => ({ stage: 5, f } as unknown as BdtState);

describe('added table columns', () => {
  it('offers only existing dictionary fields that are already held per tranche', () => {
    const dictionary = new Set((FIELDS as { p: string }[]).map(f => f.p));
    const cols = eligibleColumns();
    expect(cols.length).toBe(47);
    for (const c of cols) {
      expect(dictionary.has(c.p)).toBe(true);
      expect(['own', 'copied']).toContain(scopeOf(c.p));
    }
    expect(cols.map(c => c.label)).toEqual(expect.arrayContaining(['Issue price', 'Reoffer yield', 'Spread set']));
    // Already columns, or not held per tranche today.
    for (const p of [P.currency, P.nominalAmount, P.ipt, P.guidance]) expect(cols.some(c => c.p === p)).toBe(false);
    // Each tranche prices separately, so reoffer, benchmark and mid-swap terms are eligible too.
    for (const p of [P.reofferPrice, P.spreadToBenchmark, P.spreadToMS, P.benchmarkTicker, P.midSwapRate]) expect(cols.some(c => c.p === p)).toBe(true);
  });

  it('shows two display-only defaults without changing a deal with no layout', () => {
    const old = ws();
    expect(tableSettings(old)).toEqual({ columns: [P.issuePrice, P.reofferYield], frozen: 0 });
    expect(old.table).toBeUndefined();
    expect(hasSavedLayout(old)).toBe(false);
    expect(DEFAULT_TABLE_COLUMNS).not.toContain(P.spreadSet);
    expect(addColumn(old, 'x:notAField')).toBe(old);
    expect(addColumn(old, P.maturityDate).table?.columns).toEqual([...DEFAULT_TABLE_COLUMNS, P.maturityDate]);
  });

  it('honours saved empty and custom layouts rather than restoring defaults', () => {
    expect(tableSettings(ws({ columns: [] }))).toEqual({ columns: [], frozen: 0 });
    expect(hasSavedLayout(ws({ columns: [] }))).toBe(true);
    expect(tableSettings(ws({ columns: [P.spreadSet] })).columns).toEqual([P.spreadSet]);
  });

  it('maps sideways scroll offsets to every field with rounding tolerance', () => {
    const offsets = [0, 176, 352];
    expect([0, 90, 176, 177, 352, 900].map(x => slotIndexAt(offsets, x))).toEqual([0, 1, 1, 1, 2, 2]);
    expect(slotIndexAt([], 0)).toBe(0);
  });

  it('adds, reorders and removes columns, and drops unknown stored paths', () => {
    let d = addColumn(addColumn(addColumn(ws(), P.issuePrice), P.reofferYield), P.maturityDate);
    expect(d.table).toEqual({ columns: [P.issuePrice, P.reofferYield, P.maturityDate] });
    expect(addColumn(d, P.issuePrice)).toBe(d);
    d = moveColumn(d, P.maturityDate, -1);
    expect(tableSettings(d).columns).toEqual([P.issuePrice, P.maturityDate, P.reofferYield]);
    expect(moveColumn(d, P.issuePrice, -1)).toBe(d);
    d = removeColumn(d, P.issuePrice);
    expect(tableSettings(JSON.parse(JSON.stringify(d))).columns).toEqual([P.maturityDate, P.reofferYield]); // survives a reload
    expect(tableSettings(ws({ columns: ['x:free text', P.issuePrice, P.issuePrice, P.currency], frozen: 9 }))).toEqual({ columns: [P.issuePrice], frozen: 1 });
    expect(removeColumn(removeColumn(d, P.maturityDate), P.reofferYield).table).toEqual({ columns: [] });
  });

  it('freezes all but the last by default and moves the freeze point with a pin', () => {
    let d = ws({ columns: [P.issuePrice, P.reofferYield, P.maturityDate] });
    expect(pinnedColumns(tableSettings(d))).toEqual([]);
    expect(slotColumns(tableSettings(d))).toEqual([P.issuePrice, P.reofferYield, P.maturityDate]);
    d = togglePin(d, P.reofferYield);
    expect(d.table?.frozen).toBe(2);
    expect(pinnedColumns(tableSettings(d))).toEqual([P.issuePrice, P.reofferYield]);
    expect(slotColumns(tableSettings(d))).toEqual([P.maturityDate]);
    d = togglePin(d, P.reofferYield);
    expect(tableSettings(d).frozen).toBe(1);
    d = removeColumn(d, P.issuePrice);
    expect(tableSettings(d).frozen).toBe(0);
    expect(tableSettings(setFrozen(d, 99)).frozen).toBe(2);
  });

  it('the scrolling column steps one field at a time and stops at the ends', () => {
    expect([stepSlot(0, 1, 3), stepSlot(1, 1, 3), stepSlot(2, 1, 3), stepSlot(0, -1, 3), stepSlot(2, -1, 3), stepSlot(0, 1, 0)]).toEqual([1, 2, 2, 0, 1, 0]);
  });

  it('edits the same per-tranche value All fields and the tranche panel read, one tranche at a time', () => {
    const a = editCell(state(), ws(), 0, P.issuePrice, '99.5');
    expect(a.state.f[P.issuePrice]).toBe('99.5');
    expect(a.ws.tranches.every(t => !(P.issuePrice in t.values))).toBe(true);
    const b = editCell(a.state, a.ws, 1, P.issuePrice, '99.1');
    expect(b.state).toBe(a.state);
    expect(b.ws.tranches[1].values[P.issuePrice]).toBe('99.1');
    expect([0, 1, 2].map(i => readCell(b.state, b.ws, i, P.issuePrice))).toEqual(['99.5', '99.1', '']); // C is never filled from A or B
    expect(editCell(b.state, b.ws, 0, P.issuePrice, '').state.f[P.issuePrice]).toBeUndefined();
  });

  it('a later tranche keeps an explicit blank over a value copied from Tranche A', () => {
    const s = state({ [P.settlementDate]: '2027-01-12' });
    expect(readCell(s, ws(), 1, P.settlementDate)).toBe('2027-01-12');
    const cleared = editCell(s, ws(), 1, P.settlementDate, '');
    expect(readCell(cleared.state, cleared.ws, 1, P.settlementDate)).toBe('');
    expect(readCell(cleared.state, cleared.ws, 0, P.settlementDate)).toBe('2027-01-12');
  });

  it('a field of another rate type has no cell to edit', () => {
    expect([columnApplies(COUPON, 'fixed'), columnApplies(COUPON, 'floating'), columnApplies(P.issuePrice, 'floating')]).toEqual([true, false, true]);
    const d = ws(); const s = state();
    expect(editCell(s, d, 2, COUPON, '4.5')).toEqual({ state: s, ws: d });
    expect(editCell(s, d, 0, P.currency, 'EUR')).toEqual({ state: s, ws: d }); // not an eligible column
  });
});
