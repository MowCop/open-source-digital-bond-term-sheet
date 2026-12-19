import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3';
import { analyticsLogLine, callAnalytics, type AnalyticsCall, type AnalyticsDeps } from '../_shared/analytics-client.ts';

/** Thin adapter: session check, API key, short timeout, one retry, timing. No bond maths here. */
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const figure = z.number().finite();
export const RequestSchema = z.object({
  request_id: z.string().min(8).max(200).regex(/^[A-Za-z0-9._:-]+$/),
  // Contract 1.2.0: profile_id is only a banker's override; otherwise the service chooses from segment + currency.
  profile_id: z.enum(['USD-SEC-CORP', 'USD-SSA', 'USD-MUNI', 'EUR-EUROBOND', 'EUR-COVERED', 'GBP-EUROBOND']).optional(),
  issuer_segment: z.enum(['financials', 'corporates', 'agency', 'supranational', 'sovereign', 'muni']).optional(),
  currency: z.string().regex(/^[A-Z]{3}$/).optional(),
  covered_bond: z.boolean().optional(),
  regulatory_capital: z.object({
    regime: z.enum(['EU_SOLVENCY_II', 'UK_SOLVENCY', 'EU_CRR', 'UK_CRR']),
    tier: z.enum(['tier2', 'tier3', 'at1', 'bank_tier2', 'eligible_liabilities']),
    first_call_date: isoDate.optional(), first_incentive_date: isoDate.optional(), trigger_cet1_pct: figure.optional(),
  }).strict().optional(),
  perpetual: z.boolean().optional(),
  coupon_type: z.enum(['fixed', 'floating']),
  spread_basis: z.enum(['government', 'mid_swaps', 'floating']).optional(),
  pricing_date: isoDate.optional(), settlement_date: isoDate.optional(), maturity_date: isoDate.optional(), extended_maturity_date: isoDate.optional(), first_coupon_date: isoDate.optional(),
  face_amount: figure.optional(), fees_pct: figure.optional(),
  reference_rate: figure.nullable().optional(), spread_bp: figure.nullable().optional(), reoffer_yield: figure.nullable().optional(),
  coupon: figure.nullable().optional(), issue_price: figure.nullable().optional(),
  overrides: z.object({
    day_count: z.string().max(40).optional(), frequency: z.number().int().min(1).max(12).optional(),
    settlement_days: z.number().int().min(0).max(60).optional(), calendars: z.array(z.string().max(40)).max(10).optional(),
  }).strict().optional(),
  scenarios_bp: z.array(z.number().int().min(-500).max(500)).max(20).optional(),
}).strict();
export const BodySchema = z.object({ deal_id: z.string().min(1).max(200), tranche: z.string().max(100).default(''), request: RequestSchema }).strict();

export interface CallRecord { request_id: string; deal_id: string; tranche: string; user_id: string; caller: 'dts' | 'copilot'; outcome: string; http_status: number | null; attempts: number; edge_ms: number; stamp: unknown }
export interface HandlerDeps extends AnalyticsDeps {
  /** The signed-in caller, or null. */
  user: (req: Request) => Promise<{ id: string } | null>;
  /** Whether that caller may see the deal (row-level security decides). */
  canAccessDeal: (req: Request, dealId: string) => Promise<boolean>;
  record: (row: CallRecord) => Promise<boolean>;
  log: (line: string) => void;
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

export function reply(call: AnalyticsCall, recorded: boolean) {
  if (call.outcome === 'ok') return { ok: true, response: call.response, edge_ms: call.ms, recorded };
  if (call.outcome === 'invalid') return { invalid: true, detail: call.detail ?? '', edge_ms: call.ms, recorded };
  return { unavailable: true, reason: call.outcome, edge_ms: call.ms, recorded };
}

export async function handle(req: Request, deps: HandlerDeps): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  const user = await deps.user(req);
  if (!user) return json({ error: 'Sign in required' }, 401);
  let raw: unknown;
  try { raw = await req.json(); } catch { return json({ error: 'Invalid JSON' }, 400); }
  const parsed = BodySchema.safeParse(raw);
  if (!parsed.success) return json({ error: parsed.error.flatten().fieldErrors }, 400);
  const { deal_id, tranche, request } = parsed.data;
  if (!(await deps.canAccessDeal(req, deal_id))) return json({ error: 'No access to this deal' }, 403);

  const call = await callAnalytics(request, deps);
  let recorded = false;
  if (call.outcome !== 'not_configured') {
    deps.log(analyticsLogLine(request.request_id, call));
    const stamp = call.outcome === 'ok' ? (call.response as { stamp?: unknown })?.stamp ?? null : null;
    recorded = await deps.record({ request_id: request.request_id, deal_id, tranche, user_id: user.id, caller: 'dts', outcome: call.outcome, http_status: call.httpStatus, attempts: call.attempts, edge_ms: call.ms, stamp }).catch(() => false);
  }
  return json(reply(call, recorded));
}
