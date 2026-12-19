/**
 * Insurer regulatory capital (Solvency II / Solvency UK) inputs and display mapping for the Analytics Service
 * (contract 1.3.0). Pure. The service does every test; nothing here judges a tier. Restricted Tier 1 and bank
 * capital / MREL (AT1, bank Tier 2, senior non-preferred) are out of scope: no rules for them.
 */
import { issuerSegment } from '../issuerSegments';

export const REGIME_PATH = 'x:regulatoryRegime';
export const FIRST_CALL_PATH = 'x:firstCallDate';
export const FIRST_INCENTIVE_PATH = 'x:firstIncentiveDate';
/** Intended tier reuses the BDT "Regulatory capital label". */
export const TIER_PATH = 'IssuanceDataGroup/Product/StatusOfNote/AdditionalStatusOfNote';
export const REGIMES = ['EU_SOLVENCY_II', 'UK_SOLVENCY'] as const;
export type Regime = (typeof REGIMES)[number];
const TIER: Record<string, 'tier2' | 'tier3'> = { TIER2CAPITAL: 'tier2', TIER3CAPITAL: 'tier3' };

/** App envelope boxes (BDT 2.0 has no regime, first call or incentive date element), shown on financials deals. */
export const REG_CAP_FIELDS = [
  { sec: 'status', p: REGIME_PATH, l: 'Regulatory regime', t: 'sel', e: [...REGIMES], ext: 1, from: 1, req: 0 },
  { sec: 'red', p: FIRST_CALL_PATH, l: 'First call date', t: 'date', ext: 1, from: 1, req: 0 },
  { sec: 'red', p: FIRST_INCENTIVE_PATH, l: 'First incentive-to-redeem date', t: 'date', ext: 1, from: 1, req: 0 },
];
type State = { f: Record<string, unknown>; parties?: { Roles?: string[]; PartyType?: string }[] };
const txt = (f: Record<string, unknown>, p: string) => String(f[p] ?? '').trim();
const iso = (f: Record<string, unknown>, p: string) => (/^\d{4}-\d{2}-\d{2}$/.test(txt(f, p)) ? txt(f, p) : undefined);
export const showsRegCapFields = (state: State) =>
  issuerSegment(state)?.segment === 'financials' || REG_CAP_FIELDS.some(fd => txt(state.f, fd.p));

export interface RegulatoryCapitalInput { regime: Regime; tier: 'tier2' | 'tier3'; first_call_date?: string; first_incentive_date?: string }
/** Sent only on a financials tranche with both the regime and the intended tier (Tier 2 / Tier 3) set. */
export function regulatoryCapitalInput(state: State): RegulatoryCapitalInput | undefined {
  const regime = txt(state.f, REGIME_PATH) as Regime, tier = TIER[txt(state.f, TIER_PATH)];
  if (issuerSegment(state)?.segment !== 'financials' || !REGIMES.includes(regime) || !tier) return undefined;
  const call = iso(state.f, FIRST_CALL_PATH), incentive = iso(state.f, FIRST_INCENTIVE_PATH);
  return { regime, tier, ...(call ? { first_call_date: call } : {}), ...(incentive ? { first_incentive_date: incentive } : {}) };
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
  const confirm = list(rc.confirm_from_documents).map((x) => { const o = typeof x === 'string' ? { label: x } : obj(x); return { key: str(o.id ?? labelOf(o)), label: labelOf(o) }; }).filter(x => x.label);
  return { reference: str(rc.reference), automatic, confirm, note: str(rc.note) };
}

/** Deal-team ticks of the confirm-from-documents items, stored with the tranche: who and when. */
export type RegCapConfirmations = Record<string, { by: string; at: string }>;
export function toggleConfirmation(cur: RegCapConfirmations | undefined, key: string, by: string, at = new Date().toISOString()): RegCapConfirmations {
  const next = { ...(cur ?? {}) };
  if (next[key]) delete next[key]; else next[key] = { by, at };
  return next;
}
