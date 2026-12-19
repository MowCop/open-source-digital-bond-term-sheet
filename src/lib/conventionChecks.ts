// Floating-rate convention and ESG disclosure checks. Read-only over the BDT state;
// appended to unifiedChecks (src 'vdr'). See reference/deal-checker-capabilities.md.
import type { CheckItem } from './bdt-bridge';

type State = { f?: Record<string, unknown>; docs?: { DocumentName?: string }[] };
const P = 'IssuanceDataGroup/';
const get = (s: State, p: string) => String(s.f?.[P + p] ?? '').trim();

// VDR envelope boxes (not in BDT 2.0) shown in the Interest section when the deal is FLOATING.
export const REF_RATE_PATH = 'x:referenceRate';
export const MARGIN_PATH = 'x:floatingMargin';
/** Numeric level of the reference rate sent to the Analytics Service; which rate it is stays the banker's choice. */
export const REF_LEVEL_PATH = 'x:referenceRateLevel';
export const RATE_CURRENCY: Record<string, string[]> = {
  SOFR: ['USD'], ESTR: ['EUR'], EURIBOR: ['EUR'], SONIA: ['GBP'], SARON: ['CHF'],
  TONA: ['JPY'], TIBOR: ['JPY'], CORRA: ['CAD'], BBSW: ['AUD'], AONIA: ['AUD'],
};
export const FRN_FIELDS = [
  { sec: 'interest', p: REF_RATE_PATH, l: 'Reference rate', t: 'sel', e: [...Object.keys(RATE_CURRENCY), 'OTHER'], ext: 1, from: 1, req: 0, hint: 'Floating rate notes only. VDR field, not part of BDT 2.0.' },
  { sec: 'interest', p: REF_LEVEL_PATH, l: 'Reference rate level (%)', t: 'num', ext: 1, from: 1, req: 0 },
  { sec: 'interest', p: MARGIN_PATH, l: 'Margin (bp)', t: 'num', ext: 1, from: 1, req: 0, ph: '85', hint: 'Spread over the reference rate, in basis points.' },
];

const FRN_DAYCOUNT: Record<string, string[]> = {
  EUR: ['ACT/360'], USD: ['ACT/360'], CHF: ['ACT/360'], JPY: ['ACT/360', 'ACT/365F'],
  GBP: ['ACT/365F', 'ACT/365'], CAD: ['ACT/365F', 'ACT/365'], AUD: ['ACT/365F', 'ACT/365'],
};

export function floatingRateChecks(s: State): CheckItem[] {
  if (get(s, 'Product/InterestPayment/InterestType') !== 'FLOATING') return [];
  const out: CheckItem[] = [];
  const rate = String(s.f?.[REF_RATE_PATH] ?? '').trim().toUpperCase();
  const margin = String(s.f?.[MARGIN_PATH] ?? '').trim();
  const ccy0 = (get(s, 'Issuance/TotalAggregateAmount/Currency') || get(s, 'Product/AggregateNominalAmount/Currency')).toUpperCase();
  if (!rate) out.push({ l: 'warn', t: 'Floating rate note without a reference rate', d: 'Pick the reference rate (e.g. SOFR, €STR, SONIA) in the Interest section.' });
  else if (RATE_CURRENCY[rate] && ccy0) out.push(RATE_CURRENCY[rate].includes(ccy0)
    ? { l: 'pass', t: `Reference rate ${rate} suits ${ccy0}` }
    : { l: 'fail', t: `Reference rate ${rate} does not suit ${ccy0}`, d: `${rate} is a ${RATE_CURRENCY[rate].join('/')} rate.` });
  if (!margin) out.push({ l: 'warn', t: 'Floating rate note without a margin', d: 'Enter the spread over the reference rate in basis points.' });
  else if (!Number.isFinite(Number(margin))) out.push({ l: 'fail', t: 'Floating rate margin is not a number' });
  const ccy = get(s, 'Issuance/TotalAggregateAmount/Currency') || get(s, 'Product/AggregateNominalAmount/Currency');
  const dc = get(s, 'Product/DayCountFraction');
  const want = FRN_DAYCOUNT[ccy.toUpperCase()];
  if (dc && want) out.push(want.includes(dc)
    ? { l: 'pass', t: `Floating rate day count ${dc} matches ${ccy} money-market convention` }
    : { l: 'warn', t: `Floating rate day count ${dc} is unusual for ${ccy}`, d: `${ccy} FRNs normally accrue on ${want.join(' or ')}.` });
  const bdc = get(s, 'Product/BusinessDayConvention/BusinessDayAdjustment');
  if (bdc && bdc !== 'MODIFIED_FOLLOWING') out.push({ l: 'warn', t: `Floating rate note uses ${bdc} business day convention`, d: 'FRN interest periods are normally adjusted Modified Following.' });
  if (get(s, 'Product/BusinessDayConvention/InterestCalculationAdjustment') === 'UNADJUSTED')
    out.push({ l: 'warn', t: 'Floating rate interest periods are unadjusted', d: 'FRN accrual periods are normally adjusted to business days.' });
  const freq = get(s, 'Product/InterestPayment/FixedRatePayment/InterestPayments/InterestPaymentFrequency');
  if (['ANNUALLY', 'ATMATURITY', 'BIANNUALLY'].includes(freq))
    out.push({ l: 'warn', t: `Floating rate coupon frequency ${freq} is unusual`, d: 'FRNs normally pay quarterly or semi-annually, in line with the reference rate tenor.' });
  const isda = get(s, 'Product/InterestPayment/IsdaDetermination');
  if (!isda) out.push({ l: 'warn', t: 'Floating rate note without ISDA definitions', d: 'State the ISDA definitions (2021 recommended) so rate determination and fallbacks are clear.' });
  else if (isda === '2006') out.push({ l: 'warn', t: 'Floating rate note references the 2006 ISDA definitions', d: 'The 2021 ISDA Definitions carry the risk-free-rate fallbacks (SOFR, €STR, SONIA) now market standard.' });
  else out.push({ l: 'pass', t: `ISDA ${isda} definitions referenced` });
  const minR = get(s, 'Product/InterestPayment/MinimumRate'), maxR = get(s, 'Product/InterestPayment/MaximumRate');
  if (minR && maxR && Number(minR) > Number(maxR)) out.push({ l: 'fail', t: 'Minimum rate of interest exceeds the maximum rate', d: `Floor ${minR}% is above cap ${maxR}%.` });
  if (!minR) out.push({ l: 'warn', t: 'No minimum rate of interest on the floating rate note', d: 'Most FRNs carry a zero floor so the coupon cannot turn negative.' });
  if (get(s, 'Product/InterestPayment/FixedRatePayment/InterestRate'))
    out.push({ l: 'warn', t: 'Fixed coupon entered on a floating rate note', d: 'Clear the fixed coupon or change the interest type.' });
  return out;
}

