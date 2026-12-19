import { describe, expect, it } from 'vitest';
import { calculateBond, knowledgeSpecs, readLiveChecks, searchReferenceLibrary } from '../../../supabase/functions/deal-copilot/knowledge/tools.ts';

describe('Co-Pilot Deal Checker resources', () => {
  it('prioritizes the May 2026 handbook over older handbook material', () => {
    const r = searchReferenceLibrary({ query: 'final terms', limit: 6 });
    expect(r.results[0].sourceId).toBe('icma-handbook-2026');
    expect(r.results.every((hit) => hit.sourceId !== 'icma-a8')).toBe(true);
  });
  it('retrieves the final appendix beyond the first 50 PDF pages', () => {
    const r = searchReferenceLibrary({ query: 'legal documentation will prevail', sourceId: 'icma-handbook-2026' });
    expect(r.results[0].sourceId).toBe('icma-handbook-2026');
    expect(r.results[0].passage.toLowerCase()).toContain('legal documentation will prevail');
  });
  it('gives Co-Pilot the Analytics Service numbers, never its own arithmetic', async () => {
    const answer = { fields: { reoffer_yield: { value: 5.3, source: 'calculated', status: 'ok' } }, stamp: { engine: 'QuantLib' } };
    const sent: { url: string; body: Record<string, unknown> }[] = [];
    const fetchMock = (async (url: string, init: RequestInit) => { sent.push({ url, body: JSON.parse(String(init.body)) }); return new Response(JSON.stringify(answer), { status: 200 }); }) as typeof fetch;
    const out = await calculateBond({ request: { profile_id: 'USD-SEC-CORP', coupon_type: 'fixed', reference_rate: 4.1, spread_bp: 120 } }, { env: (n) => ({ ANALYTICS_BASE_URL: 'https://a.test', ANALYTICS_API_KEY: 'k' })[n], fetch: fetchMock });
    expect(out).toEqual({ source: 'IssuePort Analytics Service (QuantLib)', result: answer });
    expect(sent[0].url).toBe('https://a.test/v1/calculate');
    expect(sent[0].body).toMatchObject({ profile_id: 'USD-SEC-CORP', spread_bp: 120 });
    expect(Object.keys(knowledgeSpecs)).not.toContain('checkCalendar');
  });
  it('reports Analytics unavailable instead of a figure when the service is not configured or down', async () => {
    const off = await calculateBond({ request: { profile_id: 'EUR-EUROBOND', coupon_type: 'fixed' } }, { env: () => undefined });
    expect(off).toMatchObject({ unavailable: true, message: 'Analytics unavailable' });
    const down = await calculateBond({ request: { profile_id: 'EUR-EUROBOND', coupon_type: 'fixed' } }, { env: () => 'x', fetch: (async () => new Response('boom', { status: 503 })) as typeof fetch });
    expect(down).toMatchObject({ unavailable: true });
    expect(JSON.stringify(down)).not.toMatch(/\d+\.\d+/);
  });
  it('finds ICMA Appendix A8 passages', () => {
    const r = searchReferenceLibrary({ query: 'TEFRA', sourceId: 'icma-a8' });
    expect(r.results.length).toBeGreaterThan(0);
    expect(r.results[0].source).toContain('Appendix-A8');
  });
  it('finds ICMA Appendix C1 BDT passages', () => {
    const r = searchReferenceLibrary({ query: 'legal documentation will prevail', sourceId: 'icma-c1' });
    expect(r.results[0].source).toContain('AppendixC1');
  });
  it('finds ICMA DLT FAQ passages', () => {
    const r = searchReferenceLibrary({ query: 'blockchain', sourceId: 'icma-dlt-faq' });
    expect(r.results[0].source).toContain('DLT-and-blockchain');
  });
  it('finds the HKMA digital green bond precedent', () => {
    const r = searchReferenceLibrary({ query: 'HSBC Orion', sourceId: 'hkma-digital-green-2026' });
    expect(r.results[0].source).toContain('HKMA');
  });
  it('excludes user-ignored warnings from the live tally', () => {
    const r = readLiveChecks([{ l: 'warn', t: 'a', ignored: true }, { l: 'fail', t: 'b' }]) as any;
    expect(r.tally).toEqual({ pass: 0, warn: 0, fail: 1, ignored: 1 });
  });
});
