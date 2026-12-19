/** Date order check and message date formatting. Pure. Calendars, business-day rolls and tenor arithmetic come only from the Analytics Service. */
import type { BdtState, CheckItem } from '../bdt-bridge';
import type { DealWorkspace } from '../dealWorkspace';

export const MSG_DATE = (d: string) => { const x = new Date(d + 'T00:00:00Z'); return isNaN(x.getTime()) ? d : `${String(x.getUTCDate()).padStart(2, '0')}-${x.toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' }).toUpperCase()}-${x.getUTCFullYear()}`; };

const P = 'IssuanceDataGroup/';
/** Date checks only when the dates exist — absent dates are never issues. */
export function dateChecks(state: BdtState, _tenor?: string, label = ''): CheckItem[] {
  const f = state.f, out: CheckItem[] = [], pre = label ? `${label}: ` : '';
  const pd = f[P + 'Issuance/PricingDate'], sd = f[P + 'Issuance/SettlementDate'] || f[P + 'Issuance/IssueDate'];
  if (pd && sd && sd <= pd) out.push({ l: 'fail', src: 'vdr', t: `${pre}Settlement is not after the pricing date` });
  return out;
}
/** Tenor until maturity is Set: "15-JAN-2037 (10Y)". */
export function maturityText(state: BdtState, tenor: string) {
  const md = state.f[P + 'Product/Maturity/MaturityDate']?.trim();
  return md ? `${MSG_DATE(md)}${tenor ? ` (${tenor.toUpperCase()})` : ''}` : '';
}
export type { DealWorkspace };