const docNames = (s: State) => (s.docs ?? []).map(d => (d.DocumentName ?? '').toLowerCase());

export function esgChecks(s: State): CheckItem[] {
  const label = get(s, 'Product/ESGLabel');
  const docs = docNames(s);
  const has = (re: RegExp) => docs.some(n => re.test(n));
  if (!label) {
    return has(/green|social|sustainab/)
      ? [{ l: 'warn', t: 'ESG documents cited but no ESG label set', d: 'A green, social or sustainability document is on file; set the ESG label or remove the citation.' }]
      : [];
  }
  const out: CheckItem[] = [];
  const name = label.replace(/_/g, ' ').toLowerCase();
  out.push(has(/framework/)
    ? { l: 'pass', t: `${name} framework cited` }
    : { l: 'warn', t: `${name} bond without a cited framework`, d: 'ICMA Principles expect the issuer framework to be published and cited in the documentation list.' });
  out.push(has(/second.party|\bspo\b|opinion|external review|verification/)
    ? { l: 'pass', t: 'External review cited' }
    : { l: 'warn', t: `${name} bond without an external review`, d: 'ICMA Principles recommend a second party opinion or other external review.' });
  const stepUp = get(s, 'Product/InterestPayment/FixedRatePayment/StepUpStepDownMargin');
  if (label === 'SUSTAINABILITY_LINKED') {
    out.push(stepUp
      ? { l: 'pass', t: 'Sustainability-linked coupon step-up set' }
      : { l: 'fail', t: 'Sustainability-linked bond with no coupon step-up', d: 'SLB Principles require a financial characteristic (usually a step-up) tied to the KPI/SPT outcome.' });
  } else if (['GREEN', 'SOCIAL', 'SUSTAINABILITY'].includes(label)) {
    if (!has(/allocation|impact|report/)) out.push({ l: 'warn', t: `No allocation or impact reporting commitment cited for the ${name} bond`, d: 'Use-of-proceeds bonds commit to annual allocation and impact reporting.' });
  }
  return out;
}

/** CUSIP check digit (modulus 10 "double-add-double"). Pure; used by identifierChecks and EDGAR intake. */
export function validCUSIP(raw: string): boolean {
  const c = String(raw ?? '').replace(/\s+/g, '').toUpperCase();
  if (!/^[0-9A-Z*@#]{8}\d$/.test(c)) return false;
  let sum = 0;
  for (let i = 0; i < 8; i++) {
    const ch = c[i];
    let v = /\d/.test(ch) ? Number(ch) : /[A-Z]/.test(ch) ? ch.charCodeAt(0) - 55 : ch === '*' ? 36 : ch === '@' ? 37 : 38;
    if (i % 2 === 1) v *= 2;
    sum += Math.floor(v / 10) + (v % 10);
  }
  return (10 - (sum % 10)) % 10 === Number(c[8]);
}

/** Identifier check digits that the vendored validator does not cover (CUSIP). */
export function identifierChecks(s: { ids?: { Type?: string; Value?: string }[] }): CheckItem[] {
  return (s.ids ?? []).filter(i => i.Type === 'CUSIP' && String(i.Value ?? '').trim()).map(i => validCUSIP(String(i.Value))
    ? { l: 'pass' as const, t: `CUSIP ${i.Value} check digit valid` }
    : { l: 'fail' as const, t: `CUSIP ${i.Value} fails its check digit`, d: 'Check the nine-character CUSIP against the offering document.' });
}
