import { describe, expect, it } from 'vitest';
import { P, type BdtState } from '@/lib/bdt-bridge';
import type { DealWorkspace } from '@/lib/dealWorkspace';
import { FIELDS } from '@/lib/termsheet/index.js';
import { scopeOf } from '@/lib/trancheFields';
import { addBookrunner, bookrunnerRows, editBookrunner, removeBookrunner, REGISTRATION_OPTIONS, registrationChanges, registrationValue } from '@/lib/trancheDealCells';
import { trancheBdtState } from '@/lib/trancheState';
import {
  addColumn, columnApplies, columnFor, editCell, frozenFromPosition, maxFrozen, eligibleColumns, moveColumn, pinnedColumns, readCell, removeColumn, setFrozen, slotColumns, stepSlot, slotIndexAt, DEFAULT_TABLE_COLUMNS, hasSavedLayout, tableSettings, togglePin,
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
  it('offers only existing term-sheet fields, each per tranche or for the whole deal', () => {
    const dictionary = new Set((FIELDS as { p: string }[]).map(f => f.p));
    const cols = eligibleColumns();
    expect(new Set(cols.map(c => c.p)).size).toBe(cols.length);
    // These keys stand for a list or several paths; everything else is one existing field.
    const lists = ['registration', 'ratings.MOODYS', 'ratings.SNPG', 'ratings.FITCH', 'bookrunners'];
    for (const c of cols.filter(c => !lists.includes(c.p))) {
      expect(dictionary.has(c.p) || c.p === 'x:firstCallDate').toBe(true);
      expect(c.deal ? ['deal'] : ['own', 'copied']).toContain(scopeOf(c.p));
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

  it('takes the first whole field beside the freeze line as the current one', () => {
    const offsets = [0, 176, 352];
    expect([0, 8, 24, 60, 176, 200, 230, 352, 900].map(x => slotIndexAt(offsets, x))).toEqual([0, 0, 0, 1, 1, 1, 2, 2, 2]);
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

const I = 'IssuanceDataGroup/Issuance/', PR = 'IssuanceDataGroup/Product/';
const full = (extra: Partial<BdtState> = {}) => ({ ...state(), parties: [], ratings: [], ...extra } as BdtState);

describe('freeze line limits', () => {
  it('leaves one full field to scroll unless everything fits, and snaps to the nearest column edge', () => {
    expect([maxFrozen(1394, 2), maxFrozen(1394, 3), maxFrozen(1394, 8), maxFrozen(1100, 8), maxFrozen(700, 8)]).toEqual([2, 3, 2, 0, 0]);
    expect([0, 660, 740, 760, 1012, 3000].map(x => frozenFromPosition(x, 2))).toEqual([0, 0, 0, 1, 2, 2]);
  });
});

describe('fields added on 27 December 2026', () => {
  const samples: [string, string][] = [
    [P.maturityDate, '2036-01-20'], ['x:firstCallDate', '2031-01-20'], [I + 'SpecifiedDenomination/Value', '100000'], [I + 'MinimumDenomination/Value', '100000'], [I + 'IntegralMultiples/Value', '1000'],
    [PR + 'StatusOfNote/Seniority', 'JUNIOR'], [PR + 'StatusOfNote/Subordinated', 'SUBORDINATED'], ['registration', '144A_REGS_CAT2'],
    [P.benchmarkTicker, 'UST 4 11/35'], [I + 'Benchmark/Price/Yield/Value', '4.12'],
  ];
  it('tranche fields: Tranche A never reaches B or C, and B never reaches the others', () => {
    for (const [p, v] of samples) {
      expect(columnFor(p)?.deal, p).toBeUndefined();
      const a = editCell(full(), ws(), 0, p, v);
      expect([0, 1, 2].map(i => readCell(a.state, a.ws, i, p)), p).toEqual([v, '', '']);
      const b = editCell(full(), ws(), 1, p, v);
      expect([0, 1, 2].map(i => readCell(b.state, b.ws, i, p)), p).toEqual(['', v, '']);
    }
  });

  it('whole-deal fields: an edit on any row is the one deal value on every row, never a tranche value', () => {
    for (const [p, v] of [['x:settlementBasis', 'T+5'], [P.listingVenue, 'EURONEXT_DUBLIN'], [P.governingLaw, 'GB'], [P.legalTitleForm, 'BEARER'], [PR + 'DLTBondIndicator', 'false'], ['ratings.MOODYS', 'Aa2'], ['ratings.SNPG', 'AA'], ['ratings.FITCH', 'AA-']]) {
      expect(columnFor(p)?.deal, p).toBe(true);
      const d = ws(); const r = editCell(full(), d, 1, p, v);
      expect(r.ws).toBe(d);
      expect([0, 1, 2].map(i => readCell(r.state, r.ws, i, p)), p).toEqual([v, v, v]);
    }
  });

  it('registration records the Reg S category, 144A and SEC flags together and reads them back', () => {
    expect(REGISTRATION_OPTIONS).toHaveLength(8);
    for (const o of REGISTRATION_OPTIONS) expect(registrationValue(registrationChanges(o.value)!)).toBe(o.value);
    expect(registrationChanges('144A_REGS_CAT2')).toEqual({ [I + 'SellingRestrictions/REGS/RegSCode']: 'REGS_CAT2', [I + 'SellingRestrictions/RULE144A']: 'true', [I + 'SellingRestrictions/SEC_Registered']: 'false' });
    expect(registrationValue({ [I + 'SellingRestrictions/REGS/RegSCode']: 'REGS_CAT2' })).toBe('Reg S Cat 2'); // 144A not recorded: shown, not guessed
  });

  it('changing one agency keeps outlooks and other agencies', () => {
    const s = full({ ratings: [{ RatingAgency: 'MOODYS', RatingValue: 'Baa1', RatingOutlook: 'STABLE' }, { RatingAgency: 'DBRS', RatingValue: 'BBB', RatingOutlook: '' }] });
    expect(editCell(s, ws(), 0, 'ratings.MOODYS', 'A3').state.ratings).toEqual([{ RatingAgency: 'MOODYS', RatingValue: 'A3', RatingOutlook: 'STABLE' }, s.ratings[1]]);
    expect(editCell(s, ws(), 0, 'ratings.MOODYS', '').state.ratings).toEqual([s.ratings[1]]);
  });

  it('bookrunner edits keep LEIs and other roles, reject duplicates and never remove the last one', () => {
    const party = (PartyName: string, Roles: string[], LEIIdentifier = '') => ({ PartyName, Roles, LEIIdentifier, Ratings: [] });
    const s = full({ parties: [party('Acme', ['ISSUER']), party('Bank A', ['JOINT_LEAD_MANAGER', 'STABILISATION_MANAGER'], 'LEI-A'), party('Bank B', ['CO_MANAGER'])] });
    expect(bookrunnerRows(s).map(b => [b.name, b.role])).toEqual([['Bank A', 'active'], ['Bank B', 'passive']]);
    const passive = editBookrunner(s, 1, { role: 'passive' });
    expect(passive.parties[1]).toMatchObject({ LEIIdentifier: 'LEI-A', Roles: ['CO_MANAGER', 'STABILISATION_MANAGER'] });
    expect(addBookrunner(s, ' bank a ', 'active')).toBe(s);
    expect(bookrunnerRows(addBookrunner(s, 'Bank C', 'active')).map(b => b.name)).toEqual(['Bank A', 'Bank B', 'Bank C']);
    const one = removeBookrunner(s, 1);
    expect(one.parties.map(p => p.PartyName)).toEqual(['Acme', 'Bank B']);
    expect(removeBookrunner(one, 1)).toBe(one);
  });

  it("Tranche A's denomination type is not left alone on a tranche with no denomination", () => {
    const s = full(); s.f = { [P.denomination]: '200000', [I + 'SpecifiedDenomination/AmountType']: 'NOMINAL' };
    expect(trancheBdtState(s, ws(), 1).f[I + 'SpecifiedDenomination/AmountType']).toBeUndefined();
    expect(trancheBdtState(s, ws(), 0).f[I + 'SpecifiedDenomination/AmountType']).toBe('NOMINAL');
  });
});
