/** Deterministic amount entry validation. No FX, valuation or storage logic. */
export type AggregateAmountResult =
  | { kind: 'empty'; value: null }
  | { kind: 'valid'; value: number; canonical: string }
  | { kind: 'invalid'; suggestion?: { text: string; value: number } };

function validAmount(text: string): Extract<AggregateAmountResult, { kind: 'valid' }> | undefined {
  // Preserve parseAmt's valid spelling, whitespace, comma and unit handling.
  const match = text.replace(/[, ]/g, '').toLowerCase().match(/^(\d+(?:\.\d*)?|\.\d+)(bn|b|mm|m)?$/);
  if (!match) return;
  const unit = match[2]?.startsWith('b') ? 'bn' : match[2] ? 'm' : '';
  const value = Number(match[1]) * (unit === 'bn' ? 1e9 : unit === 'm' ? 1e6 : 1);
  if (!Number.isFinite(value)) return;
  const [whole, fraction = ''] = match[1].split('.');
  const digits = (whole || '0').replace(/^0+(?=\d)/, '');
  const decimals = fraction.replace(/0+$/, '');
  const canonical = `${digits}${decimals ? `.${decimals}` : ''}${unit}`;
  return { kind: 'valid', value, canonical };
}

export function checkAggregateAmount(text: string): AggregateAmountResult {
  if (!text.trim()) return { kind: 'empty', value: null };
  const valid = validAmount(text);
  if (valid) return valid;

  const compact = text.replace(/[, ]/g, '').toLowerCase();
  const match = compact.match(/^([\do]+(?:\.[\do]*)?|\.[\do]+)(billion|bln|bn|b|million|mn|mio|mm|m)$/);
  // O-as-zero requires a known unit and at least one real digit: never infer "O".
  if (!match || !/\d/.test(match[1])) return { kind: 'invalid' };
  const unit = /^(billion|bln|bn|b)$/.test(match[2]) ? 'bn' : 'm';
  const candidate = validAmount(`${match[1].replace(/o/g, '0')}${unit}`);
  return candidate
    ? { kind: 'invalid', suggestion: { text: candidate.canonical, value: candidate.value } }
    : { kind: 'invalid' };
}
