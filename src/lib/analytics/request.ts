import { P, type BdtState } from '../bdt-bridge';
import { chooseProfile } from './profile';
import { isPerpetual, regulatoryCapitalInput } from './regulatoryCapital';
import { EXTENDED_MATURITY_PATH, isCoveredBond, issuerSegment } from '../issuerSegments';
import { SCENARIOS_BP, type AnalyticsRequest, type FieldName, type SpreadBasis } from './types';

/** DTS paths used by the analytics mapping that are not in the bridge's P list. */
export const A = {
  firstCoupon: 'IssuanceDataGroup/Product/InterestPayment/FixedRatePayment/InterestPayments/FirstInterestPaymentDate',
  benchmarkYield: 'IssuanceDataGroup/Issuance/Benchmark/Price/Yield/Value',
  fee: 'IssuanceDataGroup/Issuance/Fee/Percentage',
  gross: 'IssuanceDataGroup/Issuance/Proceeds/Gross/Value',
  net: 'IssuanceDataGroup/Issuance/Proceeds/Net/Value',
  floatFreq: 'IssuanceDataGroup/Product/InterestPayment/FloatingRatePayment/InterestPayments/InterestPaymentFrequency',
  spreadConvention: 'x:spreadConvention',
  margin: 'x:floatingMargin',
  refLevel: 'x:referenceRateLevel',
  settlementBasis: 'x:settlementBasis',
} as const;

const FREQ: Record<string, number> = { ANNUALLY: 1, SEMIANNUALLY: 2, BIANNUALLY: 2, QUARTERLY: 4, BIMONTHLY: 6, MONTHLY: 12 };
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const txt = (f: BdtState['f'], p: string) => String(f[p] ?? '').trim();
/** Reads a typed figure; never derives one. */
const num = (f: BdtState['f'], p: string): number | undefined => {
  const s = txt(f, p).replace(/[,\s%]/g, '');
  if (!s) return undefined;
  const n = Number(s);
  return Number.isFinite(n) ? n : undefined;
};
const date = (f: BdtState['f'], p: string) => (ISO.test(txt(f, p)) ? txt(f, p) : undefined);

export function couponType(f: BdtState['f']): 'fixed' | 'floating' | null {
  const t = txt(f, P.interestType);
  return t === 'FLOATING' ? 'floating' : t === 'FIXED' ? 'fixed' : null;
}
/** Spread basis from the existing "Spread quoted vs" field; a floating tranche is always "floating". */
export function spreadBasis(f: BdtState['f']): SpreadBasis | undefined {
  if (couponType(f) === 'floating') return 'floating';
  const c = txt(f, A.spreadConvention).toUpperCase();
  if (c === 'MS') return 'mid_swaps';
  if (c === 'UST' || c === 'BENCHMARK') return 'government';
  if (txt(f, P.spreadToMS) || txt(f, P.midSwapRate)) return 'mid_swaps';
  if (txt(f, P.spreadToBenchmark) || txt(f, A.benchmarkYield)) return 'government';
  return undefined;
}
/** Where each service field lives in the DTS. Fields with no DTS home are shown in the analytics panel only. */
export function fieldPaths(basis: SpreadBasis | undefined): Partial<Record<FieldName, string>> {
  return {
    settlement_date: P.settlementDate,
    first_coupon_date: A.firstCoupon,
    reoffer_yield: P.reofferYield,
    coupon: P.coupon,
    issue_price: P.issuePrice,
    gross_proceeds: A.gross,
    net_proceeds: A.net,
    ...(basis === 'floating' ? { reference_rate: A.refLevel, spread_bp: A.margin }
      : basis === 'mid_swaps' ? { reference_rate: P.midSwapRate, spread_bp: P.spreadToMS }
      : basis === 'government' ? { reference_rate: A.benchmarkYield, spread_bp: P.spreadToBenchmark } : {}),
  };
}

export interface RequestOptions { dealId: string; tranche: string; profile?: string | null; uuid?: string }
/**
 * One tranche → one request. Sends only what is recorded; null when there is no currency or profile override,
 * an unsupported coupon type or nothing to calculate from. The service chooses the profile from segment + currency.
 */
export function analyticsRequest(state: Pick<BdtState, 'f' | 'parties'>, o: RequestOptions): AnalyticsRequest | null {
  const f = state.f, profile = chooseProfile(o.profile), type = couponType(f);
  const currency = /^[A-Z]{3}$/.test(txt(f, P.currency).toUpperCase()) ? txt(f, P.currency).toUpperCase() : undefined;
  if (!type || (!profile && !currency)) return null;
  const segment = issuerSegment(state)?.segment, regCap = regulatoryCapitalInput(state), perpetual = isPerpetual(state);
  const basis = spreadBasis(f), paths = fieldPaths(basis);
  const known = {
    pricing_date: date(f, P.pricingDate),
    settlement_date: date(f, P.settlementDate),
    maturity_date: perpetual ? undefined : date(f, P.maturityDate),
    extended_maturity_date: date(f, EXTENDED_MATURITY_PATH),
    first_coupon_date: date(f, A.firstCoupon),
    face_amount: num(f, P.nominalAmount),
    fees_pct: num(f, A.fee),
    reference_rate: paths.reference_rate ? num(f, paths.reference_rate) : undefined,
    spread_bp: paths.spread_bp ? num(f, paths.spread_bp) : undefined,
    reoffer_yield: num(f, P.reofferYield),
    coupon: type === 'fixed' ? num(f, P.coupon) : undefined,
    issue_price: num(f, P.issuePrice),
  };
  const sent = Object.fromEntries(Object.entries(known).filter(([, v]) => v !== undefined));
  const priced = perpetual || !!regCap || ['maturity_date', 'reference_rate', 'spread_bp', 'reoffer_yield', 'coupon', 'issue_price'].some(k => k in sent);
  if (!priced) return null;
  const tn = txt(f, A.settlementBasis).match(/\bT\s*\+\s*(\d{1,2})\b/i);
  const overrides = {
    // The BDT DayCount code exactly as recorded: the service accepts them and rejects the ones it does not price.
    ...(txt(f, P.dayCount) ? { day_count: txt(f, P.dayCount) } : {}),
    ...(FREQ[txt(f, type === 'floating' ? A.floatFreq : P.couponFreq)] ? { frequency: FREQ[txt(f, type === 'floating' ? A.floatFreq : P.couponFreq)] } : {}),
    ...(tn ? { settlement_days: Number(tn[1]) } : {}),
  };
  return {
    request_id: `${o.dealId}-${o.tranche || 'A'}-${o.uuid ?? crypto.randomUUID()}`,
    ...(profile ? { profile_id: profile } : {}),
    ...(segment ? { issuer_segment: segment } : {}), ...(currency ? { currency } : {}),
    ...(segment === 'financials' ? { covered_bond: isCoveredBond(f) } : {}),
    ...(regCap ? { regulatory_capital: regCap } : {}),
    ...(perpetual ? { perpetual: true } : {}),
    coupon_type: type, ...(basis ? { spread_basis: basis } : {}),
    ...sent,
    ...(Object.keys(overrides).length ? { overrides } : {}),
    scenarios_bp: SCENARIOS_BP,
  } as AnalyticsRequest;
}
/** Identity of a request's inputs, ignoring its id: equal signatures need no second call. */
export const requestSignature = (r: AnalyticsRequest | null) => (r ? JSON.stringify({ ...r, request_id: '' }) : '');
