/**
 * EDGAR → ICMA BDT 2.0 crosswalk (reference/edgar-intake/edgar-bdt-crosswalk.md).
 * Pure: imports only the vendored dictionary. Produces proposals, gaps and open
 * questions — never writes a state. Codes come only from the code maps below and
 * are re-checked against the dictionary's enum lists before being proposed.
 */
import { FIELDS, E } from '../termsheet/fields.js';
import { ratingsLabel, roleLabel } from './labels';
import { mergeParties, pendingParties, type PartyRow } from './partyReview';

export const EDGAR_CROSSWALK_VERSION = 'edgar-bdt-1.0.3';

const I = 'IssuanceDataGroup/Issuance/';
const PR = 'IssuanceDataGroup/Product/';
const IP = PR + 'InterestPayment/';

export type ProposalKind = 'quote' | 'default' | 'derived';
export interface EdgarProposal {
  /** null = deal-wide; 0 = Tranche A, 1 = Tranche B … */
  tranche: number | null;
  path?: string;
  group?: 'parties' | 'ids' | 'ratings' | 'docs';
  label: string;
  value: string;
  payload?: unknown[];
  quote: string | null;
  kind: ProposalKind;
  flag?: string;
  /** parties only: EDGAR quotes keyed by evidence path (deal.bookrunners, deal.managers …) for section headers */
  quotes?: Record<string, string>;
  /** Source filing, including accession; set when several filings are merged for group review. */
  source?: string;
}
export interface EdgarItem { tranche: number | null; label: string; value: string; destination: string; quote: string | null; source?: string }
export interface EdgarGap { code: string; tranche: number | null; message: string }
export interface EdgarMapping {
  version: string;
  /** DTS execution stage number (4 = LAUNCH, 5 = PRICED). Never 7 (FINAL / Settled). */
  stage: 4 | 5;
  stageKey: 'LAUNCH' | 'PRICED';
  proposals: EdgarProposal[];
  noHome: EdgarItem[];
  gaps: EdgarGap[];
  openQuestions: EdgarItem[];
  warnings: string[];
}

type Obj = Record<string, any>;
export interface EdgarPayload {
  source?: string; extractor_version?: string | null;
  filing: { accession: string; form: string; filing_date: string; company?: string | null; cik?: string | null; ciks?: string[] | null; registration_no?: string | null; document_url?: string | null };
  verdict: { stage: 'preliminary' | 'final'; instrument_type?: string | null; [k: string]: unknown };
  deal?: Obj | null; tranches: Obj[]; evidence?: Record<string, unknown> | null;
}

const FIELD = new Map<string, any>((FIELDS as any[]).map(f => [f.p, f]));
// App envelope boxes for floating-rate notes (src/lib/conventionChecks.ts FRN_FIELDS); not BDT elements.
FIELD.set('x:referenceRate', { p: 'x:referenceRate', l: 'Reference rate', ext: 1 });
FIELD.set('x:floatingMargin', { p: 'x:floatingMargin', l: 'Margin (bp)', ext: 1 });
// Issuer segment (src/lib/issuerSegments.ts). US munis are not SEC-registered and are not on EDGAR (MSRB EMMA),
// so an EDGAR deal is tagged with one of the other five; nothing is inferred from the issuer's name.
export const EDGAR_SEGMENTS: Record<string, string> = { financials: 'FINANCIALS', corporates: 'CORPORATES', agency: 'AGENCIES', supranational: 'SUPRANATIONALS', sovereign: 'SOVEREIGNS' };
FIELD.set('x:issuerSegment', { p: 'x:issuerSegment', l: 'Issuer segment', ext: 1, e: Object.values(EDGAR_SEGMENTS) });
const enumOf = (p: string): string[] | null => { const f = FIELD.get(p); if (!f?.e) return null; return Array.isArray(f.e) ? f.e : (E as any)[f.e] ?? null; };
export const fieldLabel = (p: string) => FIELD.get(p)?.l ?? p;
export const knownPath = (p: string) => FIELD.has(p);

