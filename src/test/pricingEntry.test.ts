import { describe, expect, it } from 'vitest';
import { PRICING_ENTRY, TEXT_MAX, checkPricingEntry } from '@/lib/pricingEntry';
import { FIELDS } from '@/lib/termsheet/index.js';

const I = 'IssuanceDataGroup/Issuance/';
const PRICE = I + 'ReofferPrice/Value', BPRICE = I + 'Benchmark/Price/Price/Value';
const YIELD = I + 'Benchmark/Price/Yield/Value', MS = I + 'MidSwapRate/Rate/Value', BCPN = I + 'Benchmark/InterestRate';
const SPREAD = I + 'ReofferSpreadToBenchmark/Value', MSSPREAD = I + 'ReofferSpreadtoMidSwapRate/Value';
const TERM = I + 'MidSwapRate/Term/TermUnit';
const TICKER = I + 'Benchmark/Ticker/Ticker', SOURCE = I + 'Benchmark/Ticker/Source', DESC = I + 'MidSwapRate/SwapDescription';

const DENOMS = [I + 'SpecifiedDenomination/Value', I + 'MinimumDenomination/Value', I + 'IntegralMultiples/Value'], SETTLE = 'x:settlementBasis';

describe('denomination and settlement entry', () => {
  it('stores plain denominations and only offers what 100k or 1m clearly mean', () => {
    for (const p of DENOMS) {
      expect(checkPricingEntry(p, '100000')).toEqual({ kind: 'valid', value: '100000' });
      expect(checkPricingEntry(p, '1k')).toEqual({ kind: 'invalid', suggestion: '1000' });
      expect(checkPricingEntry(p, '200k')).toEqual({ kind: 'invalid', suggestion: '200000' });
      expect(checkPricingEntry(p, '1m')).toEqual({ kind: 'invalid', suggestion: '1000000' });
      expect(checkPricingEntry(p, '100,000')).toEqual({ kind: 'invalid', suggestion: '100000' });
      for (const bad of ['0', '-1', 'abc', '1,5', 'k']) expect(checkPricingEntry(p, bad)).toEqual({ kind: 'invalid' });
    }
  });
  it('accepts T+n however long, and offers the obvious correction', () => {
    for (const ok of ['T+0', 'T+1', 'T+10', 'T+5, delivery versus payment']) expect(checkPricingEntry(SETTLE, ok)).toEqual({ kind: 'valid', value: ok });
    expect(checkPricingEntry(SETTLE, 't + 5')).toEqual({ kind: 'invalid', suggestion: 'T+5' });
    for (const bad of ['5', 'T', 'T+', 'T+100', 'next week']) expect(checkPricingEntry(SETTLE, bad)).toEqual({ kind: 'invalid' });
  });
});

