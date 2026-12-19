import { useEffect, useSyncExternalStore } from 'react';
import type { BdtState } from '@/lib/bdt-bridge';
import type { DealWorkspace } from '@/lib/dealWorkspace';
import { trancheBdtState } from '@/lib/trancheState';
import { analyticsRequest, getAnalytics, requestAnalytics, setAnalyticsTransport, subscribeAnalytics, type AnalyticsResult } from '@/lib/analytics';
import { adapterTransport } from '@/lib/analytics/transport';

let wired = false;
const wire = () => { if (!wired) { setAnalyticsTransport(adapterTransport); wired = true; } };
/** Store key for a tranche: '' for Tranche A, the tranche id for the others. */
export const trancheKey = (ws: DealWorkspace | null, i: number) => (i === 0 ? '' : ws?.tranches[i]?.id ?? String(i));
const idPart = (s: string) => s.replace(/[^A-Za-z0-9._:]/g, '') || 'A';

/** Ask the Analytics Service about every tranche of a deal. Unchanged inputs are not sent again. */
export function requestDealAnalytics(dealId: string, state: BdtState, ws: DealWorkspace | null) {
  wire();
  const n = Math.max(1, ws?.tranches.length ?? 1);
  for (let i = 0; i < n; i++) requestTrancheAnalytics(dealId, trancheBdtState(state, ws, i), ws, i);
}
export function requestTrancheAnalytics(dealId: string, projected: Pick<BdtState, 'f' | 'parties'>, ws: DealWorkspace | null, i: number) {
  wire();
  const t = ws?.tranches[i];
  requestAnalytics(dealId, trancheKey(ws, i), analyticsRequest(projected, { dealId: idPart(dealId), tranche: idPart(t?.label || 'A'), profile: t?.analyticsProfile }));
}
/** Recalculate on each relevant change; the store debounces and drops stale answers. */
export function useDealAnalytics(dealId: string, state: BdtState, ws: DealWorkspace | null) {
  useEffect(() => { requestDealAnalytics(dealId, state, ws); }, [dealId, state, ws]);
}
export function useAnalyticsResult(dealId: string, tranche = ''): AnalyticsResult {
  return useSyncExternalStore(subscribeAnalytics, () => getAnalytics(dealId, tranche));
}