// ── code maps (crosswalk section "Code maps"); anything else is not guessed ──
const DAYCOUNT: [RegExp, string, boolean?][] = [
  [/^act(ual)?\s*\/\s*360$/i, 'ACT/360'], [/^act(ual)?\s*\/\s*365\s*\(?f(ixed)?\)?$/i, 'ACT/365F'],
  [/^act(ual)?\s*\/\s*act(ual)?\s*\(?icma\)?$/i, 'ICMA_ACT/ACT'], [/^30e\s*\/\s*360$/i, '30E/360'],
  [/^30\s*\/\s*360(\s*\(us.*\))?$/i, '30U/360', true],
];
const FREQ: [RegExp, string][] = [[/^semi[- ]?annual(ly)?$/i, 'SEMIANNUALLY'], [/^quarterly$/i, 'QUARTERLY'], [/^monthly$/i, 'MONTHLY'], [/^annual(ly)?$/i, 'ANNUALLY']];
const BENCH: [RegExp, string][] = [[/sofr/i, 'SOFR'], [/sonia/i, 'SONA'], [/euribor/i, 'EURI'], [/€str|\bestr\b/i, 'ESTR']];
const BDC: [RegExp, string][] = [[/^modified following/i, 'MODIFIED_FOLLOWING'], [/^(following|next business day)/i, 'FOLLOWING'], [/^preceding/i, 'PRECEDING']];
const AGENCY: [RegExp, string][] = [[/moody/i, 'MOODYS'], [/s\s*&\s*p|standard\s*&\s*poor/i, 'SNPG'], [/fitch/i, 'FITCH'], [/dbrs/i, 'DBRS']];
const OUTLOOK = ['STABLE', 'POSITIVE', 'NEGATIVE', 'DEVELOPING'];
const ROLE: [RegExp, string, string?][] = [
  [/passive.*\bbook[-\s]*(?:running|runner)\b/i, 'JOINT_BOOKRUNNER', 'passive'],
  [/\bsole\s+book[-\s]*(?:running|runner)\b/i, 'JOINT_BOOKRUNNER', 'sole'],
  [/\bbook[-\s]*(?:running|runner)\b/i, 'JOINT_BOOKRUNNER'],
  [/joint\s+lead\s+manager/i, 'JOINT_LEAD_MANAGER'], [/lead\s+manager/i, 'LEAD_MANAGER'],
  [/co-?manager/i, 'CO_MANAGER'], [/underwriter/i, 'UNDERWRITER'],
  [/purchasing\s+agent/i, 'PLACEMENT_AGENT', 'agent'], [/calculation\s+agent/i, 'CALCULATION_AGENT'],
  [/trustee/i, 'TRUSTEE'], [/stabili[sz]ing\s+manager/i, 'STABILISATION_MANAGER'],
  [/\bagent\b/i, 'PLACEMENT_AGENT', 'agent'],
];
const pick = <T>(list: [RegExp, T, ...unknown[]][], s: string) => list.find(([r]) => r.test(s.trim()));

/** DTS stage from the filing (user correction: a final 424B is PRICED; EDGAR never sets FINAL). */
export function edgarStage(form: string, stage: 'preliminary' | 'final'): { stage: 4 | 5; key: 'LAUNCH' | 'PRICED' } {
  return stage === 'preliminary' ? { stage: 4, key: 'LAUNCH' } : { stage: 5, key: 'PRICED' };
}

const str = (v: unknown) => (v == null ? '' : String(v).trim());
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? String(v) : typeof v === 'string' && v.trim() && Number.isFinite(Number(v)) ? String(Number(v)) : '');
const ccy = (v: unknown) => { const s = str(v).toUpperCase(); if (s === 'US$' || s === '$') return 'USD'; return /^[A-Z]{3}$/.test(s) ? s : ''; };
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

function monthsBetween(a: string, b: string) {
  const [y1, m1, d1] = a.split('-').map(Number); const [y2, m2, d2] = b.split('-').map(Number);
  return (y2 - y1) * 12 + (m2 - m1) + (d2 - d1) / 30;
}
const PERIOD: Record<string, number> = { ANNUALLY: 12, SEMIANNUALLY: 6, QUARTERLY: 3, MONTHLY: 1 };

