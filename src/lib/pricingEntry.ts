/**
 * Deterministic entry rules for the per-tranche pricing and benchmark fields.
 * Invalid text is never stored; an obvious correction is only offered, never applied.
 * Pure: no arithmetic on the values, no UI, no storage.
 */
const I = 'IssuanceDataGroup/Issuance/';

export type EntryKind = 'price' | 'rate' | 'bp' | 'int' | 'text';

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
  if (kind === 'price' && n <= 0) return;
  if (kind === 'int' && (!/^\d+$/.test(digits) || n <= 0)) return;
  return kind === 'int' ? String(n) : m[1] + digits;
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
  const value = plainNumber(text.trim(), kind);
  if (value != null) return { kind: 'valid', value };
  const suggestion = suggestNumber(text, kind);
  return suggestion != null ? { kind: 'invalid', suggestion } : { kind: 'invalid' };
}
