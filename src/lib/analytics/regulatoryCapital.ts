/**
 * Regulatory capital inputs and display mapping for the Analytics Service (contract 1.4.0).
 * Pure: the service does every eligibility test; nothing here judges a tier.
 */
import { issuerSegment } from '../issuerSegments';

export const REGIME_PATH = 'x:regulatoryRegime';
export const FIRST_CALL_PATH = 'x:firstCallDate';
export const FIRST_INCENTIVE_PATH = 'x:firstIncentiveDate';
export const TRIGGER_CET1_PATH = 'x:triggerCet1Pct';
export const ELIGIBLE_LIABILITIES_PATH = 'x:eligibleLiabilities';
export const PERPETUAL_PATH = 'IssuanceDataGroup/Product/Maturity/MaturityType';
/** The BDT label is reused for insurer/bank tiers; an envelope flag distinguishes eligible liabilities from other bail-in debt. */
export const TIER_PATH = 'IssuanceDataGroup/Product/StatusOfNote/AdditionalStatusOfNote';
export const REGIMES = ['EU_SOLVENCY_II', 'UK_SOLVENCY', 'EU_CRR', 'UK_CRR'] as const;
export type Regime = (typeof REGIMES)[number];
export type RegulatoryTier = 'tier2' | 'tier3' | 'at1' | 'bank_tier2' | 'eligible_liabilities';
export interface RegCapOption { value: string; label: string; regime: Regime; tier: RegulatoryTier; bdt: string }
export const REG_CAP_GROUPS: { label: string; options: RegCapOption[] }[] = [
  { label: 'Insurers', options: [
    { value: 'EU_SOLVENCY_II:tier2', label: 'Solvency II · Tier 2', regime: 'EU_SOLVENCY_II', tier: 'tier2', bdt: 'TIER2CAPITAL' },
    { value: 'EU_SOLVENCY_II:tier3', label: 'Solvency II · Tier 3', regime: 'EU_SOLVENCY_II', tier: 'tier3', bdt: 'TIER3CAPITAL' },
    { value: 'UK_SOLVENCY:tier2', label: 'Solvency UK · Tier 2', regime: 'UK_SOLVENCY', tier: 'tier2', bdt: 'TIER2CAPITAL' },
    { value: 'UK_SOLVENCY:tier3', label: 'Solvency UK · Tier 3', regime: 'UK_SOLVENCY', tier: 'tier3', bdt: 'TIER3CAPITAL' },
  ] },
  { label: 'Banks', options: [
    { value: 'EU_CRR:at1', label: 'CRR · AT1', regime: 'EU_CRR', tier: 'at1', bdt: 'TIER1CAPITAL' },
    { value: 'EU_CRR:bank_tier2', label: 'CRR · Tier 2', regime: 'EU_CRR', tier: 'bank_tier2', bdt: 'TIER2CAPITAL' },
    { value: 'EU_CRR:eligible_liabilities', label: 'CRR · Eligible liabilities', regime: 'EU_CRR', tier: 'eligible_liabilities', bdt: 'BAIL-IN' },
    { value: 'UK_CRR:at1', label: 'PRA Rulebook · AT1', regime: 'UK_CRR', tier: 'at1', bdt: 'TIER1CAPITAL' },
    { value: 'UK_CRR:bank_tier2', label: 'PRA Rulebook · Tier 2', regime: 'UK_CRR', tier: 'bank_tier2', bdt: 'TIER2CAPITAL' },
    { value: 'UK_CRR:eligible_liabilities', label: 'PRA Rulebook · Eligible liabilities', regime: 'UK_CRR', tier: 'eligible_liabilities', bdt: 'BAIL-IN' },
  ] },
];
export const REG_CAP_OPTIONS = REG_CAP_GROUPS.flatMap(g => g.options);

/** Deal-level (Tranche A) dates in All fields; every tranche edits its own regime/tier, call dates, AT1 trigger and perpetual in the Analytics panel. */
export const REG_CAP_FIELDS = [
  { sec: 'red', p: FIRST_CALL_PATH, l: 'First call date', t: 'date', ext: 1, from: 1, req: 0 },
  { sec: 'red', p: FIRST_INCENTIVE_PATH, l: 'First incentive-to-redeem date', t: 'date', ext: 1, from: 1, req: 0 },
];
type State = { f: Record<string, unknown>; parties?: { Roles?: string[]; PartyType?: string }[] };
const txt = (f: Record<string, unknown>, p: string) => String(f[p] ?? '').trim();
const iso = (f: Record<string, unknown>, p: string) => (/^\d{4}-\d{2}-\d{2}$/.test(txt(f, p)) ? txt(f, p) : undefined);
const num = (f: Record<string, unknown>, p: string) => {
  const s = txt(f, p).replace(/[,\s%]/g, '');
  if (!s) return undefined;
  const n = Number(s);
  return Number.isFinite(n) ? n : undefined;
};
export const isPerpetual = (state: State) => txt(state.f, PERPETUAL_PATH) === 'PERPETUAL';
export const showsRegCapFields = (state: State) =>
  issuerSegment(state)?.segment === 'financials' || !!txt(state.f, REGIME_PATH) || REG_CAP_FIELDS.some(fd => txt(state.f, fd.p));

