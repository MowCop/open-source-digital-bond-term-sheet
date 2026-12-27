import { describe, it, expect } from 'vitest';
import { FORM_OWNED_PATHS, WIZARD_STEPS, mergeIds, mergeRatings, moreTermGroups, otherDocumentPaths, setTrancheCount, termAlternatives } from '@/lib/newDealWizard';
import { fromLegacy } from '@/lib/dealWorkspace';
import { P } from '@/lib/bdt-bridge';
import { canCreateNewDeal, mergeNewDealDraft, emptyNewDeal } from '@/lib/newDeal';
import { FIELDS } from '@/lib/termsheet/index.js';

const labels = (rate: Parameters<typeof moreTermGroups>[0]) => moreTermGroups(rate).flatMap(g => g.fields.map((f: { l: string }) => f.l));

describe('Create New Deal builder', () => {
  it('runs as three steps: load documents, suggested terms, more terms', () => {
    expect([...WIZARD_STEPS]).toEqual(['Load documents', 'Suggested terms', 'More terms']);
  });
  it('offers the requested optional terms from the term sheet dictionary', () => {
    const all = labels('fixed');
    for (const l of ['Coupon frequency', 'Settlement date', 'Maturity date', 'Extended maturity date', 'First call date', 'Seniority', 'Subordination', 'Security',
      'Regulatory capital label', 'Negative pledge', 'Cross default', 'Benchmark security', 'Spread to benchmark', 'Spread to mid-swaps', 'Reoffer yield', 'Issue price',
      'Reoffer price', 'SEC registered', 'Rule 144A tranche', 'Regulation S category', 'Programme description', 'Listed', 'Listing venue', 'Specified denomination']) expect(all).toContain(l);
  });
  it('offers every other All Fields dictionary entry, once, rather than a hand-picked subset', () => {
    const actual = moreTermGroups('fixed').flatMap(g => g.fields.map(f => f.p));
    const expected = FIELDS.filter(f => f.t !== 'group' && !FORM_OWNED_PATHS.includes(f.p) && !f.p.includes('/FloatingRatePayment/')).map(f => f.p);
    const dictionaryPaths = actual.filter(p => FIELDS.some(f => f.p === p));
    expect(new Set(dictionaryPaths)).toEqual(new Set(expected));
    expect(dictionaryPaths).toHaveLength(expected.length);
    expect(new Set(actual).size).toBe(actual.length);
    expect(labels('fixed')).toEqual(expect.arrayContaining(['Business day convention', 'Use of proceeds', 'TEFRA', 'Security short name']));
  });
  it('follows the coupon type for the coupon fields', () => {
    expect(labels('floating')).toEqual(expect.arrayContaining(['Floating interest frequency', 'Reference rate']));
    expect(labels('floating')).not.toContain('Coupon frequency');
    expect(labels('zero')).not.toContain('Coupon frequency');
  });
  it('keeps every optional term optional: creation needs only an issuer and a bookrunner', () => {
    expect(canCreateNewDeal('Issuer', [{ name: 'Bank' }])).toBe(true);
  });
  it('fills empty values from a document but never a value the banker typed or cleared', () => {
    const typed = { ...emptyNewDeal(), size: '750m' };
    const r = mergeNewDealDraft(typed, { size: '1bn', tenor: '10Y', issuerRating: 'AA' }, new Set(['issuerRating']));
    expect(r.draft.size).toBe('750m');
    expect(r.draft.tenor).toBe('10Y');
    expect(r.draft.issuerRating).toBe('');
  });
  it('offers other ways to write a value, and differing document readings, without the value itself', () => {
    expect(termAlternatives('size', '1000000000')).toEqual(['1bn', '1,000,000,000']);
    expect(termAlternatives('size', '1bn', ['USD 1,000,000,000', '1BN'])).toEqual(['USD 1,000,000,000', '1,000,000,000']);
    expect(termAlternatives('tenor', '10 years')).toEqual(['10Y', '10-year']);
    expect(termAlternatives('issuerName', 'Republic of France')).toEqual([]);
    expect(termAlternatives('size', '')).toEqual([]);
  });
  it('sets the number of tranches without touching the ones already there', () => {
    const one = fromLegacy(null, 'USD', 500e6);
    const three = setTrancheCount(one, 3);
    expect(three.tranches.map(t => t.label)).toEqual(['A', 'B', 'C']);
    expect(three.tranches[0].amount).toBe(500e6);
    expect(setTrancheCount(three, 1).tranches).toHaveLength(1);
    expect(setTrancheCount(three, 0).tranches).toHaveLength(1);
    expect(setTrancheCount(one, 99).tranches).toHaveLength(10);
  });
  it('lists document readings outside the groups, except the ones the form already records', () => {
    const fields = { [P.dayCount]: 'ICMA_ACT/ACT', [P.maturityDate]: '2036-01-15', [P.currency]: 'USD', [P.totalAmount]: '1000000000' };
    expect(otherDocumentPaths(fields, 'fixed')).toEqual([]);
    expect(FORM_OWNED_PATHS).toContain(P.interestType);
  });
  it('adds only entered identifiers and issue ratings', () => {
    expect(mergeIds([{ Type: 'ISIN', Value: 'OLD' }, { Type: 'CUSIP', Value: 'C' }], { ISIN: ' xs1234567890 ', FIGI: '' }))
      .toEqual([{ Type: 'CUSIP', Value: 'C' }, { Type: 'ISIN', Value: 'XS1234567890' }]);
    expect(mergeRatings([], { MOODYS: 'Aa2', SNPG: ' ' })).toEqual([{ RatingAgency: 'MOODYS', RatingValue: 'Aa2', RatingOutlook: '' }]);
  });
});
