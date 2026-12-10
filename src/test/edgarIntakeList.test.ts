import { describe, expect, it } from 'vitest';
import { dateGroup, groupByDate, matchesDateFilter, ignoredExpired, hoursUntilDeletion, canToggleIgnore, nextSort, sortRows, DEFAULT_SORT } from '@/lib/edgarIntakeList';

const now = new Date(2026, 11, 10, 9, 30); // 10 Dec 2026, local time

describe('EDGAR intake date grouping', () => {
  it('puts filing dates under Finder-style headers in local time', () => {
    expect(dateGroup('2026-12-10', now)).toBe('Today');
    expect(dateGroup('2026-12-09', now)).toBe('Yesterday');
    expect(dateGroup('2026-12-08', now)).toBe('Previous 7 days');
    expect(dateGroup('2026-12-03', now)).toBe('Previous 7 days');
    expect(dateGroup('2026-12-02', now)).toBe('Previous 30 days');
    expect(dateGroup('2026-11-10', now)).toBe('Previous 30 days');
    expect(dateGroup('2026-11-09', now)).toBe('Earlier');
    expect(dateGroup(null, now)).toBe('Earlier');
  });
  it('groups in order with counts, reversed when oldest first, dropping empty groups', () => {
    const rows = ['2026-12-10', '2026-12-10', '2026-12-09', '2025-01-01'].map(filing_date => ({ filing_date }));
    const g = groupByDate(rows, r => r.filing_date, now);
    expect(g.map(x => [x.group, x.rows.length])).toEqual([['Today', 2], ['Yesterday', 1], ['Earlier', 1]]);
    expect(groupByDate(rows, r => r.filing_date, now, 'asc').map(x => x.group)).toEqual(['Earlier', 'Yesterday', 'Today']);
  });
  it('filters by date range', () => {
    expect(matchesDateFilter('2026-12-09', 'yesterday', now)).toBe(true);
    expect(matchesDateFilter('2026-12-10', 'yesterday', now)).toBe(false);
    expect(matchesDateFilter('2026-12-03', '7d', now)).toBe(true);
    expect(matchesDateFilter('2026-12-02', '7d', now)).toBe(false);
    expect(matchesDateFilter('2026-12-05', 'custom', now, { from: '2026-12-05', to: '2026-12-06' })).toBe(true);
    expect(matchesDateFilter('2026-12-07', 'custom', now, { from: '2026-12-05', to: '2026-12-06' })).toBe(false);
  });
  it('sorts newest first by default and flips on a second click', () => {
    const rows = [{ d: '2026-12-01' }, { d: '2026-12-09' }];
    expect(sortRows(rows, DEFAULT_SORT, r => r.d).map(r => r.d)).toEqual(['2026-12-09', '2026-12-01']);
    expect(nextSort(DEFAULT_SORT, 'filed')).toEqual({ key: 'filed', dir: 'asc' });
    expect(nextSort(DEFAULT_SORT, 'issuer')).toEqual({ key: 'issuer', dir: 'asc' });
  });
});

describe('ignored records 24-hour window', () => {
  const H = 3600_000;
  const at = (ms: number) => new Date(now.getTime() - ms).toISOString();
  it('hides ignored rows only after 24 hours and shows the hours left', () => {
    expect(ignoredExpired({ status: 'ignored', reviewed_at: at(24 * H) }, now)).toBe(false);
    expect(ignoredExpired({ status: 'ignored', reviewed_at: at(24 * H + 1) }, now)).toBe(true);
    expect(ignoredExpired({ status: 'new', reviewed_at: at(48 * H) }, now)).toBe(false);
    expect(hoursUntilDeletion({ status: 'ignored', reviewed_at: at(2.5 * H) }, now)).toBe(22);
    expect(hoursUntilDeletion({ status: 'new', reviewed_at: null }, now)).toBeNull();
  });
  it('cannot ignore linked or duplicate records from the list', () => {
    expect(canToggleIgnore('linked')).toBe(false);
    expect(canToggleIgnore('duplicate')).toBe(false);
    expect(canToggleIgnore('new')).toBe(true);
    expect(canToggleIgnore('ignored')).toBe(true);
  });
});