/** Existing BDT labels remain compatible with the combined picker. */
export function regulatoryCapitalSelection(state: State): string {
  const regime = txt(state.f, REGIME_PATH), status = txt(state.f, TIER_PATH);
  const eligible = txt(state.f, ELIGIBLE_LIABILITIES_PATH) === 'true';
  const tier: RegulatoryTier | undefined = eligible && status === 'BAIL-IN' && ['EU_CRR', 'UK_CRR'].includes(regime) ? 'eligible_liabilities'
    : status === 'TIER1CAPITAL' && ['EU_CRR', 'UK_CRR'].includes(regime) ? 'at1'
    : status === 'TIER2CAPITAL' ? (['EU_CRR', 'UK_CRR'].includes(regime) ? 'bank_tier2' : 'tier2')
    : status === 'TIER3CAPITAL' && ['EU_SOLVENCY_II', 'UK_SOLVENCY'].includes(regime) ? 'tier3' : undefined;
  return REG_CAP_OPTIONS.find(o => o.regime === regime && o.tier === tier)?.value ?? '';
}

/** One picker updates the regime and the existing BDT label together; hidden AT1/eligible flags are cleared. */
export function regulatoryCapitalChanges(value: string): Record<string, string> {
  const option = REG_CAP_OPTIONS.find(o => o.value === value);
  return {
    [REGIME_PATH]: option?.regime ?? '',
    [TIER_PATH]: option?.bdt ?? '',
    [ELIGIBLE_LIABILITIES_PATH]: option?.tier === 'eligible_liabilities' ? 'true' : '',
    [TRIGGER_CET1_PATH]: '',
  };
}

export interface RegulatoryCapitalInput {
  regime: Regime;
  tier: RegulatoryTier;
  first_call_date?: string;
  first_incentive_date?: string;
  trigger_cet1_pct?: number;
}
/** Sent only on a financials tranche with a complete, compatible regime and intended tier. */
export function regulatoryCapitalInput(state: State): RegulatoryCapitalInput | undefined {
  const option = REG_CAP_OPTIONS.find(o => o.value === regulatoryCapitalSelection(state));
  if (issuerSegment(state)?.segment !== 'financials' || !option) return undefined;
  const call = iso(state.f, FIRST_CALL_PATH), incentive = iso(state.f, FIRST_INCENTIVE_PATH);
  const trigger = option.tier === 'at1' ? num(state.f, TRIGGER_CET1_PATH) : undefined;
  return {
    regime: option.regime, tier: option.tier,
    ...(call ? { first_call_date: call } : {}), ...(incentive ? { first_incentive_date: incentive } : {}),
    ...(trigger !== undefined ? { trigger_cet1_pct: trigger } : {}),
  };
}

/** The service's block, as returned. Items may be plain text or objects; shown as given. */
export interface RegulatoryCapitalResult { reference?: unknown; automatic?: unknown; confirm_from_documents?: unknown; note?: unknown }
export interface RegCapView { reference: string; automatic: { key: string; label: string; status: string }[]; confirm: { key: string; label: string }[]; note: string }
const str = (v: unknown) => (v == null ? '' : String(v));
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : v && typeof v === 'object' ? Object.entries(v as object).map(([id, x]) => (x && typeof x === 'object' ? { id, ...(x as object) } : { id, label: id, status: x })) : []);
const labelOf = (o: Record<string, unknown>) => str(o.label ?? o.message ?? o.text ?? o.description ?? o.name ?? o.id).replace(/_/g, ' ');
export function regCapView(rc: RegulatoryCapitalResult | null | undefined): RegCapView | null {
  if (!rc || typeof rc !== 'object') return null;
  const automatic = list(rc.automatic).map((x) => {
    const o = typeof x === 'string' ? { label: x } : obj(x);
    const status = typeof o.status === 'boolean' ? (o.status ? 'pass' : 'fail') : str(o.status ?? (typeof o.passed === 'boolean' ? (o.passed ? 'pass' : 'fail') : ''));
    return { key: str(o.id ?? labelOf(o)), label: labelOf(o), status: status.toLowerCase() };
  }).filter(x => x.label);
  // A plain string is its own key, exactly as the service sent it.
  const confirm = list(rc.confirm_from_documents).map((x) => { if (typeof x === 'string') return { key: x, label: x }; const o = obj(x); return { key: str(o.id ?? labelOf(o)), label: labelOf(o) }; }).filter(x => x.label);
  return { reference: str(rc.reference), automatic, confirm, note: str(rc.note) };
}

/** Amber statuses: a failed test and one the deal team must confirm. */
export const isAmberStatus = (status: string) => status === 'fail' || status === 'confirm';

/** Deal-team ticks of the confirm-from-documents items, saved the moment they are ticked: who and when. */
export type RegCapConfirmations = Record<string, { by: string; at: string }>;
export interface RegCapConfirmationRow { tranche_id: string; item: string; confirmed_by_name: string; confirmed_at: string }
/** Tranche A is always 'A'; later tranches use their own id, so ticks never move between tranches. */
export const regCapTrancheId = (trancheKey: string) => trancheKey || 'A';
export function confirmationsFor(rows: RegCapConfirmationRow[] | null | undefined, trancheKey: string): RegCapConfirmations {
  const id = regCapTrancheId(trancheKey);
  return Object.fromEntries((rows ?? []).filter(r => r.tranche_id === id).map(r => [r.item, { by: r.confirmed_by_name, at: r.confirmed_at }]));
}
