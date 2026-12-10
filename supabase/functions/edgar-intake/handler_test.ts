import { assertEquals } from 'jsr:@std/assert@1';
import { dealGroupMatches, handle, sha256Hex, type Store } from './handler.ts';

const KEY = 'test-key';
const payload = (accession = '0000000000-26-000001', cusip = '29390XAQ7', form = 'FWP', stage = 'final', sha?: string) => ({
  source: 'edgar', extractor_version: 'bdt-extractor-3',
  filing: { accession, form, ...(sha ? { document_sha256: sha } : {}), filing_date: '2026-12-08', company: 'Equinix', cik: '0002015000', ciks: ['0002015000'], registration_no: '333-299680', document_url: 'https://www.sec.gov/x' },
  verdict: { is_new_bond_offering: true, instrument_type: 'fixed', stage },
  deal: { issuer: 'Equinix' }, tranches: [{ cusip }], evidence: {},
});
function memStore() {
  const rows: Record<string, any>[] = [];
  const s: Store = {
    isTombstoned: async () => false,
    pruneIgnored: async () => 0,
    insertHeartbeat: async row => { rows.push(row); },
    findByAccession: async a => (rows.find(r => r.accession === a) ?? null) as any,
    replaceNew: async (id, row) => {
      const r = rows.find(x => x.id === id);
      if (!r || r.status !== 'new') return null;
      Object.assign(r, row);
      return { id: r.id, status: r.status };
    },
    findDuplicate: async (c, h, st, f) => (rows.find(r => (r.stage === st && r.form === f && r.cusips.some((x: string) => c.includes(x))) || r.payload_hash === h) ?? null) as any,
    findDealGroup: async candidate => {
      const r = [...rows].reverse().find(x => x.deal_group_id && dealGroupMatches({ ...x, tranches: x.payload?.tranches ?? [] } as any, candidate).matched);
      if (!r) return null;
      const group = rows.filter(x => x.deal_group_id === r.deal_group_id);
      const flags = dealGroupMatches({ ...r, tranches: r.payload?.tranches ?? [] } as any, candidate).flags;
      return { deal_group_id: r.deal_group_id, group_status: group.some(x => x.status === 'ignored') ? 'ignored' : 'new', deal_id: group.find(x => x.deal_id)?.deal_id ?? null, ignore_reason: group.find(x => x.status === 'ignored')?.ignore_reason ?? null, flags };
    },
    insert: async row => { const r = { received_at: '2026-12-08T00:00:00.000Z', ...row, id: `id${rows.length + 1}` }; rows.push(r); return r as any; },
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
Deno.test('re-extracting the same accession while new replaces the existing record', async () => {
  const { s, rows } = memStore();
  const a = await handle(req(payload()), KEY, s);
  const firstReceivedAt = rows[0].received_at;
  const next = payload('0000000000-26-000001', '06368M4K7', 'FWP', 'final', 'reextracted-doc');
  next.extractor_version = 'bdt-extractor-4';
  next.filing.cik = '0000927971';
  next.filing.ciks = ['0000927971', '0001234'];
  next.deal = { issuer: 'Re-extracted issuer' };
  const b = await handle(req(next), KEY, s);
  assertEquals(a.body.duplicate, false);
  assertEquals(b.body, { id: a.body.id, status: 'new', duplicate: false, replaced: true });
  assertEquals(rows.length, 1);
  assertEquals(rows[0].payload, next);
  assertEquals(rows[0].payload_hash, await sha256Hex('reextracted-doc'));
  assertEquals(rows[0].cusips, ['06368M4K7']);
  assertEquals(rows[0].ciks, ['927971', '1234']);
  assertEquals(rows[0].extractor_version, 'bdt-extractor-4');
  assertEquals(rows[0].received_at === firstReceivedAt, false);
});
Deno.test('re-extracting the same accession after review leaves the record unchanged', async () => {
  for (const status of ['in_review', 'linked', 'ignored', 'duplicate']) {
    const { s, rows } = memStore();
    const a = await handle(req(payload()), KEY, s);
    rows[0].status = status;
    const before = structuredClone(rows[0]);
    const b = await handle(req(payload('0000000000-26-000001', '06368M4K7', 'FWP', 'final', 'reextracted-doc')), KEY, s);
    assertEquals(b.body, { id: a.body.id, status, duplicate: true });
    assertEquals(rows, [before]);
  }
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

Deno.test('BMO preliminary then FWP with the same CUSIP: the FWP stays new so matching works', async () => {
  const { s, rows } = memStore();
  const pre = await handle(req(payload('0001193125-26-480001', '06368M4K7', '424B2', 'preliminary', 'pre-doc')), KEY, s);
  const fwp = await handle(req(payload('0001193125-26-489853', '06368M4K7', 'FWP', 'final', 'fwp-doc')), KEY, s);
  assertEquals(pre.body.status, 'new');
  assertEquals(fwp.body, { id: 'id2', status: 'new', duplicate: false });
  assertEquals(rows[1].duplicate_of, null);
});
Deno.test('the same FWP under a second accession is a duplicate', async () => {
  const { s, rows } = memStore();
  await handle(req(payload('0001193125-26-480001', '06368M4K7', '424B2', 'preliminary', 'pre-doc')), KEY, s);
  await handle(req(payload('0001193125-26-489853', '06368M4K7', 'FWP', 'final', 'fwp-doc')), KEY, s);
  const again = await handle(req(payload('0001193125-26-489999', '06368M4K7', 'FWP', 'final', 'fwp-doc-resent')), KEY, s);
  assertEquals(again.body.status, 'duplicate');
  assertEquals(rows[2].duplicate_of, 'id2');
});
Deno.test('same document hash is a duplicate whatever the form', async () => {
  const { s, rows } = memStore();
  await handle(req(payload('a-1', '', '424B2', 'preliminary', 'same')), KEY, s);
  await handle(req(payload('a-2', '', 'FWP', 'final', 'same')), KEY, s);
  assertEquals(rows[1].status, 'duplicate');
});
Deno.test('CIKs are stored without leading zeros', async () => {
  const { s, rows } = memStore();
  const p = payload('c-1', '');
  p.filing.cik = '0000927971'; p.filing.ciks = ['927971', '0001234'];
  await handle(req(p), KEY, s);
  assertEquals(rows[0].cik, '927971');
  assertEquals(rows[0].ciks, ['927971', '1234']);
});
