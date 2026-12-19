/**
 * The ONLY code that calls the IssuePort Analytics Service (Python + QuantLib).
 * Dependency-free so it moves to another host unchanged. Configuration comes only from
 * ANALYTICS_BASE_URL and ANALYTICS_API_KEY. Never logs or returns the request body:
 * pre-pricing terms can be inside information.
 */
export type AnalyticsOutcome = 'ok' | 'not_configured' | 'timeout' | 'unreachable' | 'upstream_error' | 'invalid' | 'unauthorized';
export interface AnalyticsCall { outcome: AnalyticsOutcome; httpStatus: number | null; attempts: number; ms: number; response?: unknown; detail?: string }
export interface AnalyticsDeps {
  env: (name: string) => string | undefined;
  fetch?: typeof fetch;
  now?: () => number;
  timeoutMs?: number;
}
const TIMEOUT_MS = 2000;
const detailText = (body: unknown): string => {
  const d = (body as { detail?: unknown })?.detail;
  if (typeof d === 'string') return d.slice(0, 500);
  if (Array.isArray(d)) return d.map(x => (typeof x === 'string' ? x : String((x as { msg?: unknown })?.msg ?? ''))).filter(Boolean).join('; ').slice(0, 500);
  return 'The Analytics Service rejected the input.';
};

async function once(url: string, key: string, body: string, f: typeof fetch, timeoutMs: number): Promise<Omit<AnalyticsCall, 'attempts' | 'ms'>> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await f(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-API-Key': key }, body, signal: ctl.signal });
    if (r.ok) return { outcome: 'ok', httpStatus: r.status, response: await r.json() };
    if (r.status === 401 || r.status === 403) { await r.body?.cancel(); return { outcome: 'unauthorized', httpStatus: r.status }; }
    if (r.status === 422 || r.status === 400) return { outcome: 'invalid', httpStatus: r.status, detail: detailText(await r.json().catch(() => null)) };
    await r.body?.cancel();
    return { outcome: 'upstream_error', httpStatus: r.status };
  } catch {
    return { outcome: ctl.signal.aborted ? 'timeout' : 'unreachable', httpStatus: null };
  } finally { clearTimeout(timer); }
}

/** POST /v1/calculate with a short timeout and one retry on timeout, network failure or 5xx. */
export async function callAnalytics(request: unknown, deps: AnalyticsDeps): Promise<AnalyticsCall> {
  const now = deps.now ?? Date.now, started = now();
  const base = (deps.env('ANALYTICS_BASE_URL') ?? '').trim().replace(/\/+$/, ''), key = (deps.env('ANALYTICS_API_KEY') ?? '').trim();
  if (!base || !key) return { outcome: 'not_configured', httpStatus: null, attempts: 0, ms: 0 };
  const f = deps.fetch ?? fetch, body = JSON.stringify(request);
  let result = await once(`${base}/v1/calculate`, key, body, f, deps.timeoutMs ?? TIMEOUT_MS), attempts = 1;
  if (result.outcome === 'timeout' || result.outcome === 'unreachable' || result.outcome === 'upstream_error') {
    result = await once(`${base}/v1/calculate`, key, body, f, deps.timeoutMs ?? TIMEOUT_MS); attempts = 2;
  }
  return { ...result, attempts, ms: Math.round(now() - started) };
}
/** The one line that may be logged for a call. */
export const analyticsLogLine = (requestId: string, c: AnalyticsCall) =>
  `analytics request_id=${requestId} outcome=${c.outcome} status=${c.httpStatus ?? '-'} attempts=${c.attempts} ms=${c.ms}`;
