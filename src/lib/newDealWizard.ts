/**
 * Create New Deal builder: which optional terms the "More terms" step offers and how
 * document readings are offered back to the banker. Every term is an existing
 * dictionary field chosen by path — this file defines no fields and does no bond maths.
 */
import { P, fieldByPath, parseAmount } from '@/lib/bdt-bridge';
import { rateFamily, type DealWorkspace, type RateType } from '@/lib/dealWorkspace';
import { addTranche, removeTranche } from '@/lib/trancheRows';
import { EXTENDED_MATURITY_FIELD } from '@/lib/issuerSegments';
import { REG_CAP_FIELDS } from '@/lib/analytics/regulatoryCapital';

export const WIZARD_STEPS = ['Load documents', 'Suggested terms', 'More terms'] as const;

const I = 'IssuanceDataGroup/Issuance/';
const PR = 'IssuanceDataGroup/Product/';
const FLOATING = PR + 'InterestPayment/FloatingRatePayment/';

/** Terms the Suggested terms step and the coupon type already record; a document reading of these never lands in the optional list. */
export const FORM_OWNED_PATHS: string[] = [
  P.currency, P.nominalCurrency, P.totalAmount, P.totalAmountType, P.nominalAmount,
  P.interestType, P.governingLaw, P.issuanceType,
];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type WizardField = any;
export interface WizardGroup { title: string; note?: string; fields: WizardField[] }

const EXTRA: WizardField[] = [EXTENDED_MATURITY_FIELD, ...REG_CAP_FIELDS];
const field = (p: string): WizardField | undefined => fieldByPath(p) ?? EXTRA.find(f => f.p === p);

/** Optional terms offered on the last step, grouped; the coupon fields follow the chosen coupon type. */
export function moreTermGroups(rate: RateType): WizardGroup[] {
  const family = rateFamily(rate);
  const coupon = family === 'floating'
    ? [FLOATING + 'InterestPayments/InterestPaymentFrequency', FLOATING + 'Benchmark/BenchmarkCode']
    : family === 'zero' ? [] : [P.couponFreq];
  const groups: [string, string[], string?][] = [
    ['Coupon and dates', [...coupon, P.settlementDate, P.maturityDate, EXTENDED_MATURITY_FIELD.p, REG_CAP_FIELDS[0].p]],
    ['Ranking', [P.seniority, P.subordinated, P.secured, PR + 'StatusOfNote/AdditionalStatusOfNote'],
      'Regulatory capital label covers Tier 1 (AT1), Tier 2 and covered bonds.'],
    ['Covenants', [I + 'NegativePledge', I + 'CrossDefault']],
    ['Pricing', [P.benchmarkTicker, P.spreadToBenchmark, P.spreadToMS, P.reofferYield, P.issuePrice, P.reofferPrice]],
    ['Offering format', [I + 'SellingRestrictions/SEC_Registered', I + 'SellingRestrictions/RULE144A', I + 'SellingRestrictions/REGS/RegSCode', I + 'Programme/ProgrammeDescription']],
    ['Listing and denominations', [P.listed, P.listingVenue, I + 'Listing/ListingVenue/MIC', P.denomination],
      'New York is not in the ICMA venue list — enter its market code (XNYS) under Listing venue MIC.'],
  ];
  return groups
    .map(([title, paths, note]) => ({ title, note, fields: paths.map(field).filter(Boolean) }))
    .filter(g => g.fields.length);
}

/** Document readings that belong to none of the groups; shown so nothing unseen is saved. */
export function otherDocumentPaths(fields: Record<string, string>, rate: RateType): string[] {
  const shown = new Set(moreTermGroups(rate).flatMap(g => g.fields.map((f: WizardField) => f.p)));
  return Object.keys(fields).filter(p => fields[p] && !shown.has(p) && !FORM_OWNED_PATHS.includes(p) && field(p));
}
export const wizardField = field;

/** Grow or shrink the tranche list to n (1–10); existing tranches are kept, extra ones are removed from the end. */
export function setTrancheCount(ws: DealWorkspace, n: number): DealWorkspace {
  const target = Math.max(1, Math.min(10, Math.round(n) || 1));
  let next = ws;
  while (next.tranches.length < target) next = addTranche(next);
  while (next.tranches.length > target) next = removeTranche(next, next.tranches.length - 1);
  return next;
}

const short = (n: number) => {
  const trim = (x: number) => String(Number(x.toFixed(3)));
  return n >= 1e9 ? `${trim(n / 1e9)}bn` : n >= 1e6 ? `${trim(n / 1e6)}m` : '';
};

/**
 * Other ways to write the same value, plus any differing readings found in the documents.
 * Offered on hover only — nothing here changes a field until the banker picks it.
 */
export function termAlternatives(key: string, value: string, candidates: string[] = []): string[] {
  const v = value.trim();
  const out: string[] = [];
  const add = (s: string) => { const t = s.trim(); if (t && t.toLowerCase() !== v.toLowerCase() && !out.some(o => o.toLowerCase() === t.toLowerCase())) out.push(t); };
  candidates.forEach(c => add(String(c ?? '')));
  if (!v) return out;
  if (key === 'size') {
    const n = parseAmount(v);
    if (Number.isFinite(n) && n > 0) { add(short(n)); add(n.toLocaleString('en-US')); }
  }
  if (key === 'tenor') {
    const m = v.match(/^(\d+(?:\.\d+)?)\s*-?\s*(?:y|yr|yrs|year|years)$/i);
    if (m) { add(`${m[1]}Y`); add(`${m[1]}-year`); }
  }
  return out;
}

export type WizardIds = Partial<Record<'ISIN' | 'COMMON_CODE' | 'FIGI', string>>;
export type WizardRatings = Record<string, string>;

/** Entered identifiers replace the same type; blanks add nothing. */
export function mergeIds(current: { Type: string; Value: string }[], entered: WizardIds) {
  const add = Object.entries(entered).map(([Type, v]) => ({ Type, Value: String(v ?? '').trim().toUpperCase() })).filter(i => i.Value);
  return [...current.filter(c => !add.some(a => a.Type === c.Type)), ...add];
}

/** Entered issue ratings replace the same agency; blanks add nothing. */
export function mergeRatings<T extends { RatingAgency: string }>(current: T[], entered: WizardRatings) {
  const add = Object.entries(entered).map(([RatingAgency, v]) => ({ RatingAgency, RatingValue: String(v ?? '').trim(), RatingOutlook: '' })).filter(r => r.RatingValue);
  return [...current.filter(c => !add.some(a => a.RatingAgency === c.RatingAgency)), ...add];
}
