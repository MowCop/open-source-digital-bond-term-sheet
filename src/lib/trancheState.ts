import { P, type BdtState } from '@/lib/bdt-bridge';
import { INTEREST_TYPES, type DealWorkspace } from '@/lib/dealWorkspace';
import { metadataKey, transitionField } from '@/lib/fieldStatus';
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
  // Denominations are per tranche: Tranche A's amount type never stands alone on a tranche without a value.
  for (const d of ['SpecifiedDenomination', 'MinimumDenomination', 'IntegralMultiples']) {
    const path = `IssuanceDataGroup/Issuance/${d}/`;
    if (!f[path + 'Value']) delete f[path + 'AmountType'];
  }
  const fieldMeta = { ...main.fieldMeta };
  for (const k of Object.keys(fieldMeta)) if (scopeOf(k) === 'own') delete fieldMeta[k];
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
  f['IssuanceDataGroup/Product/InterestPayment/InterestType']=INTEREST_TYPES[t.rateType];
  return { ...main, f, fieldMeta, template: t.rateType };
}

/** IPT → guidance → spread set: the most advanced recorded spread indication wins. */
export const GUIDANCE_ORDER = [P.spreadSet, P.guidance, P.ipt] as const;

/**
 * Spread guidance shown for one tranche row; only that tranche's recorded
 * indications are included by trancheBdtState. Missing values stay blank.
 */
export function guidanceText(f: BdtState['f']): string {
  // Check for a recorded value without trimming the editor's trailing space.
  for (const p of GUIDANCE_ORDER) { const v = f[p]; if (v?.trim()) return v; }
  return '';
}

/** Edit the displayed indication without publishing it or changing other tranches. */
export function editStructureGuidance(main: BdtState, ws: DealWorkspace, index: number, value: string) {
  const tranche = ws.tranches[index];
  if (!tranche) return { state: main, ws };
  const projected = trancheBdtState(main, ws, index);
  const path = GUIDANCE_ORDER.find(p => projected.f[p]?.trim()) ?? P.ipt;
  const edited = transitionField(projected, path, value, '', 'Deal structure manual entry');
  const record = edited.fieldMeta?.[path];
  const state = {
    ...main,
    f: index === 0 ? edited.f : main.f,
    fieldMeta: { ...main.fieldMeta, ...(record ? { [metadataKey(path, index === 0 ? undefined : tranche.id)]: { ...record, status: 'expected' as const, latest: false } } : {}) },
  };
  const next = index === 0 ? ws : { ...ws, tranches: ws.tranches.map((t, i) => i === index ? { ...t, values: { ...t.values, [path]: value } } : t) };
  return { state, ws: next };
}
