/**
 * Later EDGAR tranches (B+) as reviewable proposals for the Deal term sheets table.
 * Pure: targets are matched by CUSIP, then maturity year + coupon type; anything
 * ambiguous is left for the user to pick — never matched by position.
 */
import type { EdgarMapping, EdgarPayload } from '@/lib/taxonomy/edgarCrosswalk';
import type { DealWorkspace, RateType, Tranche } from '@/lib/dealWorkspace';
import type { BdtState } from '@/lib/bdt-bridge';
import { scopeOf } from '@/lib/trancheFields';
import { syncTrancheDetails } from '@/lib/trancheRows';

export const AMOUNT_PATH = 'IssuanceDataGroup/Product/AggregateNominalAmount/Value';
export const CCY_PATHS = ['IssuanceDataGroup/Issuance/SpecifiedCurrency', 'IssuanceDataGroup/Product/AggregateNominalAmount/Currency'];
const MAT = 'IssuanceDataGroup/Product/Maturity/MaturityDate';
const RATE = 'IssuanceDataGroup/Product/InterestPayment/InterestType';

export interface EdgarTrancheItem { p: string; l: string; val: string; src: string }
export interface EdgarTrancheGroup { edgarIndex: number; title: string; cusip: string; maturityYear: number | null; rateType: RateType | null; items: EdgarTrancheItem[] }
export interface TrancheTarget { trancheId: string | null; by: 'cusip' | 'maturity+coupon' | null; note?: string }

const letter = (i: number) => String.fromCharCode(65 + i);
const normCusip = (c: unknown) => String(c ?? '').replace(/\s+/g, '').toUpperCase();
const yearOf = (v: unknown) => { const m = String(v ?? '').match(/^(\d{4})/); return m ? Number(m[1]) : null; };
export const rateOf = (c: unknown): RateType | null => {
  const s = String(c ?? '').toLowerCase();
  return s === 'fixed' ? 'fixed' : s === 'floating' ? 'floating' : s === 'zero_coupon' || s === 'zero' ? 'zero' : null;
};
const reviewable = (p: string) => p === AMOUNT_PATH || CCY_PATHS.includes(p) || ['own', 'copied'].includes(scopeOf(p) ?? '');

/** EDGAR tranches after the first, with their tranche-level proposals and EDGAR quotes. */
export function laterTrancheGroups(m: EdgarMapping, p: EdgarPayload, source: string): EdgarTrancheGroup[] {
  return (p.tranches ?? []).flatMap((t, i): EdgarTrancheGroup[] => {
    if (i === 0) return [];
    // A filing-wide fact about a per-tranche term (e.g. SEC registered) is offered on each later tranche, never copied from A.
    const own = m.proposals.filter(x => x.tranche === i && x.path && reviewable(x.path));
    if (!own.length) return [];
    const wide = m.proposals.filter(x => x.tranche == null && x.path && scopeOf(x.path) === 'own' && !own.some(o => o.path === x.path));
    const items = [...own, ...wide].map(x => ({
      p: x.path!, l: x.label, val: x.value,
      src: x.quote ? `${x.source ?? source} — “${x.quote}”` : `${x.source ?? source} (${x.kind}${x.flag ? `, ${x.flag}` : ''})`,
    }));
    return [{
      edgarIndex: i, title: `EDGAR tranche ${letter(i)}${t.tranche_label ? ` — ${t.tranche_label}` : ''}`,
      cusip: normCusip(t.cusip), maturityYear: t.maturity_year ?? yearOf(t.maturity_date), rateType: rateOf(t.coupon_type), items,
    }];
  });
}

/** CUSIP / maturity year / rate type of each deal tranche. Tranche A's CUSIP lives in the main identifiers list. */
function keys(ws: DealWorkspace, mainF: Record<string, unknown>, mainIds: { Type: string; Value: string }[]) {
  return ws.tranches.map((t, i) => ({
    id: t.id, index: i, rateType: t.rateType,
    cusip: normCusip(i === 0 ? mainIds.find(x => x.Type === 'CUSIP')?.Value : t.cusip),
    year: yearOf(i === 0 ? mainF[MAT] : t.values?.[MAT]),
  }));
}

/**
 * Targets for each group. Tranche A is fed by EDGAR tranche A through All fields, so it is never
 * a target here; a deal tranche claimed by two groups is left for the user to pick.
 */
export function matchTrancheTargets(groups: EdgarTrancheGroup[], ws: DealWorkspace, mainF: Record<string, unknown> = {}, mainIds: { Type: string; Value: string }[] = []): Record<number, TrancheTarget> {
  const k = keys(ws, mainF, mainIds);
  const out: Record<number, TrancheTarget> = {};
  for (const g of groups) {
    const byCusip = g.cusip ? k.filter(x => x.cusip === g.cusip) : [];
    if (byCusip.length === 1) {
      out[g.edgarIndex] = byCusip[0].index === 0
        ? { trancheId: null, by: null, note: 'Same CUSIP as Tranche A — pick the target tranche' }
        : { trancheId: byCusip[0].id, by: 'cusip' };
      continue;
    }
    const byShape = g.maturityYear != null && g.rateType ? k.filter(x => x.index > 0 && x.year === g.maturityYear && x.rateType === g.rateType) : [];
    out[g.edgarIndex] = byShape.length === 1 ? { trancheId: byShape[0].id, by: 'maturity+coupon' }
      : { trancheId: null, by: null, note: byShape.length > 1 ? 'Several tranches share this maturity year and coupon type — pick the target tranche' : 'No tranche matches by CUSIP or maturity year + coupon type — pick the target tranche' };
  }
  const claimed = new Map<string, number>();
  for (const t of Object.values(out)) if (t.trancheId) claimed.set(t.trancheId, (claimed.get(t.trancheId) ?? 0) + 1);
  for (const [i, t] of Object.entries(out)) if (t.trancheId && claimed.get(t.trancheId)! > 1) out[Number(i)] = { trancheId: null, by: null, note: 'Two EDGAR tranches match the same deal tranche — pick the target tranche' };
  return out;
}

export function currentTrancheValue(t: Tranche, p: string): string {
  if (p === AMOUNT_PATH) return t.amount == null ? '' : String(t.amount);
  if (CCY_PATHS.includes(p)) return t.currency ?? '';
  return String(t.values?.[p] ?? '');
}

/** Applies one accepted value to unsaved state; the user still saves. Records the EDGAR CUSIP on the tranche. */
export function applyTrancheValue(state: BdtState, ws: DealWorkspace, trancheId: string, item: EdgarTrancheItem, cusip?: string): { state: BdtState; ws: DealWorkspace } {
  let details: Pick<Tranche, 'amount' | 'currency' | 'rateType'> | null = null;
  const tranches = ws.tranches.map(t => {
    if (t.id !== trancheId) return t;
    const n: Tranche = { ...t, values: { ...t.values }, ...(cusip && !t.cusip ? { cusip } : {}) };
    if (item.p === AMOUNT_PATH) { const v = Number(item.val); n.amount = Number.isFinite(v) ? v : t.amount; }
    else if (CCY_PATHS.includes(item.p)) n.currency = item.val;
    else if (item.p === RATE) n.rateType = rateOf(item.val) ?? t.rateType;
    else n.values[item.p] = item.val;
    details = { amount: n.amount, currency: n.currency, rateType: n.rateType };
    return n;
  });
  return details ? syncTrancheDetails(state, { ...ws, tranches }, trancheId, details) : { state, ws };
}