export function mapEdgarRecord(p: EdgarPayload): EdgarMapping {
  const { stage, key } = edgarStage(p.filing.form, p.verdict.stage);
  const out: EdgarMapping = { version: EDGAR_CROSSWALK_VERSION, stage, stageKey: key, proposals: [], noHome: [], gaps: [], openQuestions: [], warnings: [] };
  const deal = p.deal ?? {};
  const ev = p.evidence ?? {};
  const quote = (k: string) => (typeof ev[k] === 'string' ? (ev[k] as string) : null);
  const gap = (code: string, tranche: number | null, message: string) => out.gaps.push({ code, tranche, message });
  const ask = (tranche: number | null, label: string, value: string, why: string, q: string | null = null) => out.openQuestions.push({ tranche, label, value, destination: why, quote: q });
  const home = (tranche: number | null, label: string, value: string, destination: string, q: string | null) => out.noHome.push({ tranche, label, value, destination, quote: q });
  const add = (tranche: number | null, path: string, value: string, q: string | null, kind: ProposalKind = q ? 'quote' : 'derived', flag?: string) => {
    if (!value) return;
    if (!knownPath(path)) throw new Error(`Crosswalk path not in dictionary: ${path}`);
    const allowed = enumOf(path);
    if (allowed && !allowed.includes(value)) { ask(tranche, fieldLabel(path), value, `not a valid code for ${fieldLabel(path)}`, q); return; }
    out.proposals.push({ tranche, path, label: fieldLabel(path), value, quote: q, kind, flag });
  };
  const addGroup = (tranche: number | null, group: EdgarProposal['group'] & string, label: string, value: string, payload: unknown[], q: string | null, kind: ProposalKind, flag?: string) =>
    out.proposals.push({ tranche, group, label, value, payload, quote: q, kind, flag });

  // ── deal-level ──
  const parties: any[] = [];
  const party = (name: string, role: string, type = '') => {
    if (!name) return;
    const ex = parties.find(x => x.PartyName.toLowerCase() === name.toLowerCase());
    if (ex) { if (!ex.Roles.includes(role)) ex.Roles.push(role); return; }
    parties.push({ PartyName: name, LEIIdentifier: '', BICIdentifier: '', CountryOfIncorporation: '', PartyType: type, Roles: [role], Ratings: [] });
  };
  party(str(deal.issuer) || str(p.filing.company), 'ISSUER');
  const segIn = str(deal.issuer_segment), seg = EDGAR_SEGMENTS[segIn.toLowerCase()] ?? Object.values(EDGAR_SEGMENTS).find(c => c === segIn.toUpperCase());
  if (seg) add(null, 'x:issuerSegment', seg, quote('deal.issuer_segment'), 'derived');
  else ask(null, 'Issuer segment', segIn || '(not stated)', /^(ssa|agencies_and_supranationals)$/i.test(segIn) ? 'choose Agencies or Supranationals: the combined value is no longer used' : 'choose Financials, Corporates, Agencies, Supranationals or Sovereigns (US munis file on EMMA, not EDGAR)', quote('deal.issuer_segment'));
  if (str(deal.guarantor)) {
    party(str(deal.guarantor), 'GUARANTOR');
    gap('parent_guarantee', null, `Guarantor ${str(deal.guarantor)}: BDT GuaranteeType has no parent-company guarantee code, so it is left empty; the GUARANTOR party row is kept.`);
  }
  const managers: { name: string; role: string }[] = Array.isArray(deal.managers) && deal.managers.length
    ? deal.managers.map((m: any) => ({ name: str(m?.name), role: str(m?.role) })).filter((m: any) => m.name)
    : [...(deal.bookrunners ?? []).map((n: unknown) => ({ name: str(n), role: 'Joint Book-Running Manager' })), ...(deal.co_managers ?? []).map((n: unknown) => ({ name: str(n), role: 'Co-Manager' }))].filter(m => m.name);
  const soleNames = new Set<string>();
  let agentFlag = false;
  for (const m of managers) {
    const hit = pick(ROLE, m.role);
    if (!hit) { ask(null, `Role of ${m.name}`, m.role || '(not stated)', 'no PartyRoleType mapping'); continue; }
    const [, code, why] = hit as [RegExp, string, string?];
    party(m.name, code, 'FINANCIALINSTITUTION');
    if (why === 'passive') { gap('passive_bookrunner', null, `${m.name} is a Passive Joint Book-Running Manager: "passive" has no code (proposed JOINT_BOOKRUNNER).`); home(null, 'Passive bookrunner', `${m.name}: Passive Joint Book-Running Manager`, 'x:notes → AdditionalIssuanceInformation', null); }
    if (why === 'sole') soleNames.add(m.name);
    if (why === 'agent') agentFlag = true;
  }
  const bookrunners = parties.filter(x => x.Roles.includes('JOINT_BOOKRUNNER'));
  if (bookrunners.length === 1) soleNames.add(bookrunners[0].PartyName);
  for (const name of soleNames) home(null, 'Sole bookrunner', name, 'x:notes → AdditionalIssuanceInformation', quote('deal.managers') ?? quote('deal.bookrunners'));
  if (agentFlag) gap('mtn_agent', null, 'MTN / purchasing agents: no exact PartyRoleType (proposed PLACEMENT_AGENT).');
  if (parties.length) {
    const partyQuotes = Object.fromEntries(Object.entries(ev).filter(([k, v]) => /^deal\.(issuer|guarantor|managers|bookrunners|co_managers|lead_managers|joint_lead_managers|global_coordinators|underwriters|trustee|agents|calculation_agent)$/.test(k) && typeof v === 'string')) as Record<string, string>;
    addGroup(null, 'parties', 'Parties list', parties.map(x => `${x.PartyName} (${x.Roles.map(roleLabel).join(', ')})`).join('; '), parties, quote('deal.managers'), quote('deal.managers') ? 'quote' : 'derived', agentFlag ? 'role needs a person' : undefined);
    out.proposals[out.proposals.length - 1].quotes = partyQuotes;
  }

  const settle = str(deal.settlement_date);
  add(null, I + 'PricingDate', str(deal.pricing_date), quote('deal.pricing_date'));
  add(null, I + 'SettlementDate', settle, quote('deal.settlement_date'));
  add(null, I + 'IssueDate', settle, quote('deal.settlement_date'));
  if (str(deal.settlement_cycle)) { add(null, 'x:settlementBasis', str(deal.settlement_cycle), quote('deal.settlement_cycle')); home(null, 'Settlement cycle', str(deal.settlement_cycle), 'x:settlementBasis', quote('deal.settlement_cycle')); }
  const listing = str(deal.listing);
  if (listing) {
    if (/^(none|not listed|no listing)/i.test(listing)) add(null, I + 'Listing/Listed', 'false', quote('deal.listing'));
    else { add(null, I + 'Listing/Listed', 'true', quote('deal.listing')); gap('listing_venue', null, `Listing venue "${listing}" needs a person to choose ListingVenue/Market.`); }
  }
  const law = str(deal.governing_law);
  if (law) {
    gap('governing_law', null, `Governing law "${law}": GoverningLaw/CountryCode would lose the state (e.g. New York → US). Not proposed.`);
    ask(null, 'Governing law', law, 'needs a person (gap: governing law)', quote('deal.governing_law'));
  }
  const ratings = Array.isArray(deal.ratings) ? deal.ratings : [];
  const rRows: any[] = [];
  for (const r of ratings) {
    const ag = pick(AGENCY, str(r?.agency));
    if (!ag) { ask(null, 'Rating agency', str(r?.agency), 'no RatingAgency code'); continue; }
    const o = str(r?.outlook).toUpperCase();
    rRows.push({ RatingAgency: ag[1], RatingValue: str(r?.rating ?? r?.value), RatingOutlook: OUTLOOK.includes(o) ? o : '' });
  }
  if (rRows.length) addGroup(null, 'ratings', 'Ratings list', ratingsLabel(rRows), rRows, quote('deal.ratings'), quote('deal.ratings') ? 'quote' : 'derived');
  const doc = { DocumentName: `${p.filing.form} (EDGAR ${p.filing.accession})`, DocumentDate: p.filing.filing_date, DocumentLink: str(p.filing.document_url), DocumentVersion: '' };
  addGroup(null, 'docs', 'Documentation', doc.DocumentName, [doc], null, 'derived');
  add(null, I + 'Programme/ProgrammeIdentifier', str(p.filing.registration_no), null, 'derived');

  // ── EDGAR defaults ──
  add(null, I + 'SellingRestrictions/SEC_Registered', 'true', null, 'default');
  add(null, I + 'SellingRestrictions/TEFRA/TefraCode', 'TEFRA_NA', null, 'default');
  add(null, I + 'SellingRestrictions/REGS/RegSCode', 'REGS_NA', null, 'default');
  if (/\bDTC\b|Depository Trust/i.test(JSON.stringify([deal, p.tranches, ev]))) add(null, I + 'SecuritiesClearingSystem/Code', 'THE_DEPOSITORY_TRUST_COMPANY', null, 'default');
  if (managers.length >= 2 && !agentFlag) add(null, I + 'MethodOfDistribution/DistributionMethod', 'SYNDICATED', null, 'default');
  else if (managers.length) gap('distribution_method', null, 'One manager or agent: distribution method needs a person.');
  const titles = p.tranches.map(t => str(t.tranche_label)).join(' ');
  add(null, I + 'IssuanceType', /medium-term notes|\bseries\b/i.test(titles) ? 'PROGRAMME_NOTE' : 'STANDALONE', null, 'default');
  add(null, 'DocumentInformation/DocumentStatus', 'PENDING', null, 'default');

  // ── tranches ──
  p.tranches.forEach((t, i) => {
    const q = (k: string) => quote(`tranches[${i}].${k}`);
    const T = i;
    for (const w of [...(t.checks?.errors ?? []), ...(t.checks?.warnings ?? [])]) out.warnings.push(`Tranche ${String.fromCharCode(65 + i)}: ${str(w)}`);
    for (const f of t.checks?.open_fields ?? []) ask(T, str(f), '', 'extractor marked it open');
    add(T, PR + 'SecurityLongName', str(t.tranche_label), q('tranche_label'));
    const c = ccy(t.currency);
    if (str(t.currency) && !c) ask(T, 'Currency', str(t.currency), 'not an ISO 4217 code', q('currency'));
    add(T, I + 'SpecifiedCurrency', c, q('currency'));
    add(T, PR + 'AggregateNominalAmount/Currency', c, q('currency'));
    const amt = num(t.principal_amount);
    if (amt && p.verdict.stage === 'final') {
      add(T, I + 'TotalAggregateAmount/Value', amt, q('principal_amount'));
      add(T, I + 'TotalAggregateAmount/AmountType', 'NOMINAL', null, 'derived');
      add(T, PR + 'AggregateNominalAmount/Value', amt, q('principal_amount'));
      add(T, PR + 'AggregateNominalAmount/AmountType', 'NOMINAL', null, 'derived');
    } else if (amt) ask(T, 'Total aggregate amount', amt, 'size is proposed from the final filing only', q('principal_amount'));
    if (str(t.upsize_option)) home(T, 'Upsize option', str(t.upsize_option), 'x:notes → AdditionalIssuanceInformation', q('upsize_option'));
    if (str(t.commission)) add(T, 'x:mgmtFee', str(t.commission), q('commission'));
    const den = num(t.min_denomination);
    if (den) {
      add(T, I + 'SpecifiedDenomination/Value', den, q('min_denomination')); add(T, I + 'SpecifiedDenomination/AmountType', 'NOMINAL', null, 'derived');
      add(T, I + 'MinimumDenomination/Value', den, q('min_denomination')); add(T, I + 'MinimumDenomination/AmountType', 'NOMINAL', null, 'derived');
    }
    const inc = num(t.denomination_increment);
    if (inc) { add(T, I + 'IntegralMultiples/Value', inc, q('denomination_increment')); add(T, I + 'IntegralMultiples/AmountType', 'NOMINAL', null, 'derived'); }
    const ids: { Type: string; Value: string }[] = [];
    const cusip = str(t.cusip).replace(/\s+/g, '').toUpperCase();
    if (cusip) ids.push({ Type: 'CUSIP', Value: cusip });
    const isin = str(t.isin).replace(/\s+/g, '').toUpperCase();
    if (isin) ids.push({ Type: 'ISIN', Value: isin });
    if (ids.length) addGroup(T, 'ids', 'Security identifiers list', ids.map(x => `${x.Type} ${x.Value}${x.Type === 'ISIN' && t.isin_source === 'derived_from_cusip' ? ' (derived from CUSIP)' : ''}`).join(', '), ids, q('cusip') ?? q('isin'), q('cusip') || q('isin') ? 'quote' : 'derived');
    const px = num(t.issue_price_pct);
    if (px) { add(T, I + 'IssuePrice/Value', px, q('issue_price_pct')); add(T, I + 'IssuePrice/PriceType', 'PERCENT', null, 'derived'); add(T, I + 'ReofferPrice/Value', px, q('issue_price_pct')); }
    const y = num(t.reoffer_yield_pct);
    if (y) { add(T, I + 'ReofferYield/Value', y, q('reoffer_yield_pct')); add(T, I + 'IndicationOfYield/Value', y, q('reoffer_yield_pct')); }
    const bench = str(t.benchmark);
    if (bench) {
      add(T, I + 'Benchmark/Ticker/Ticker', bench, q('benchmark'));
      const rate = bench.match(/(\d+(?:\.\d+)?)\s*%/); if (rate) add(T, I + 'Benchmark/InterestRate', String(Number(rate[1])), q('benchmark'), 'derived');
      const due = bench.match(/due\s+([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})/);
      const mi = due ? MONTHS.indexOf(due[1].toLowerCase()) : -1;
      if (due && mi >= 0) add(T, I + 'Benchmark/Maturity/MaturityDate', `${due[3]}-${String(mi + 1).padStart(2, '0')}-${due[2].padStart(2, '0')}`, q('benchmark'), 'derived');
      if (/\bUST\b|treasury/i.test(bench)) add(T, 'x:spreadConvention', 'UST', null, 'derived');
      else if (/mid.?swap/i.test(bench)) add(T, 'x:spreadConvention', 'MS', null, 'derived');
    }
    const spr = num(t.spread_to_benchmark_bps);
    if (spr) { add(T, I + 'ReofferSpreadToBenchmark/Value', spr, q('spread_to_benchmark_bps')); add(T, I + 'ReofferSpreadToBenchmark/PriceType', 'BASIS_POINT', null, 'derived'); }

    const ct = str(t.coupon_type).toLowerCase();
    const it = ({ fixed: 'FIXED', floating: 'FLOATING', zero_coupon: 'ZERO_COUPON' } as Record<string, string>)[ct];
    if (it) add(T, IP + 'InterestType', it, q('coupon_type'));
    else if (ct === 'fixed_to_floating') { gap('fixed_to_floating', T, 'Fixed-to-floating notes: InterestType has no fixed-to-floating code. Not proposed.'); ask(T, 'Interest type', 'fixed_to_floating', 'needs a person (gap: fixed-to-floating)', q('coupon_type')); }
    else if (ct) ask(T, 'Interest type', ct, 'no InterestType mapping', q('coupon_type'));
    const leg = it === 'FLOATING' ? 'FloatingRatePayment/' : 'FixedRatePayment/';
    if (it === 'FIXED') add(T, IP + 'FixedRatePayment/InterestRate', num(t.coupon_rate), q('coupon_rate'));
    if (it === 'FLOATING') {
      const idx = str(t.floating_index);
      const b = idx ? pick(BENCH, idx) : undefined;
      if (idx && !b) ask(T, 'Reference rate', idx, 'no BenchmarkCode mapping', q('floating_index'));
      if (b) {
        add(T, IP + 'FloatingRatePayment/Benchmark/BenchmarkCode', b[1], q('floating_index'));
        add(T, IP + 'FloatingRatePayment/Benchmark/BenchmarkName', idx, q('floating_index'));
        const envRate = ({ SOFR: 'SOFR', SONA: 'SONIA', EURI: 'EURIBOR', ESTR: 'ESTR' } as Record<string, string>)[b[1]];
        add(T, 'x:referenceRate', envRate, q('floating_index'), 'derived');
        if (/sofr index/i.test(idx)) add(T, IP + 'FloatingRatePayment/DeterminationMethod', 'INDEX', q('floating_index'));
        else gap('floating_determination', T, `Floating-rate determination for "${idx}" is unclear; DeterminationMethod left empty.`);
      }
      const m = num(t.floating_margin_bps);
      if (m) { add(T, IP + 'FloatingRatePayment/Spread/Value', m, q('floating_margin_bps')); add(T, IP + 'FloatingRatePayment/Spread/PriceType', 'BASIS_POINT', null, 'derived'); add(T, 'x:floatingMargin', m, q('floating_margin_bps'), 'derived'); }
    }
    add(T, IP + 'MinimumRate', num(t.rate_floor_pct), q('rate_floor_pct'));
    const fq = str(t.interest_frequency) ? pick(FREQ, str(t.interest_frequency)) : undefined;
    if (str(t.interest_frequency) && !fq) ask(T, 'Interest frequency', str(t.interest_frequency), 'no Frequency mapping', q('interest_frequency'));
    if (fq && it) add(T, IP + leg + 'InterestPayments/InterestPaymentFrequency', fq[1], q('interest_frequency'));
    const first = str(t.first_coupon_date);
    if (first && it) add(T, IP + leg + 'InterestPayments/FirstPayment/PaymentDate', first, q('first_coupon_date'));
    if (settle && it) add(T, IP + leg + 'InterestCommencementDate', settle, quote('deal.settlement_date'), 'derived');
    if (it === 'FIXED' && first && fq) {
      const step = PERIOD[fq[1]];
      if (settle) {
        const gapM = monthsBetween(settle, first);
        if (gapM > step + 0.5) add(T, IP + 'FixedRatePayment/InterestPayments/FirstPayment/BrokenDateProvision/BrokenDateType', 'LONG', null, 'derived');
        else if (gapM < step - 0.5) add(T, IP + 'FixedRatePayment/InterestPayments/FirstPayment/BrokenDateProvision/BrokenDateType', 'SHORT', null, 'derived');
      }
      const fm = Number(first.slice(5, 7));
      const months = Array.from({ length: 12 / step }, (_, k) => ((fm - 1 + k * step) % 12) + 1).sort((a, b) => a - b);
      add(T, IP + 'FixedRatePayment/InterestPayments/PayableDate/Day', String(Number(first.slice(8, 10))), null, 'derived');
      add(T, IP + 'FixedRatePayment/InterestPayments/PayableDate/Month', String(months[0]), null, 'derived', months.length > 1 ? `payable months ${months.join(', ')}` : undefined);
    }
    const dc = str(t.day_count);
    if (dc) {
      const d = pick(DAYCOUNT, dc) as [RegExp, string, boolean?] | undefined;
      if (!d) ask(T, 'Day count fraction', dc, 'no DayCount mapping', q('day_count'));
      else { add(T, PR + 'DayCountFraction', d[1], q('day_count'), 'quote', d[2] ? 'US 30/360 variant assumed' : undefined); if (d[2]) gap('us_30_360', T, `"${dc}": the 30/360 variant is not stated; 30U/360 proposed and flagged.`); }
    }
    const bdc = str(t.business_day_convention);
    if (bdc) { const b = pick(BDC, bdc); if (b) add(T, PR + 'BusinessDayConvention/BusinessDayAdjustment', b[1], q('business_day_convention')); else ask(T, 'Business day convention', bdc, 'needs a person', q('business_day_convention')); }
    const mat = str(t.maturity_date);
    if (mat) {
      add(T, PR + 'Maturity/MaturityDate', mat, q('maturity_date')); add(T, PR + 'Maturity/MaturityType', 'FIXED', null, 'derived');
      add(T, I + 'Redemption/FinalRedemptionDate', mat, q('maturity_date')); add(T, I + 'Redemption/FinalRedemptionPercentage', '100', null, 'derived');
    }
    const rk = str(t.ranking).toLowerCase();
    if (!rk) gap('ranking_not_stated', T, 'Ranking not stated in the filing; Status of the Notes needs a person.');
    else {
      if (/\bsenior\b/.test(rk)) add(T, PR + 'StatusOfNote/Seniority', 'SENIOR', q('ranking')); else if (/junior/.test(rk)) add(T, PR + 'StatusOfNote/Seniority', 'JUNIOR', q('ranking'));
      if (/unsubordinated/.test(rk)) add(T, PR + 'StatusOfNote/Subordinated', 'UNSUBORDINATED', q('ranking')); else if (/subordinated/.test(rk)) add(T, PR + 'StatusOfNote/Subordinated', 'SUBORDINATED', q('ranking'));
      if (/unsecured/.test(rk)) add(T, PR + 'StatusOfNote/Secured', 'UNSECURED', q('ranking')); else if (/\bsecured/.test(rk)) add(T, PR + 'StatusOfNote/Secured', 'SECURED', q('ranking'));
      if (!/senior|junior/.test(rk) || !/subordinated/.test(rk) || !/secured/.test(rk)) gap('ranking_partial', T, `Ranking "${t.ranking}" does not state every part of Status of the Notes; the missing parts need a person.`);
    }
    if (t.bail_in === true) add(T, PR + 'StatusOfNote/AdditionalStatusOfNote', 'BAIL-IN', q('bail_in'));
    const call = str(t.optional_redemption);
    if (/^(none|no|not applicable|n\/a)$/i.test(call)) add(T, PR + 'Optionality', 'NOT_APPLICABLE', q('optional_redemption'));
    else if (call) {
      add(T, PR + 'Optionality', 'CALL', q('optional_redemption'));
      add(T, I + 'Redemption/RedemptionType', 'ISSUER_CALL', q('optional_redemption'));
      home(T, 'Call schedule detail', call, 'x:notes → AdditionalIssuanceInformation', q('optional_redemption'));
    }
    const coc = str(t.change_of_control);
    if (coc && !/^(none|no)$/i.test(coc)) {
      if (call && !/^(none|no|not applicable|n\/a)$/i.test(call)) gap('change_of_control', T, 'Change-of-control put stated alongside a call: the BDT field holds one RedemptionType; CHANGE_OF_CONTROL_PUT_EVENT needs a person.');
      else add(T, I + 'Redemption/RedemptionType', 'CHANGE_OF_CONTROL_PUT_EVENT', q('change_of_control'));
    }
  });
  // No-home terms travel as text in x:notes (mirrored into AdditionalIssuanceInformation by refreshAuto).
  const notes = out.noHome.filter(n => n.destination.startsWith('x:notes'));
  if (notes.length) add(0, 'x:notes', `EDGAR ${p.filing.form} ${p.filing.accession}: ` + notes.map(n => `${n.tranche == null ? '' : `Tranche ${String.fromCharCode(65 + n.tranche)} `}${n.label}: ${n.value}`).join('; '), null, 'derived');
  return out;
}

