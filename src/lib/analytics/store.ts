import { requestSignature } from './request';
import { isNoDefaultProfile } from './profile';
import { IDLE, LOADING, type AdapterReply, type AnalyticsRequest, type AnalyticsResult } from './types';

/**
 * Per-deal, per-tranche analytics results. One place decides when the adapter is called:
 * debounced, newest request wins, an older answer is dropped. No Cloud imports: the
 * transport is injected (src/lib/analytics/transport.ts in the app, a mock in tests).
 */
export type Transport = (body: { deal_id: string; tranche: string; request: AnalyticsRequest }, signal: AbortSignal) => Promise<AdapterReply>;
export const DEBOUNCE_MS = 300;
const NOT_CONFIGURED_PAUSE_MS = 60_000;

interface Slot { result: AnalyticsResult; sig: string; seq: number; timer?: ReturnType<typeof setTimeout>; abort?: AbortController; request?: AnalyticsRequest | null }
const slots = new Map<string, Slot>();
const listeners = new Set<() => void>();
let transport: Transport | null = null;
let pausedUntil = 0;
const key = (dealId: string, tranche: string) => `${dealId}|${tranche}`;
const slot = (k: string) => slots.get(k) ?? (slots.set(k, { result: IDLE, sig: '', seq: 0 }), slots.get(k)!);
const emit = () => listeners.forEach(l => l());
const set = (s: Slot, result: AnalyticsResult) => { s.result = result; emit(); };

export const setAnalyticsTransport = (t: Transport | null) => { transport = t; };
export const subscribeAnalytics = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const getAnalytics = (dealId: string, tranche = ''): AnalyticsResult => slots.get(key(dealId, tranche))?.result ?? IDLE;
export function resetAnalytics() { slots.forEach(s => { clearTimeout(s.timer); s.abort?.abort(); }); slots.clear(); pausedUntil = 0; emit(); }

function toResult(reply: AdapterReply): AnalyticsResult {
  if ('ok' in reply) return { state: 'ok', response: reply.response, at: new Date().toISOString() };
  if ('invalid' in reply) return isNoDefaultProfile(reply.detail) ? { state: 'no_profile', detail: reply.detail } : { state: 'invalid', detail: reply.detail };
  return { state: 'unavailable', reason: reply.reason };
}
async function run(s: Slot, dealId: string, tranche: string, request: AnalyticsRequest, now: () => number) {
  const seq = ++s.seq;
  s.abort?.abort();
  const abort = (s.abort = new AbortController());
  if (!transport || now() < pausedUntil) { set(s, { state: 'unavailable', reason: 'not_configured' }); return; }
  try {
    const reply = await transport({ deal_id: dealId, tranche, request }, abort.signal);
    if (seq !== s.seq) return; // a newer request has been made: this answer is stale
    if ('unavailable' in reply && reply.reason === 'not_configured') pausedUntil = now() + NOT_CONFIGURED_PAUSE_MS;
    set(s, toResult(reply));
  } catch {
    if (seq === s.seq && !abort.signal.aborted) set(s, { state: 'unavailable', reason: 'unreachable' });
  }
}
/**
 * Ask for one tranche. `null` clears it (nothing to calculate). Identical inputs are not sent twice
 * unless `force` (Deal Checker refresh).
 */
export function requestAnalytics(dealId: string, tranche: string, request: AnalyticsRequest | null, o: { force?: boolean; debounceMs?: number; now?: () => number } = {}) {
  const s = slot(key(dealId, tranche)), sig = requestSignature(request), now = o.now ?? Date.now;
  if (sig === s.sig && !o.force) return;
  s.sig = sig; s.request = request;
  clearTimeout(s.timer);
  if (!request) { s.seq++; s.abort?.abort(); set(s, IDLE); return; }
  if (o.force) pausedUntil = 0;
  if (s.result.state === 'idle') set(s, LOADING);
  s.seq++; // anything in flight is now stale
  s.abort?.abort();
  s.timer = setTimeout(() => { void run(s, dealId, tranche, request, now); }, o.debounceMs ?? DEBOUNCE_MS);
}
/** Deal Checker refresh: re-send the last request of every tranche of this deal. */
export function refreshAnalytics(dealId: string) {
  for (const [k, s] of slots) if (k.startsWith(`${dealId}|`) && s.request) requestAnalytics(dealId, k.slice(dealId.length + 1), { ...s.request, request_id: s.request.request_id.replace(/[^-]+-[^-]+-[^-]+-[^-]+-[^-]+$/, crypto.randomUUID()) }, { force: true, debounceMs: 0 });
}
