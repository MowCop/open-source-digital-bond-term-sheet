import { assertEquals } from 'jsr:@std/assert@1';
import { handle, MAX_BODY_BYTES, type Store } from './handler.ts';

const heartbeat = {
  source: 'edgar', type: 'heartbeat', finished_at: '2026-12-10T14:34:00Z',
  window_from: '2026-12-09T22:30:00Z', window_to: '2026-12-10T14:00:00Z',
  filings_listed: 100, opened: 100, passed: 12, review: null, rejected: 88,
  deferred: 0, errors: 0, reject_reasons: { not_bond: 88 }, sent: 12,
  stored: 10, replaced: 1, already_reviewed: 1, failed: 0,
};
function store() {
  const runs: Record<string, unknown>[] = [];
  const s: Store = {
    isTombstoned: async () => false,
    pruneIgnored: async () => 0,
    insertHeartbeat: async row => { runs.push(row); },
    findByAccession: async () => null, replaceNew: async () => null,
    findDuplicate: async () => null, findDealGroup: async () => null, insert: async () => { throw new Error('Heartbeat must not insert a filing'); },
  };
  return { s, runs };
}
const request = (body: unknown, key = 'test-key', path = '/edgar-intake/v1/heartbeat') => new Request(`http://localhost${path}`, { method: 'POST', headers: { 'x-intake-key': key }, body: typeof body === 'string' ? body : JSON.stringify(body) });

Deno.test('stores all heartbeat fields, nullable counts and unchanged raw body', async () => {
  const { s, runs } = store();
  assertEquals(await handle(request(heartbeat), 'test-key', s), { status: 200, body: { ok: true, pruned: 0 } });
  assertEquals(runs, [{ ...heartbeat, raw: heartbeat }]);
});
Deno.test('heartbeat requires the same intake key', async () => {
  const { s, runs } = store();
  assertEquals((await handle(request(heartbeat, 'wrong'), 'test-key', s)).status, 401);
  assertEquals((await handle(request(heartbeat, ''), 'test-key', s)).status, 401);
  assertEquals(runs.length, 0);
});
Deno.test('heartbeat enforces the same 1 MB size limit', async () => {
  assertEquals((await handle(request('x'.repeat(MAX_BODY_BYTES + 1)), 'test-key', store().s)).status, 413);
  const declared = request(heartbeat); declared.headers.set('content-length', '1000001');
  assertEquals((await handle(declared, 'test-key', store().s)).status, 413);
});
Deno.test('heartbeat rejects invalid timestamps, counters and rejection reasons before storage', async () => {
  for (const patch of [{ finished_at: 'yesterday' }, { failed: -1 }, { passed: 1.5 }, { reject_reasons: [] }, { source: 'other' }, { type: 'filing' }]) {
    const { s, runs } = store();
    assertEquals((await handle(request({ ...heartbeat, ...patch }), 'test-key', s)).status, 400);
    assertEquals(runs.length, 0);
  }
});
Deno.test('heartbeat requires the v1 path', async () => {
  assertEquals((await handle(request(heartbeat, 'test-key', '/edgar-intake/v2/heartbeat'), 'test-key', store().s)).status, 404);
});