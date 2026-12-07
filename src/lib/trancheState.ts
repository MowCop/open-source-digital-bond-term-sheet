import { P, type BdtState } from '@/lib/bdt-bridge';
import type { DealWorkspace } from '@/lib/dealWorkspace';
import { metadataKey } from '@/lib/fieldStatus';
import { scopeOf } from '@/lib/trancheFields';

/** BDT state for one tranche: Tranche A = main state; others overlay their own/copied values. */
export function trancheBdtState(main: BdtState, ws: DealWorkspace | null, index: number): BdtState {
  const t = ws?.tranches[index];
  if (!t || index === 0) return main;
  const f: Record<string, string> = { ...main.f };
  for (const k of Object.keys(f)) if (scopeOf(k) === 'own') delete f[k];
  for (const [k, v] of Object.entries(t.values ?? {})) {
    if (scopeOf(k) === 'deal') continue;
    if (v == null || v === '') delete f[k]; else f[k] = String(v);
  }
  const fieldMeta = { ...main.fieldMeta };
  for (const k of Object.keys(f)) { const own = main.fieldMeta?.[metadataKey(k,t.id)]; if (own) fieldMeta[k] = own; else if (scopeOf(k) === 'own') delete fieldMeta[k]; }
  // A tranche export must never retain A's issuance total. Use its own nominal
  // amount, preserving that field's publication status on the projected alias.
  if (!main.fieldMeta && !(P.nominalAmount in (t.values ?? {}))) {
    f[P.nominalAmount] = t.amount == null ? '' : String(t.amount);
  }
  if (f[P.nominalAmount]) f[P.totalAmount] = f[P.nominalAmount];
  else delete f[P.totalAmount];
  delete fieldMeta[P.totalAmount];
  if (fieldMeta[P.nominalAmount]) fieldMeta[P.totalAmount] = fieldMeta[P.nominalAmount];
  if (!main.fieldMeta && !(P.currency in (t.values ?? {}))) f[P.currency] = t.currency;
  f[P.nominalCurrency] = f[P.currency] ?? '';
  delete fieldMeta[P.nominalCurrency];
  if (fieldMeta[P.currency]) fieldMeta[P.nominalCurrency] = fieldMeta[P.currency];
  f['IssuanceDataGroup/Product/InterestPayment/InterestType']=t.rateType==='floating'?'FLOATING':t.rateType==='zero'?'ZERO_COUPON':'FIXED';
  return { ...main, f, fieldMeta, template: t.rateType };
}

/** IPT → guidance → spread set: the most advanced recorded spread indication wins. */
export const GUIDANCE_ORDER = [P.spreadSet, P.guidance, P.ipt] as const;

/**
 * Spread guidance shown for one tranche row. A tranche's own recorded value wins;
 * otherwise the deal-wide IPT / guidance value (All fields) applies to every tranche.
 */
export function guidanceText(f: BdtState['f']): string {
  for (const p of GUIDANCE_ORDER) { const v = f[p]?.trim(); if (v) return v; }
  return '';
}