describe('pricing entry rules', () => {
  it('covers exactly the number and text fields, all in the dictionary', () => {
    const dictionary = new Map((FIELDS as { p: string; t: string }[]).map(f => [f.p, f.t]));
    expect(Object.keys(PRICING_ENTRY).sort()).toEqual([PRICE, BPRICE, YIELD, MS, BCPN, SPREAD, MSSPREAD, TERM, TICKER, SOURCE, DESC, ...DENOMS, SETTLE].sort());
    for (const [p, kind] of Object.entries(PRICING_ENTRY)) expect(dictionary.get(p)).toBe(kind === 'text' || kind === 'settle' ? 'text' : 'num');
    expect(checkPricingEntry(I + 'IssuePrice/Value', 'abc')).toBeNull(); // other fields are untouched
  });

  it('accepts plain decimals and stores them as typed', () => {
    for (const p of [PRICE, BPRICE, YIELD, MS, BCPN]) {
      expect(checkPricingEntry(p, '99.612')).toEqual({ kind: 'valid', value: '99.612' });
      expect(checkPricingEntry(p, ' 4.10 ')).toEqual({ kind: 'valid', value: '4.10' });
      expect(checkPricingEntry(p, '4.')).toEqual({ kind: 'valid', value: '4' });
      expect(checkPricingEntry(p, '.5')).toEqual({ kind: 'valid', value: '0.5' });
      expect(checkPricingEntry(p, '')).toEqual({ kind: 'empty', value: '' });
    }
  });

  it('prices must be above zero; rates and spreads may be negative', () => {
    for (const p of [PRICE, BPRICE]) { expect(checkPricingEntry(p, '0')).toEqual({ kind: 'invalid' }); expect(checkPricingEntry(p, '-99')).toEqual({ kind: 'invalid' }); }
    for (const p of [YIELD, MS, SPREAD, MSSPREAD]) expect(checkPricingEntry(p, '-0.25')).toEqual({ kind: 'valid', value: '-0.25' });
  });

  it('rejects anything else, with no guess', () => {
    for (const p of [PRICE, YIELD, SPREAD, TERM]) for (const bad of ['abc', 'T+120', '1e3', '99.6.1', 'O', '-', 'par']) expect(checkPricingEntry(p, bad)).toEqual({ kind: 'invalid' });
  });

  it('offers obvious corrections, never applies them', () => {
    expect(checkPricingEntry(PRICE, '99,612')).toEqual({ kind: 'invalid', suggestion: '99.612' });
    expect(checkPricingEntry(YIELD, '4.10%')).toEqual({ kind: 'invalid', suggestion: '4.10' });
    expect(checkPricingEntry(MS, '2,85 %')).toEqual({ kind: 'invalid', suggestion: '2.85' });
    expect(checkPricingEntry(BCPN, '4.5o')).toEqual({ kind: 'invalid', suggestion: '4.50' });
    expect(checkPricingEntry(SPREAD, '+112bp')).toEqual({ kind: 'invalid', suggestion: '112' });
    expect(checkPricingEntry(MSSPREAD, '112 bps')).toEqual({ kind: 'invalid', suggestion: '112' });
    expect(checkPricingEntry(SPREAD, '+82')).toEqual({ kind: 'invalid', suggestion: '82' });
    expect(checkPricingEntry(PRICE, '1O0')).toEqual({ kind: 'invalid', suggestion: '100' });
  });

  it('offers nothing where the correction is not obvious', () => {
    expect(checkPricingEntry(SPREAD, '1,250')).toEqual({ kind: 'invalid' }); // thousands or decimal?
    expect(checkPricingEntry(SPREAD, '112%')).toEqual({ kind: 'invalid' });   // wrong unit for a spread
    expect(checkPricingEntry(PRICE, '99bp')).toEqual({ kind: 'invalid' });    // wrong unit for a price
    expect(checkPricingEntry(PRICE, '0%')).toEqual({ kind: 'invalid' });      // still not above zero
  });

  it('mid-swap term is a whole number above zero', () => {
    expect(checkPricingEntry(TERM, '5')).toEqual({ kind: 'valid', value: '5' });
    expect(checkPricingEntry(TERM, '05')).toEqual({ kind: 'valid', value: '5' });
    for (const bad of ['0', '-5', '5.5', '5,5']) expect(checkPricingEntry(TERM, bad)).toEqual({ kind: 'invalid' });
    expect(checkPricingEntry(TERM, '1O')).toEqual({ kind: 'invalid', suggestion: '10' });
  });

  it('text is trimmed to single spaces and limited in length', () => {
    for (const p of [TICKER, SOURCE, DESC]) {
      expect(checkPricingEntry(p, '  UST  4.25   11/34 ')).toEqual({ kind: 'valid', value: 'UST 4.25 11/34' });
      expect(checkPricingEntry(p, 'x'.repeat(TEXT_MAX))).toEqual({ kind: 'valid', value: 'x'.repeat(TEXT_MAX) });
      expect(checkPricingEntry(p, 'x'.repeat(TEXT_MAX + 1))).toEqual({ kind: 'invalid' });
    }
  });
});
