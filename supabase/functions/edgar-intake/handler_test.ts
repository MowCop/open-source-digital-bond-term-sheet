import { assertEquals } from 'jsr:@std/assert@1';
import { handle, type Store } from './handler.ts';

const KEY = 'test-key';
const payload = (accession = '0000000000-26-000001', cusip = '29390XAQ7') => ({
  source: 'edgar', extractor_version: 'bdt-extractor-3',
  filing: { accession, form: 'FWP', filing_date: '2026-12-08', company: 'Equinix', cik: '0002015000', ciks: ['0002015000'], registration_no: '333-299680', document_url: 'https://www.sec.gov/x' },
  verdict: { is_new_bond_offering: true, instrument_type: 'fixed', stage: 'final' },
  deal: { issuer: 'Equinix' }, tranches: [{ cusip }], evidence: {},
});
function memStore() {
  const rows: Record<string, any>[] = [];
  const s: Store = {
    findByAccession: async a => (rows.find(r => r.accession === a) ?? null) as any,
    findDuplicate: async (c, h) => (rows.find(r => r.cusips.some((x: string) => c.includes(x)) || r.payload_hash === h) ?? null) as any,
    insert: async row => { const r = { ...row, id: `id${rows.length + 1}` }; rows.push(r); return r as any; },
  };
  return { rows, s };
}
const req = (body: unknown, key: string | null = KEY, path = '/edgar-intake/v1') => new Request(`http://x${path}`, {
  method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), headers: key ? { 'x-intake-key': key } : {},
});

Deno.test('rejects a missing or wrong key with 401', async () => {
  const { s } = memStore();
  assertEquals((await handle(req(payload(), null), KEY, s)).status, 401);
  assertEquals((await handle(req(payload(), 'nope'), KEY, s)).status, 401);
  assertEquals((await handle(req(payload(), KEY), undefined, s)).status, 401);
});
Deno.test('rejects a bad shape with 400 naming the field', async () => {
  const { s } = memStore();
  const r = await handle(req({ source: 'edgar', filing: {}, verdict: {}, tranches: [] }), KEY, s);
  assertEquals(r.status, 400);
  assertEquals((r.body.fields as string[]).some(f => f.startsWith('filing.accession')), true);
});
Deno.test('rejects an oversized body with 413', async () => {
  const { s } = memStore();
  assertEquals((await handle(req('x'.repeat(1_000_001)), KEY, s)).status, 413);
});
Deno.test('requires the v1 path', async () => {
  const { s } = memStore();
  assertEquals((await handle(req(payload(), KEY, '/edgar-intake/v2'), KEY, s)).status, 404);
});
Deno.test('resending the same filing creates no second record', async () => {
  const { s, rows } = memStore();
  const a = await handle(req(payload()), KEY, s);
  const b = await handle(req(payload()), KEY, s);
  assertEquals(a.body.duplicate, false);
  assertEquals(b.body, { id: a.body.id, status: 'new', duplicate: true });
  assertEquals(rows.length, 1);
});
Deno.test('same CUSIP under another accession is stored as a duplicate', async () => {
  const { s, rows } = memStore();
  await handle(req(payload()), KEY, s);
  const b = await handle(req(payload('0000000000-26-000002')), KEY, s);
  assertEquals(b.body.duplicate, true);
  assertEquals(rows[1].status, 'duplicate');
  assertEquals(rows[1].duplicate_of, 'id1');
});
Deno.test('stores the payload exactly as received', async () => {
  const { s, rows } = memStore();
  const p = payload('0000000000-26-000003', '');
  await handle(req(p), KEY, s);
  assertEquals(rows[0].payload, p);
});
