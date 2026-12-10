/** EDGAR intake v1: validate, deduplicate and store one extracted filing. Never maps or applies terms. */
import { z } from 'npm:zod@3';

export const MAX_BODY_BYTES = 1_000_000;

const count = z.number().int().nonnegative().nullable();
export const HeartbeatSchema = z.object({
  source: z.literal('edgar'), type: z.literal('heartbeat'),
  finished_at: z.string().datetime({ offset: true }),
  window_from: z.string().datetime({ offset: true }),
  window_to: z.string().datetime({ offset: true }),
  filings_listed: count, opened: count, passed: count, review: count,
  rejected: count, deferred: count, errors: count,
  reject_reasons: z.record(count), sent: count, stored: count,
  replaced: count, already_reviewed: count, failed: count,
}).passthrough();

const Filing = z.object({
  accession: z.string().min(1).max(64),
  form: z.string().min(1).max(32),
  filing_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'filing_date must be YYYY-MM-DD'),
  company: z.string().max(500).nullable().optional(),
  cik: z.string().max(20).nullable().optional(),
  ciks: z.array(z.string().max(20)).max(50).nullable().optional(),
  registration_no: z.string().max(64).nullable().optional(),
  document_url: z.string().max(2000).nullable().optional(),
  document_sha256: z.string().max(128).nullable().optional(),
});
export const PayloadSchema = z.object({
  source: z.literal('edgar'),
  extractor_version: z.string().max(100).nullable().optional(),
  filing: Filing,
  verdict: z.object({
    stage: z.enum(['preliminary', 'final']),
    instrument_type: z.string().max(50).nullable().optional(),
  }).passthrough(),
  deal: z.record(z.unknown()).nullable().optional(),
  tranches: z.array(z.record(z.unknown())).max(100),
  evidence: z.record(z.unknown()).nullable().optional(),
}).passthrough();
export type Payload = z.infer<typeof PayloadSchema>;

export async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}

/** Constant-time comparison over SHA-256 digests, so length differences leak nothing. */
export async function keyMatches(given: string | null, expected: string | undefined): Promise<boolean> {
  if (!given || !expected) return false;
  const [a, b] = await Promise.all([given, expected].map(async s => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))));
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export const cusipsOf = (p: Payload) => [...new Set(p.tranches
  .map(t => typeof t.cusip === 'string' ? t.cusip.replace(/\s+/g, '').toUpperCase() : '')
  .filter(Boolean))];

/** SEC CIKs arrive zero-padded or not; store them without leading zeros so matching is format-proof. */
export const normCik = (c: string | null | undefined) => { const t = String(c ?? '').trim(); return t ? (t.replace(/^0+/, '') || '0') : ''; };
export const normForm = (f: string) => f.trim().toUpperCase();

export interface DealGroupCandidate {
  cusips: string[]; ciks: string[]; registration_no: string | null;
  filing_date: string; stage: string; tranches: Record<string, unknown>[];
}
export interface DealGroupRecord extends DealGroupCandidate {
  deal_group_id: string; status: string; deal_id: string | null; ignore_reason: string | null; received_at: string;
}
export interface DealGroupMatch { deal_group_id: string; group_status: string; deal_id: string | null; ignore_reason: string | null; flags: string[] }

const maturityYear = (t: Record<string, unknown>) => {
  const explicit = Number(t.maturity_year);
  if (Number.isInteger(explicit) && explicit > 0) return explicit;
  const match = String(t.maturity_date ?? '').match(/^\d{4}/);
  return match ? Number(match[0]) : null;
};
/** Mirrors public.find_edgar_deal_group; used by the endpoint's in-memory contract tests. */
export function dealGroupMatches(r: DealGroupRecord, c: DealGroupCandidate): { matched: boolean; flags: string[] } {
  if (c.cusips.length && r.cusips.some(x => c.cusips.includes(x))) return { matched: true, flags: [] };
  if (!c.registration_no || r.registration_no !== c.registration_no || !c.ciks.length || !r.ciks.some(x => c.ciks.includes(x))) return { matched: false, flags: [] };
  const days = Math.abs(Date.parse(`${r.filing_date}T00:00:00Z`) - Date.parse(`${c.filing_date}T00:00:00Z`)) / 86_400_000;
  if (!Number.isFinite(days) || days > 10) return { matched: false, flags: [] };
  let blank = false;
  const matched = c.tranches.some(ct => r.tranches.some(rt => {
    const coupon = String(ct.coupon_type ?? '').trim().toLowerCase();
    if (!coupon || coupon !== String(rt.coupon_type ?? '').trim().toLowerCase()) return false;
    const cy = maturityYear(ct), ry = maturityYear(rt);
    const blankPreliminary = (cy == null && c.stage === 'preliminary') || (ry == null && r.stage === 'preliminary');
    if (blankPreliminary) blank = true;
    return (cy != null && cy === ry) || blankPreliminary;
  }));
  return { matched, flags: matched && blank ? ['Preliminary maturity year is blank — confirm the deal group'] : [] };
}

/** Ignored records are deleted (after a tombstone) this long after they were ignored. Mirrors src/lib/edgarIntakeList.ts. */
export const IGNORED_RETENTION_MS = 24 * 60 * 60 * 1000;
export const pruneCutoff = (now: Date) => new Date(now.getTime() - IGNORED_RETENTION_MS);

