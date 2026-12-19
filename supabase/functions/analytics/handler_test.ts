import { assertEquals, assert } from 'jsr:@std/assert@1';
import { handle, type CallRecord, type HandlerDeps } from './handler.ts';

const REQUEST = { request_id: 'deal1-A-0b0e7c1e-aaaa-bbbb-cccc-1234567890ab', profile_id: 'USD-SEC-CORP', coupon_type: 'fixed', spread_basis: 'government', pricing_date: '2026-12-08', maturity_date: '2036-12-15', reference_rate: 4.1, spread_bp: 120, scenarios_bp: [-10, -5, 5, 10] };
const OK = { fields: { reoffer_yield: { value: 5.3, source: 'calculated', status: 'ok' } }, schedule: [], checks: [], scenarios: [], conventions: {}, stamp: { engine: 'QuantLib', input_hash: 'abc', request_id: REQUEST.request_id } };
const post = (body: unknown) => new Request('http://x/analytics', { method: 'POST', headers: { Authorization: 'Bearer t', 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

function deps(over: Partial<HandlerDeps> & { secrets?: Record<string, string> } = {}) {
  const logs: string[] = [], rows: CallRecord[] = [];
  const secrets = over.secrets ?? { ANALYTICS_BASE_URL: 'https://analytics.test/', ANALYTICS_API_KEY: 'k' };
  const d: HandlerDeps = {
    env: (n) => secrets[n], user: async () => ({ id: '11111111-1111-1111-1111-111111111111' }), canAccessDeal: async () => true,
    record: async (r) => { rows.push(r); return true; }, log: (l) => logs.push(l), timeoutMs: 30,
    fetch: (async () => new Response(JSON.stringify(OK), { status: 200 })) as typeof fetch, ...over,
  };
  return { d, logs, rows };
}

Deno.test('returns the service answer untouched and records timing without terms', async () => {
  const seen: { url: string; key: string | null }[] = [];
  const { d, logs, rows } = deps({ fetch: (async (u: string, init: RequestInit) => { seen.push({ url: u, key: new Headers(init.headers).get('X-API-Key') }); return new Response(JSON.stringify(OK), { status: 200 }); }) as typeof fetch });
  const r = await (await handle(post({ deal_id: 'deal1', tranche: '', request: REQUEST }), d)).json();
  assertEquals(r.ok, true); assertEquals(r.response, OK); assertEquals(r.recorded, true);
  assertEquals(seen, [{ url: 'https://analytics.test/v1/calculate', key: 'k' }]);
  assertEquals(rows.length, 1); assertEquals(rows[0].outcome, 'ok'); assertEquals(rows[0].stamp, OK.stamp);
  const written = JSON.stringify(rows) + logs.join('\n');
  for (const term of ['4.1', '120', '2036-12-15', 'spread_bp', 'reference_rate']) assert(!written.replace(REQUEST.request_id, '').includes(term), `terms leaked: ${term}`);
  assert(logs[0].includes(REQUEST.request_id) && logs[0].includes('outcome=ok'));
});

Deno.test('missing secrets behave as service unavailable, with no call and no record', async () => {
  let called = 0;
  const { d, rows } = deps({ secrets: {}, fetch: (async () => { called++; return new Response('{}'); }) as typeof fetch });
  const r = await (await handle(post({ deal_id: 'deal1', request: REQUEST }), d)).json();
  assertEquals(r, { unavailable: true, reason: 'not_configured', edge_ms: 0, recorded: false });
  assertEquals(called, 0); assertEquals(rows.length, 0);
});

Deno.test('5xx is retried once, then reported unavailable', async () => {
  let called = 0;
  const { d, rows } = deps({ fetch: (async () => { called++; return new Response('boom', { status: 503 }); }) as typeof fetch });
  const r = await (await handle(post({ deal_id: 'deal1', request: REQUEST }), d)).json();
  assertEquals(called, 2); assertEquals(r.unavailable, true); assertEquals(r.reason, 'upstream_error'); assertEquals(rows[0].attempts, 2);
});

Deno.test('a retry that succeeds returns the answer', async () => {
  let called = 0;
  const { d } = deps({ fetch: (async () => (++called === 1 ? new Response('x', { status: 502 }) : new Response(JSON.stringify(OK), { status: 200 }))) as typeof fetch });
  const r = await (await handle(post({ deal_id: 'deal1', request: REQUEST }), d)).json();
  assertEquals(r.ok, true); assertEquals(called, 2);
});

Deno.test('a slow service times out', async () => {
  const slow = ((_u: string, init: RequestInit) => new Promise<Response>((_res, rej) => init.signal!.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError'))))) as typeof fetch;
  const { d } = deps({ fetch: slow });
  const r = await (await handle(post({ deal_id: 'deal1', request: REQUEST }), d)).json();
  assertEquals(r.reason, 'timeout');
});

Deno.test('422 passes back the service detail and is not retried', async () => {
  let called = 0;
  const { d } = deps({ fetch: (async () => { called++; return new Response(JSON.stringify({ detail: 'maturity_date must be after settlement_date' }), { status: 422 }); }) as typeof fetch });
  const r = await (await handle(post({ deal_id: 'deal1', request: REQUEST }), d)).json();
  assertEquals(called, 1); assertEquals(r.invalid, true); assertEquals(r.detail, 'maturity_date must be after settlement_date');
});

Deno.test('a bad service key is a fallback, not an error shown as data', async () => {
  const { d } = deps({ fetch: (async () => new Response('no', { status: 401 })) as typeof fetch });
  assertEquals((await (await handle(post({ deal_id: 'deal1', request: REQUEST }), d)).json()).reason, 'unauthorized');
});

Deno.test('rejects callers without a session, without deal access, and unknown fields', async () => {
  assertEquals((await handle(post({ deal_id: 'deal1', request: REQUEST }), deps({ user: async () => null }).d)).status, 401);
  assertEquals((await handle(post({ deal_id: 'deal1', request: REQUEST }), deps({ canAccessDeal: async () => false }).d)).status, 403);
  assertEquals((await handle(post({ deal_id: 'deal1', request: { ...REQUEST, sql: 'x' } }), deps().d)).status, 400);
});

Deno.test('contract 1.2.0: segment, currency and covered flag pass through without a profile, and a no-default-profile 422 comes back as invalid', async () => {
  const sent: Record<string, unknown>[] = [];
  const { profile_id: _p, ...noProfile } = REQUEST as Record<string, unknown>;
  const request = { ...noProfile, issuer_segment: 'financials', currency: 'EUR', covered_bond: true, extended_maturity_date: '2037-12-15' };
  const { d } = deps({ fetch: (async (_u: string, init: RequestInit) => { sent.push(JSON.parse(String(init.body))); return new Response(JSON.stringify(OK), { status: 200 }); }) as typeof fetch });
  const r = await (await handle(post({ deal_id: 'deal1', tranche: '', request }), d)).json();
  assertEquals(r.ok, true); assertEquals(sent[0], request); assert(!('profile_id' in sent[0]));
  const none = deps({ fetch: (async () => new Response(JSON.stringify({ detail: 'no default profile for segment corporates and currency AUD' }), { status: 422 })) as typeof fetch });
  const n = await (await handle(post({ deal_id: 'deal1', tranche: '', request: { ...noProfile, issuer_segment: 'corporates', currency: 'AUD' } }), none.d)).json();
  assertEquals(n.invalid, true); assert(/no default profile/.test(n.detail));
  const bad = await handle(post({ deal_id: 'deal1', tranche: '', request: { ...noProfile, issuer_segment: 'banks' } }), d);
  assertEquals(bad.status, 400);
});

Deno.test('contract 1.4.0: bank tiers, AT1 trigger and perpetual pass through without a maturity date', async () => {
  const sent: Record<string, unknown>[] = [];
  const { maturity_date: _maturity, ...dated } = REQUEST;
  const request = { ...dated, issuer_segment: 'financials', currency: 'EUR', perpetual: true,
    regulatory_capital: { regime: 'EU_CRR', tier: 'at1', first_call_date: '2031-12-15', trigger_cet1_pct: 5.125 } };
  const { d } = deps({ fetch: (async (_u: string, init: RequestInit) => { sent.push(JSON.parse(String(init.body))); return new Response(JSON.stringify(OK), { status: 200 }); }) as typeof fetch });
  const r = await (await handle(post({ deal_id: 'deal1', tranche: '', request }), d)).json();
  assertEquals(r.ok, true); assertEquals(sent[0], request);
  for (const tier of ['bank_tier2', 'eligible_liabilities']) {
    const accepted = await handle(post({ deal_id: 'deal1', request: { ...REQUEST, regulatory_capital: { regime: 'UK_CRR', tier } } }), d);
    assertEquals(accepted.status, 200);
  }
  const bad = await handle(post({ deal_id: 'deal1', request: { ...REQUEST, regulatory_capital: { regime: 'EU_CRR', tier: 'restricted_tier1' } } }), d);
  assertEquals(bad.status, 400);
});

Deno.test('contract 1.3.0: regulatory_capital passes through and its answer comes back untouched', async () => {
  const sent: Record<string, unknown>[] = [];
  const answer = { ...OK, regulatory_capital: { reference: 'Delegated Regulation (EU) 2015/35 Art. 73', automatic: [{ id: 'first_call', status: 'fail' }], confirm_from_documents: ['Subordination'], note: 'Eligibility flags only' } };
  const request = { ...REQUEST, issuer_segment: 'financials', currency: 'EUR', regulatory_capital: { regime: 'EU_SOLVENCY_II', tier: 'tier2', first_call_date: '2031-12-15' } };
  const { d } = deps({ fetch: (async (_u: string, init: RequestInit) => { sent.push(JSON.parse(String(init.body))); return new Response(JSON.stringify(answer), { status: 200 }); }) as typeof fetch });
  const r = await (await handle(post({ deal_id: 'deal1', tranche: '', request }), d)).json();
  assertEquals(sent[0].regulatory_capital, request.regulatory_capital); assertEquals(r.response.regulatory_capital, answer.regulatory_capital);
  const bad = await handle(post({ deal_id: 'deal1', tranche: '', request: { ...request, regulatory_capital: { regime: 'EU_SOLVENCY_II', tier: 'rt1' } } }), d);
  assertEquals(bad.status, 400);
});

Deno.test('contract 1.5.0: agency and supranational pass through; the former "ssa" is never forwarded', async () => {
  const sent: Record<string, unknown>[] = [];
  const { profile_id: _p, ...noProfile } = REQUEST as Record<string, unknown>;
  const { d } = deps({ fetch: (async (_u: string, init: RequestInit) => { sent.push(JSON.parse(String(init.body))); return new Response(JSON.stringify(OK), { status: 200 }); }) as typeof fetch });
  for (const issuer_segment of ['agency', 'supranational']) {
    const r = await (await handle(post({ deal_id: 'deal1', tranche: '', request: { ...noProfile, issuer_segment, currency: 'USD' } }), d)).json();
    assertEquals(r.ok, true);
  }
  assertEquals(sent.map(s => s.issuer_segment), ['agency', 'supranational']);
  const old = await handle(post({ deal_id: 'deal1', tranche: '', request: { ...noProfile, issuer_segment: 'ssa', currency: 'USD' } }), d);
  assertEquals(old.status, 400); assertEquals(sent.length, 2);
});
