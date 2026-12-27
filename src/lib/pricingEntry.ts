/**
 * Deterministic entry rules for pricing, benchmark, denomination and settlement-basis fields.
 * Invalid text is never stored; an obvious correction is only offered, never applied.
 * Pure: no bond arithmetic, no UI, no storage.
 */
const I = 'IssuanceDataGroup/Issuance/';

export type EntryKind = 'price' | 'rate' | 'bp' | 'int' | 'text' | 'amount' | 'settle';

export const PRICING_ENTRY: Record<string, EntryKind> = {
  [I + 'ReofferPrice/Value']: 'price',
  [I + 'Benchmark/Price/Price/Value']: 'price',
  [I + 'Benchmark/Price/Yield/Value']: 'rate',
  [I + 'MidSwapRate/Rate/Value']: 'rate',
  [I + 'Benchmark/InterestRate']: 'rate',
  [I + 'ReofferSpreadToBenchmark/Value']: 'bp',
  [I + 'ReofferSpreadtoMidSwapRate/Value']: 'bp',
  [I + 'MidSwapRate/Term/TermUnit']: 'int',
  [I + 'Benchmark/Ticker/Ticker']: 'text',
  [I + 'Benchmark/Ticker/Source']: 'text',
  [I + 'MidSwapRate/SwapDescription']: 'text',
  [I + 'SpecifiedDenomination/Value']: 'amount',
  [I + 'MinimumDenomination/Value']: 'amount',
  [I + 'IntegralMultiples/Value']: 'amount',
  'x:settlementBasis': 'settle',
};

export const TEXT_MAX = 100;

export type EntryResult =
  | { kind: 'empty'; value: '' }
  | { kind: 'valid'; value: string }
  | { kind: 'invalid'; suggestion?: string };

/** Canonical plain decimal, or undefined. Keeps the digits as typed (4.10 stays 4.10). */
function plainNumber(text: string, kind: EntryKind): string | undefined {
  const m = text.match(/^(-?)(\d+(?:\.\d*)?|\.\d+)$/);
  if (!m) return;
  let digits = m[2].replace(/\.$/, '');
  if (digits.startsWith('.')) digits = '0' + digits;
  const n = Number(m[1] + digits);
  if (!Number.isFinite(n)) return;
  if ((kind === 'price' || kind === 'amount') && n <= 0) return;
  if (kind === 'int' && (!/^\d+$/.test(digits) || n <= 0)) return;
  return kind === 'int' ? String(n) : m[1] + digits;
}

const SCALE: Record<string, number> = { k: 1e3, m: 1e6, mm: 1e6, bn: 1e9 };
/** "100k", "1m" and "100,000" are clear; "1,5" is not. */
function suggestAmount(text: string): string | undefined {
  const s = text.replace(/\s+/g, '').toLowerCase();
  if (/^\d{1,3}(,\d{3})+$/.test(s)) return plainNumber(s.replace(/,/g, ''), 'amount');
  const m = s.match(/^(\d+(?:\.\d+)?)(k|mm?|bn)$/);
  return m ? plainNumber(String(Math.round(Number(m[1]) * SCALE[m[2]] * 100) / 100), 'amount') : undefined;
}

/** T+n, optionally followed by delivery wording ("T+5, delivery versus payment"). */
function checkSettle(text: string): EntryResult {
  const value = text.trim();
  if (value.length > TEXT_MAX) return { kind: 'invalid' };
  if (/^T\+(0|[1-9]\d?)(, \S.*)?$/.test(value)) return { kind: 'valid', value };
  const m = value.match(/^t?\s*\+\s*0*(\d{1,2})\s*(?:,\s*(\S.*))?$/i);
  return m ? { kind: 'invalid', suggestion: `T+${m[1]}${m[2] ? `, ${m[2]}` : ''}` } : { kind: 'invalid' };
}

function suggestNumber(text: string, kind: EntryKind): string | undefined {
  let s = text.replace(/\s+/g, '').toLowerCase().replace(/[\u2212\u2013]/g, '-').replace(/^\+/, '');
  if (kind === 'bp') s = s.replace(/(bps?\.?|basispoints?)$/, '');
  if (kind === 'price' || kind === 'rate') s = s.replace(/(%|percent|pct)$/, '');
  // O-as-zero needs at least one real digit: never infer a number from letters alone.
  if (/\d/.test(s) && /^-?[\do.,]+$/.test(s)) s = s.replace(/o/g, '0');
  if (/^-?\d+,\d+$/.test(s)) {
    // In basis points "1,250" may be a thousands separator: ambiguous, so nothing is offered.
    if (kind === 'bp' && /,\d{3}$/.test(s)) return;
    if (kind === 'int') return;
    s = s.replace(',', '.');
  }
  return plainNumber(s, kind);
}

/** null = this field has no entry rule here. */
export function checkPricingEntry(path: string, text: string): EntryResult | null {
  const kind = PRICING_ENTRY[path];
  if (!kind) return null;
  if (!text.trim()) return { kind: 'empty', value: '' };
  if (kind === 'text') {
    const value = text.trim().replace(/\s+/g, ' ');
    return value.length <= TEXT_MAX ? { kind: 'valid', value } : { kind: 'invalid' };
  }
  if (kind === 'settle') return checkSettle(text);
  const value = plainNumber(text.trim(), kind);
  if (value != null) return { kind: 'valid', value };
  const suggestion = kind === 'amount' ? suggestAmount(text) : suggestNumber(text, kind);
  return suggestion != null ? { kind: 'invalid', suggestion } : { kind: 'invalid' };
}
