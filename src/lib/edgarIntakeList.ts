/** EDGAR intake list: Finder-style date groups, date filters, sorting and the 24-hour ignored-record window. Pure, no UI. */

/** Mirrors IGNORED_RETENTION_MS in supabase/functions/edgar-intake/handler.ts. */
export const IGNORED_RETENTION_MS = 24 * 60 * 60 * 1000;

export type DateGroup = 'Today' | 'Yesterday' | 'Previous 7 days' | 'Previous 30 days' | 'Earlier';
export const DATE_GROUPS: DateGroup[] = ['Today', 'Yesterday', 'Previous 7 days', 'Previous 30 days', 'Earlier'];
export type DateFilter = 'all' | 'today' | 'yesterday' | '7d' | '30d' | 'custom';

/** A YYYY-MM-DD filing date as a local calendar day. */
const localDay = (ymd: string) => { const [y, m, d] = ymd.split('-').map(Number); return new Date(y, m - 1, d); };
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
/** Whole calendar days between the filing day and today in the viewer's local time (DST-safe). */
export function daysAgo(ymd: string, now: Date): number {
  const a = localDay(ymd), b = startOfDay(now);
  return Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86_400_000);
}

export function dateGroup(ymd: string | null, now: Date): DateGroup {
  if (!ymd) return 'Earlier';
  const n = daysAgo(ymd, now);
  if (n <= 0) return 'Today';
  if (n === 1) return 'Yesterday';
  if (n <= 7) return 'Previous 7 days';
  if (n <= 30) return 'Previous 30 days';
  return 'Earlier';
}

export function matchesDateFilter(ymd: string | null, f: DateFilter, now: Date, range?: { from?: string; to?: string }): boolean {
  if (f === 'all') return true;
  if (!ymd) return false;
  const n = daysAgo(ymd, now);
  if (f === 'today') return n <= 0;
  if (f === 'yesterday') return n === 1;
  if (f === '7d') return n <= 7;
  if (f === '30d') return n <= 30;
  return (!range?.from || ymd >= range.from) && (!range?.to || ymd <= range.to);
}

export interface ListRow { status: string; reviewed_at: string | null }
/** Ignored rows past the 24-hour window are hidden at once, even before the server clean-up runs. */
export const ignoredExpired = (r: ListRow, now: Date) =>
  r.status === 'ignored' && !!r.reviewed_at && now.getTime() - new Date(r.reviewed_at).getTime() > IGNORED_RETENTION_MS;
/** Whole hours (rounded up) until an ignored row is deleted, or null when not ignored. */
export const hoursUntilDeletion = (r: ListRow, now: Date) =>
  r.status !== 'ignored' || !r.reviewed_at ? null
    : Math.max(0, Math.ceil((new Date(r.reviewed_at).getTime() + IGNORED_RETENTION_MS - now.getTime()) / 3_600_000));
export const canToggleIgnore = (status: string) => status !== 'linked' && status !== 'duplicate';

export type SortKey = 'filed' | 'issuer' | 'form' | 'stage' | 'size' | 'status';
export interface Sort { key: SortKey; dir: 'asc' | 'desc' }
export const DEFAULT_SORT: Sort = { key: 'filed', dir: 'desc' };
/** Clicking the active header flips direction; a new header starts newest/largest first for dates and sizes, A→Z otherwise. */
export const nextSort = (s: Sort, key: SortKey): Sort =>
  s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: key === 'filed' || key === 'size' ? 'desc' : 'asc' };

export function sortRows<T>(rows: T[], s: Sort, value: (r: T, k: SortKey) => string | number | null): T[] {
  const m = s.dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = value(a, s.key), y = value(b, s.key);
    if (x == null && y == null) return 0;
    if (x == null) return 1;
    if (y == null) return -1;
    return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { sensitivity: 'base', numeric: true })) * m;
  });
}

/** Groups in display order (reversed when filed is sorted oldest first); empty groups are dropped. */
export function groupByDate<T>(rows: T[], filed: (r: T) => string | null, now: Date, dir: 'asc' | 'desc' = 'desc'): { group: DateGroup; rows: T[] }[] {
  const order = dir === 'desc' ? DATE_GROUPS : [...DATE_GROUPS].reverse();
  return order.map(group => ({ group, rows: rows.filter(r => dateGroup(filed(r), now) === group) })).filter(g => g.rows.length);
}
