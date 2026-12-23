import { describe, expect, it } from 'vitest';
import { checkAggregateAmount } from '@/lib/aggregateAmount';

describe('aggregate amount entry', () => {
  it.each([
    ['2bn', 2e9, '2bn'], ['2b', 2e9, '2bn'], ['2B', 2e9, '2bn'], ['2 bn', 2e9, '2bn'], ['2b n', 2e9, '2bn'],
    ['2000000000', 2e9, '2000000000'], ['2,000,000,000 ', 2e9, '2000000000'], ['750m', 750e6, '750m'],
    ['750MM', 750e6, '750m'], ['2000m', 2e9, '2000m'], ['1.50bn', 1.5e9, '1.5bn'], ['1.25bn', 1.25e9, '1.25bn'],
    ['0', 0, '0'], ['.5bn', 5e8, '0.5bn'], ['2.', 2, '2'], ['0002.500m', 2.5e6, '2.5m'],
  ])('accepts %s unchanged in value', (text, value, canonical) => {
    expect(checkAggregateAmount(text as string)).toEqual({ kind: 'valid', value, canonical });
    expect(checkAggregateAmount(canonical as string)).toEqual({ kind: 'valid', value, canonical });
  });
  it.each([
    ['2billion', '2bn', 2e9], ['2 billion', '2bn', 2e9], ['750 million', '750m', 750e6], ['750mn', '750m', 750e6],
    ['2OOOm', '2000m', 2e9], ['5OO m', '500m', 500e6], ['2bln', '2bn', 2e9], ['750mio', '750m', 750e6],
  ])('offers but does not accept the correction for %s', (text, suggestion, value) => {
    expect(checkAggregateAmount(text as string)).toEqual({ kind: 'invalid', suggestion: { text: suggestion, value } });
    expect(checkAggregateAmount(suggestion as string)).toEqual({ kind: 'valid', value, canonical: suggestion });
  });
  it.each(['2bm', '2-3bn', '1.2.3bn', '5k', '2x00m', 'abc', 'O', 'OOOm', '2OOO', '-2bn', 'Infinity', '9'.repeat(310) + 'bn'])('rejects %s without guessing', text => {
    expect(checkAggregateAmount(text)).toEqual({ kind: 'invalid' });
  });
  it.each(['', '   ', '\t'])('clears only empty input', text => {
    expect(checkAggregateAmount(text)).toEqual({ kind: 'empty', value: null });
  });
});
