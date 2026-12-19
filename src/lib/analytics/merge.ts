import type { BdtState } from '../bdt-bridge';
import type { FieldMetadata, FieldRecord } from '../fieldStatus';
import { fieldPaths, spreadBasis } from './request';
import type { AnalyticsResult, AnalyticsStamp, FieldName } from './types';

export const CALC_SOURCE = 'IssuePort Analytics';
export type Overlay = Record<string, { kind: 'calculated' | 'disagree' | 'pending'; value?: string; note?: string; stamp?: AnalyticsStamp }>;
const show = (v: unknown) => (v == null ? '' : String(v));
const isCalc = (r?: FieldRecord) => !!r?.calc;
/** A value the banker or a document recorded. Calculated records never count as entered. */
const entered = (state: Pick<BdtState, 'f' | 'fieldMeta'>, p: string) => !!String(state.f[p] ?? '').trim();

/** How each mapped field should be shown for the latest result. Display only; never changes values. */
export function analyticsOverlay(state: Pick<BdtState, 'f' | 'fieldMeta'>, result: AnalyticsResult): Overlay {
  const out: Overlay = {};
  if (result.state === 'idle' || result.state === 'invalid' || result.state === 'no_profile') return out;
  const paths = fieldPaths(spreadBasis(state.f));
  for (const [name, p] of Object.entries(paths) as [FieldName, string][]) {
    const has = entered(state, p);
    if (result.state !== 'ok') { if (!has) out[p] = { kind: 'pending' }; continue; }
    const fd = result.response.fields[name];
    if (!fd || fd.status === 'not_applicable') continue;
    if (has) { if (fd.status === 'disagree') out[p] = { kind: 'disagree', value: show(fd.calculated_value), note: fd.note }; continue; }
    if (fd.status === 'pending') out[p] = { kind: 'pending', note: fd.note };
    else if (fd.source === 'calculated' && fd.value != null) out[p] = { kind: 'calculated', value: show(fd.value), note: fd.note, stamp: result.response.stamp };
  }
  return out;
}

/**
 * Holds calculated values beside their fields, never in `f`: an entered or document value is
 * never touched, a calculated record is replaced by each new answer and dropped when the service
 * no longer calculates it. While the service is unavailable the stored records are left alone.
 */
export function withCalculated<S extends Pick<BdtState, 'f' | 'fieldMeta'>>(state: S, result: AnalyticsResult, at = ''): S {
  if (result.state !== 'ok') return state;
  const overlay = analyticsOverlay(state, result), meta: FieldMetadata = { ...state.fieldMeta };
  let changed = false;
  for (const p of Object.values(fieldPaths(spreadBasis(state.f)))) {
    const o = overlay[p], cur = meta[p];
    if (o?.kind === 'calculated' && !entered(state, p) && (!cur || isCalc(cur) || cur.status !== 'set')) {
      if (isCalc(cur) && cur.suggestion === o.value && cur.stamp?.input_hash === o.stamp?.input_hash) continue;
      const id = o.stamp?.request_id;
      meta[p] = { status: 'expected', suggestion: o.value, why: o.note ?? '', source: id ? `${CALC_SOURCE} · ${id}` : CALC_SOURCE, by: '', at: at || result.at, calc: true, stamp: o.stamp };
      changed = true;
    } else if (isCalc(cur) && !(o?.kind === 'calculated')) { delete meta[p]; changed = true; }
  }
  return changed ? { ...state, fieldMeta: meta } : state;
}
