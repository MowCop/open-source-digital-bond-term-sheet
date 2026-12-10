import { assertEquals } from 'jsr:@std/assert@1';
import { handle, pruneCutoff, type Store } from './handler.ts';

const KEY = 'k';
const filing = (accession: string) => ({
  source: 'edgar', filing: { accession, form: 'FWP', filing_date: '2026-12-08', company: 'Equinix' },
  verdict: { stage: 'final' }, tranches: [{ cusip: 'X1' }],
});
const hb = { source: 'edgar', type: 'heartbeat', finished_at: '2026-12-10T07:00:00Z', window_from: '2026-12-09T07:00:00Z', window_to: '2026-12-10T07:00:00Z',
  filings_listed: 1, opened: 1, passed: 1, review: 0, rejected: 0, deferred: 0, errors: 0, reject_reasons: {}, sent: 1, stored: 1, replaced: 0, already_reviewed: 0, failed: 0 };
const req = (body: unknown, path = '/edgar-intake/v1') => new Request(`http://x${path}`, { method: 'POST', body: JSON.stringify(body), headers: { 'x-intake-key': KEY } });

/** In-memory copy of prune_ignored_edgar_records: once a group expires, tombstone and delete every filing in it. */
function mem(rows: Record<string, any>[]) {
  const tomb = new Map<string, Record<string, unknown>>();
  const s: Store = {
    isTombstoned: async a => tomb.has(a),
    pruneIgnored: async cutoff => {
      const expired = rows.filter(r => r.status === 'ignored' && r.reviewed_at && new Date(r.reviewed_at) < cutoff);
      const groups = new Set(expired.map(r => r.deal_group_id).filter(Boolean).filter(g => !rows.some(r => r.deal_group_id === g && r.status === 'linked')));
      const gone = rows.filter(r => (r.deal_group_id && groups.has(r.deal_group_id)) || (!r.deal_group_id && expired.includes(r)));
      const ids = new Set(gone.map(r => r.id));
      for (const r of gone) if (!tomb.has(r.accession)) tomb.set(r.accession, { ...r });
      for (const r of rows) { if (ids.has(r.matched_record_id)) r.matched_record_id = null; if (ids.has(r.duplicate_of)) r.duplicate_of = null; }
      for (const id of ids) rows.splice(rows.findIndex(r => r.id === id), 1);
      return ids.size;
    },
    insertHeartbeat: async () => {},
    findByAccession: async a => rows.find(r => r.accession === a) ?? null as any,
    replaceNew: async () => null, findDuplicate: async () => null, findDealGroup: async () => null,
    insert: async row => { const r = { ...row, id: `n${rows.length}` }; rows.push(r); return r as any; },
  };
  return { s, tomb };
}

Deno.test('a tombstoned accession is refused with 200 and nothing is stored', async () => {
  const rows: Record<string, any>[] = [];
  const { s, tomb } = mem(rows);
  tomb.set('A-1', {});
  const r = await handle(req(filing('A-1')), KEY, s);
  assertEquals(r.status, 200);
  assertEquals(r.body, { status: 'ignored', duplicate: true, tombstoned: true });
  assertEquals(rows.length, 0);
});

Deno.test('heartbeat clean-up deletes only ignored records older than 24 hours, at the exact boundary', async () => {
  const now = new Date('2026-12-10T12:00:00Z');
  const at = (ms: number) => new Date(now.getTime() - ms).toISOString();
  const H = 3600_000;
  const rows: Record<string, any>[] = [
    { id: 'old', accession: 'OLD', deal_group_id: 'group-old', status: 'ignored', reviewed_at: at(24 * H + 1) },
    { id: 'newer-same-group', accession: 'NEWER-SAME-GROUP', deal_group_id: 'group-old', status: 'ignored', reviewed_at: at(1 * H) },
    { id: 'edge', accession: 'EDGE', deal_group_id: 'group-edge', status: 'ignored', reviewed_at: at(24 * H) },
    { id: 'young', accession: 'YOUNG', deal_group_id: 'group-young', status: 'ignored', reviewed_at: at(23 * H) },
    ...['new', 'in_review', 'linked', 'duplicate'].map(st => ({ id: st, accession: st, deal_group_id: `group-${st}`, status: st, reviewed_at: at(48 * H) })),
    { id: 'ref', accession: 'REF', status: 'linked', matched_record_id: 'old', reviewed_at: at(1) },
  ];
  const { s, tomb } = mem(rows);
  assertEquals(pruneCutoff(now).toISOString(), at(24 * H));
  const r = await handle(req(hb, '/edgar-intake/v1/heartbeat'), KEY, s, () => now);
  assertEquals(r.body, { ok: true, pruned: 2 });
  assertEquals(rows.map(x => x.id).sort(), ['duplicate', 'edge', 'in_review', 'linked', 'new', 'ref', 'young']);
  assertEquals([...tomb.keys()], ['OLD', 'NEWER-SAME-GROUP']);
  assertEquals(rows.find(x => x.id === 'ref')!.matched_record_id, null);
  // The deleted filing is now refused if the pipeline sends it again.
  assertEquals((await handle(req(filing('OLD')), KEY, s)).body.tombstoned, true);
});

Deno.test('a failing clean-up never loses the heartbeat', async () => {
  const { s } = mem([]);
  s.pruneIgnored = async () => { throw new Error('db down'); };
  const r = await handle(req(hb, '/edgar-intake/v1/heartbeat'), KEY, s);
  assertEquals(r.status, 200);
  assertEquals(r.body, { ok: true, pruned: null });
});
