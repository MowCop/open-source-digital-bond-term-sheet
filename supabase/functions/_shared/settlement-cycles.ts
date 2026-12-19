/**
 * Settlement cycles, stored once as effective-dated convention data (reference/settlement-cycles.md).
 * Pure: shared by the browser and the edge functions.
 *
 * PRIMARY (new issues) is outside the T+1 mandates: a new issue settles on the cycle agreed at pricing
 * (often T+3 to T+5 or longer; in the US under SEC Rule 15c6-1(d)), entered per deal. Never test a new
 * issue against the table below.
 * SECONDARY standard cycles below apply only where a secondary trade or secondary price is involved.
 */
export interface SecondaryCycle {
  currency: string;
  /** Standard cycle in business days after trade date (T+n). */
  days: number;
  /** First trade date the cycle applies to (ISO); absent when the start is not recorded. */
  from?: string;
  /** Last trade date the cycle applies to (ISO); absent while it is still current. */
  until?: string;
  basis: string;
}

const EUROPE_MOVE = 'Joint UK, EU and Switzerland move to T+1 on Monday 11 October 2027';
export const SECONDARY_SETTLEMENT_CYCLES: SecondaryCycle[] = [
  { currency: 'USD', days: 1, from: '2024-05-28', basis: 'US T+1 standard cycle, effective 28 May 2024' },
  ...['EUR', 'GBP', 'CHF'].flatMap((currency): SecondaryCycle[] => [
    { currency, days: 2, until: '2027-10-08', basis: `T+2 until Friday 8 October 2027. ${EUROPE_MOVE}` },
    { currency, days: 1, from: '2027-10-11', basis: EUROPE_MOVE },
  ]),
];

/** The secondary-market standard cycle for a currency on a trade date; null when none is recorded. */
export function secondarySettlementCycle(currency: string, tradeDate: string): SecondaryCycle | null {
  const ccy = String(currency ?? '').toUpperCase();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(tradeDate ?? ''))) return null;
  return SECONDARY_SETTLEMENT_CYCLES.find(c => c.currency === ccy && (!c.from || tradeDate >= c.from) && (!c.until || tradeDate <= c.until)) ?? null;
}

export const NEW_ISSUE_SETTLEMENT_RULE =
  'New issues are outside the T+1 mandates. They settle on the cycle agreed at pricing (often T+3 to T+5 or longer; in the US under SEC Rule 15c6-1(d)), entered per deal, including any voluntary shorter cycle. A new-issue settlement later than T+1 is never an error or warning; at most an info item when it differs from the profile default.';
