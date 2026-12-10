import { assertEquals, assertNotEquals } from 'jsr:@std/assert@1';
import { dealGroupMatches, handle, type Store } from './handler.ts';

const KEY = 'group-key';
let sequence = 0;
const filing = (accession: string, form: string, stage: 'preliminary' | 'final', maturityYear: number | null = 2037, cusip = '') => ({
  source: 'edgar',
  filing: { accession, form, filing_date: `2026-12-${String(8 + sequence).padStart(2, '0')}`, company: 'JPMorgan Chase & Co.', cik: '0000019617', ciks: ['0000019617'], registration_no: '333-285537', document_sha256: `doc-${accession}` },
  verdict: { stage }, deal: { issuer: 'JPMorgan Chase & Co.' },
  tranches: [{ cusip, maturity_year: maturityYear, coupon_type: 'fixed_to_floating' }], evidence: {},
});
const request = (body: unknown) => new Request('http://x/edgar-intake/v1', { method: 'POST', headers: { 'x-intake-key': KEY }, body: JSON.stringify(body) });

function mem() {
  const rows: Record<string, any>[] = [];
  const store: Store = {
    isTombstoned: async () => false, pruneIgnored: async () => 0, insertHeartbeat: async () => {},
    findByAccession: async a => rows.find(r => r.accession === a) ?? null as any,
    replaceNew: async () => null,
    findDuplicate: async (cusips, hash, stage, form) => (rows.find(r => r.payload_hash === hash || (cusips.length && r.stage === stage && r.form === form && r.cusips.some((c: string) => cusips.includes(c)))) ?? null) as any,
    findDealGroup: async candidate => {
      const r = [...rows].reverse().find(x => x.deal_group_id && dealGroupMatches({ ...x, tranches: x.payload.tranches } as any, candidate).matched);
      if (!r) return null;
      const group = rows.filter(x => x.deal_group_id === r.deal_group_id);
      const match = dealGroupMatches({ ...r, tranches: r.payload.tranches } as any, candidate);
      return {
        deal_group_id: r.deal_group_id,
        group_status: group.some(x => x.status === 'ignored') ? 'ignored' : 'new',
        deal_id: group.find(x => x.deal_id)?.deal_id ?? null,
        ignore_reason: group.find(x => x.status === 'ignored')?.ignore_reason ?? null,
        flags: match.flags,
      };
    },
    insert: async row => { const r = { ...row, id: `id-${rows.length + 1}`, received_at: new Date().toISOString() }; rows.push(r); return r as any; },
  };
  return { rows, store };
}

Deno.test('FWP then final 424B2 of the same deal joins one group', async () => {
  sequence = 0;
  const { rows, store } = mem();
  await handle(request(filing('FWP-1', 'FWP', 'final', 2037, '46647PFQ4')), KEY, store);
  sequence = 1;
  await handle(request(filing('424-1', '424B2', 'final', 2037, '46647PFQ4')), KEY, store);
  assertEquals(rows.length, 2);
  assertEquals(rows[1].deal_group_id, rows[0].deal_group_id);
});

Deno.test('preliminary, FWP and final 424B2 form one group', async () => {
  const { rows, store } = mem();
  sequence = 0; await handle(request(filing('PRE-1', '424B2', 'preliminary', 2037)), KEY, store);
  sequence = 1; await handle(request(filing('FWP-2', 'FWP', 'final', 2037, '46647PFQ4')), KEY, store);
  sequence = 2; await handle(request(filing('424-2', '424B2', 'final', 2037, '46647PFQ4')), KEY, store);
  assertEquals(new Set(rows.map(r => r.deal_group_id)).size, 1);
});

Deno.test('two deals on one shelf with different maturities stay in separate groups', async () => {
  const { rows, store } = mem();
  sequence = 0; await handle(request(filing('DEAL-2037', '424B2', 'final', 2037)), KEY, store);
  sequence = 1; await handle(request(filing('DEAL-2046', '424B2', 'final', 2046)), KEY, store);
  assertNotEquals(rows[0].deal_group_id, rows[1].deal_group_id);
});

Deno.test('a blank preliminary maturity year matches and is flagged for confirmation', async () => {
  const { rows, store } = mem();
  sequence = 0; await handle(request(filing('PRE-BLANK', '424B5', 'preliminary', null)), KEY, store);
  sequence = 1; await handle(request(filing('FWP-BLANK', 'FWP', 'final', 2037)), KEY, store);
  assertEquals(rows[1].deal_group_id, rows[0].deal_group_id);
  assertEquals(rows[1].deal_group_flags, ['Preliminary maturity year is blank — confirm the deal group']);
});

Deno.test('a new filing on a linked group inherits the deal but remains pending review', async () => {
  const { rows, store } = mem();
  sequence = 0; await handle(request(filing('LINKED-FWP', 'FWP', 'final', 2037, '46647PFQ4')), KEY, store);
  rows[0].status = 'linked'; rows[0].deal_id = 'deal-1';
  sequence = 1; await handle(request(filing('LINKED-424', '424B2', 'final', 2037, '46647PFQ4')), KEY, store);
  assertEquals(rows[1].deal_group_id, rows[0].deal_group_id);
  assertEquals(rows[1].deal_id, 'deal-1');
  assertEquals(rows[1].status, 'new');
});

Deno.test('a later filing in an ignored group is stored as ignored with the same reason', async () => {
  const { rows, store } = mem();
  sequence = 0; await handle(request(filing('IGNORED-FWP', 'FWP', 'final', 2037, '46647PFQ4')), KEY, store);
  rows[0].status = 'ignored'; rows[0].ignore_reason = 'Not required';
  sequence = 1; await handle(request(filing('IGNORED-424', '424B2', 'final', 2037, '46647PFQ4')), KEY, store);
  assertEquals(rows[1].deal_group_id, rows[0].deal_group_id);
  assertEquals(rows[1].status, 'ignored');
  assertEquals(rows[1].ignore_reason, 'Not required');
});
