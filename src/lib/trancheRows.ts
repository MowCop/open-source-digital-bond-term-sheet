import { type DealWorkspace, type Tranche, newTrancheId, usdEquivalent } from './dealWorkspace';
import { P, type BdtState } from './bdt-bridge';

/** Shared tranche row operations for Deal structure and the Deal term sheets table. */
const letter = (i: number) => String.fromCharCode(65 + i);
export const relabel = (d: DealWorkspace, tranches: Tranche[]): DealWorkspace => ({ ...d, tranches: tranches.map((t, i) => ({ ...t, label: letter(i) })) });
export const updateTranche = (d: DealWorkspace, i: number, p: Partial<Tranche>) => relabel(d, d.tranches.map((t, j) => (j === i ? { ...t, ...p } : t)));

/**
 * Keep a tranche's editable details and every BDT representation used by views,
 * XML and Standard Text in sync. Certainty metadata is deliberately unchanged.
 */
export function syncTrancheDetails(
  state: BdtState,
  ws: DealWorkspace,
  trancheId: string,
  details: Pick<Tranche, 'amount' | 'currency' | 'rateType'>,
): { state: BdtState; ws: DealWorkspace } {
  const index = ws.tranches.findIndex(t => t.id === trancheId);
  if (index < 0) return { state, ws };
  const amount = details.amount == null ? '' : String(details.amount);
  const interestType = details.rateType === 'floating' ? 'FLOATING' : details.rateType === 'zero' ? 'ZERO_COUPON' : 'FIXED';
  const tranches = ws.tranches.map((t, i) => {
    if (i !== index) return t;
    if (i === 0) return { ...t, ...details };
    const values: Record<string, unknown> = {
      ...t.values,
      [P.nominalAmount]: amount,
      [P.currency]: details.currency,
      [P.nominalCurrency]: details.currency,
      [P.interestType]: interestType,
    };
    if (P.totalAmount in values) values[P.totalAmount] = amount;
    return { ...t, ...details, values };
  });
  const nextWs = { ...ws, tranches };
  if (index !== 0) return { state, ws: nextWs };
  const f = {
    ...state.f,
    [P.nominalAmount]: amount,
    [P.currency]: details.currency,
    [P.nominalCurrency]: details.currency,
    [P.interestType]: interestType,
  };
  if (P.totalAmount in f) f[P.totalAmount] = amount;
  return { state: { ...state, f, template: details.rateType }, ws: nextWs };
}

export const moveTranche = (d: DealWorkspace, i: number, dir: -1 | 1) => { const a = [...d.tranches]; const j = i + dir; if (j < 0 || j >= a.length) return d; [a[i], a[j]] = [a[j], a[i]]; return relabel(d, a); };
export const removeTranche = (d: DealWorkspace, i: number) => d.tranches.length <= 1 ? d : relabel(d, d.tranches.filter((_, j) => j !== i));
export const addTranche = (d: DealWorkspace) => d.tranches.length >= 10 ? d : relabel(d, [...d.tranches, { id: newTrancheId(), label: '', rateType: d.tranches.at(-1)?.rateType ?? 'fixed', currency: d.tranches.at(-1)?.currency ?? '', amount: null, values: {} }]);
export const needsRemoveConfirm = (t: Tranche) => Object.keys(t.values).length > 0;
/** Live per-currency totals of entered amounts; unlike currencies are never summed. */
export function liveCurrencyTotals(d: DealWorkspace): Record<string, number> {
  const out: Record<string, number> = {};
  for (const t of d.tranches) if (t.currency && t.amount != null) out[t.currency] = (out[t.currency] ?? 0) + t.amount;
  return out;
}
/** Sum of known USD equivalents; tranches without an amount or rate are skipped, never guessed. */
export function allocatedUsd(d: DealWorkspace): number | null {
  const v = Object.values(usdEquivalent(d).perTranche).filter((x): x is number => x != null);
  return v.length ? v.reduce((a, b) => a + b, 0) : null;
}