export interface FillProposal { kind: 'field' | 'group'; p?: string; g?: string; l: string; val: string; cur: string; src: string; payload?: unknown;
  /** parties only: proposed rows still to review (Accept / Ignore per row), merged into the current list on accept */
  rows?: PartyRow[]; quotes?: Record<string, string> }
/** Proposals for the existing Fill review panel (deal-wide + Tranche A); later tranches stay separate. */
export function fillProposals(m: EdgarMapping, source: string, current: { f: Record<string, unknown> } & Record<string, unknown>): FillProposal[] {
  return m.proposals.filter(x => x.tranche == null || x.tranche === 0).flatMap((x): FillProposal[] => {
    const proposalSource = x.source ?? source;
    const src = x.quote ? `${proposalSource} — “${x.quote}”` : `${proposalSource} (${x.kind}${x.flag ? `, ${x.flag}` : ''})`;
    if (x.group) {
      const cur = (current[x.group] as unknown[]) ?? [];
      const merged = x.group === 'docs' || x.group === 'parties' ? mergeRows(cur as any[], x.payload as any[], x.group) : x.payload;
      if (JSON.stringify(merged) === JSON.stringify(cur)) return [];
      const extra = x.group === 'parties' ? { rows: pendingParties(cur as PartyRow[], x.payload as PartyRow[]), quotes: x.quotes ?? {} } : {};
      return [{ kind: 'group', g: x.group, l: x.label, val: x.value, cur: `${cur.length} entries`, payload: merged, src, ...extra }];
    }
    const cur = String(current.f?.[x.path!] ?? '');
    return cur.trim() === x.value ? [] : [{ kind: 'field', p: x.path!, l: x.label, val: x.value, cur, src }];
  });
}
function mergeRows(cur: any[], add: any[], g: string) {
  if (g === 'parties') return mergeParties(cur, add);
  const keyOf = (r: any) => (g === 'docs' ? r.DocumentName : String(r.PartyName).toLowerCase());
  const out = cur.map(r => ({ ...r }));
  for (const r of add) {
    const ex = out.find(x => keyOf(x) === keyOf(r));
    if (!ex) out.push(r);
    else if (g === 'parties') ex.Roles = [...new Set([...(ex.Roles ?? []), ...r.Roles])];
  }
  return out;
}

/** Deal lifecycle stage for an EDGAR filing stage: LAUNCH → Launched, PRICED → Priced. Never Settled. */
export function edgarDealStage(stage: 4 | 5): 'Launched' | 'Priced' {
  return stage === 5 ? 'Priced' : 'Launched';
}