export interface Store {
  /** True when the accession was ignored and deleted; such filings are never stored again. */
  isTombstoned(accession: string): Promise<boolean>;
  /** Tombstone then delete 'ignored' records reviewed before the cutoff; returns the number deleted. */
  pruneIgnored(cutoff: Date): Promise<number>;
  insertHeartbeat(row: Record<string, unknown>): Promise<void>;
  findByAccession(accession: string): Promise<{ id: string; status: string } | null>;
  /** Replace an unreviewed extraction only; the status predicate also protects against a concurrent review. */
  replaceNew(id: string, row: Record<string, unknown>): Promise<{ id: string; status: string } | null>;
  /** Same document hash, or a shared CUSIP on an earlier record with the same stage AND form. A preliminary and its final share a CUSIP legitimately. */
  findDuplicate(cusips: string[], hash: string, stage: string, form: string): Promise<{ id: string } | null>;
  /** Same deal at any stage: shared CUSIP, or issuer/shelf/tranche shape within ten days. */
  findDealGroup(candidate: DealGroupCandidate): Promise<DealGroupMatch | null>;
  insert(row: Record<string, unknown>): Promise<{ id: string; status: string }>;
}

export type Result = { status: number; body: Record<string, unknown> };

export async function handle(req: Request, secret: string | undefined, store: Store, now: () => Date = () => new Date()): Promise<Result> {
  if (req.method !== 'POST') return { status: 405, body: { error: 'Use POST' } };
  const path = new URL(req.url).pathname;
  const heartbeat = path.endsWith('/edgar-intake/v1/heartbeat');
  if (!heartbeat && !path.endsWith('/edgar-intake/v1')) return { status: 404, body: { error: 'Unknown version; use /edgar-intake/v1' } };
  if (!(await keyMatches(req.headers.get('x-intake-key'), secret))) return { status: 401, body: { error: 'Unauthorized' } };
  const declared = Number(req.headers.get('content-length') ?? '0');
  if (declared > MAX_BODY_BYTES) return { status: 413, body: { error: 'Body too large (max 1 MB)' } };
  const raw = await req.text();
  if (new TextEncoder().encode(raw).length > MAX_BODY_BYTES) return { status: 413, body: { error: 'Body too large (max 1 MB)' } };
  let json: unknown;
  try { json = JSON.parse(raw); } catch { return { status: 400, body: { error: 'Body must be JSON' } }; }
  if (heartbeat) {
    const parsed = HeartbeatSchema.safeParse(json);
    if (!parsed.success) return { status: 400, body: { error: 'Invalid heartbeat', fields: parsed.error.issues.map(i => `${i.path.join('.')}: ${i.message}`) } };
    const { source, type, finished_at, window_from, window_to, filings_listed, opened, passed, review, rejected, deferred, errors, reject_reasons, sent, stored, replaced, already_reviewed, failed } = parsed.data;
    await store.insertHeartbeat({ source, type, finished_at, window_from, window_to, filings_listed, opened, passed, review, rejected, deferred, errors, reject_reasons, sent, stored, replaced, already_reviewed, failed, raw: json });
    let pruned: number | null = null;
    try { pruned = await store.pruneIgnored(pruneCutoff(now())); } catch (e) { console.error('[edgar-intake] clean-up failed', e); }
    return { status: 200, body: { ok: true, pruned } };
  }
  const parsed = PayloadSchema.safeParse(json);
  if (!parsed.success) {
    return { status: 400, body: { error: 'Invalid payload', fields: parsed.error.issues.map(i => `${i.path.join('.') || '(root)'}: ${i.message}`) } };
  }
  const p = parsed.data;
  if (await store.isTombstoned(p.filing.accession)) return { status: 200, body: { status: 'ignored', duplicate: true, tombstoned: true } };
  const hash = await sha256Hex(p.filing.document_sha256 || raw);
  const cusips = cusipsOf(p);
  const form = normForm(p.filing.form);
  const cik = normCik(p.filing.cik) || null;
  const ciks = [...new Set([...(p.filing.ciks ?? []).map(normCik), ...(cik ? [cik] : [])].filter(Boolean))];
  const existing = await store.findByAccession(p.filing.accession);
  if (existing) {
    if (existing.status === 'new') {
      const replaced = await store.replaceNew(existing.id, {
        payload: json, payload_hash: hash, cusips, ciks,
        extractor_version: p.extractor_version ?? null, received_at: new Date().toISOString(),
      });
      if (replaced) return { status: 200, body: { id: replaced.id, status: 'new', duplicate: false, replaced: true } };
      // A reviewer changed the status between the read and conditional update.
      const current = await store.findByAccession(p.filing.accession);
      return { status: 200, body: { id: existing.id, status: current?.status ?? existing.status, duplicate: true } };
    }
    return { status: 200, body: { id: existing.id, status: existing.status, duplicate: true } };
  }
  const dup = await store.findDuplicate(cusips, hash, p.verdict.stage, form);
  const group = await store.findDealGroup({ cusips, ciks, registration_no: p.filing.registration_no ?? null, filing_date: p.filing.filing_date, stage: p.verdict.stage, tranches: p.tranches });
  const ignoredGroup = group?.group_status === 'ignored';
  const row = await store.insert({
    accession: p.filing.accession, form, filing_date: p.filing.filing_date,
    company: p.filing.company ?? null, cik, ciks,
    registration_no: p.filing.registration_no ?? null, document_url: p.filing.document_url ?? null,
    stage: p.verdict.stage, instrument_type: p.verdict.instrument_type ?? null,
    payload: json, payload_hash: hash, cusips, extractor_version: p.extractor_version ?? null,
    status: ignoredGroup ? 'ignored' : dup ? 'duplicate' : 'new', duplicate_of: dup?.id ?? null,
    deal_group_id: group?.deal_group_id ?? crypto.randomUUID(), deal_group_flags: group?.flags ?? [],
    deal_id: group?.deal_id ?? null, ignore_reason: ignoredGroup ? group?.ignore_reason ?? 'Ignored with filing group' : null,
  });
  return { status: 201, body: { id: row.id, status: row.status, duplicate: !!dup } };
}
