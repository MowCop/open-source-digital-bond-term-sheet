import { describe, expect, it } from 'vitest';
import { edgarPipelineStatus, latestDueSchedule, type EdgarPipelineRun } from '@/lib/edgarPipelineStatus';

const run = (finished_at: string, patch: Partial<EdgarPipelineRun> = {}): EdgarPipelineRun => ({
  id: 'run', received_at: finished_at, finished_at, window_from: '2026-12-09T14:00:00Z', window_to: finished_at,
  filings_listed: 100, opened: 100, passed: 12, review: 0, rejected: 88,
  deferred: 0, errors: 0, reject_reasons: { not_bond: 88 }, sent: 12, stored: 10,
  replaced: 1, already_reviewed: 1, failed: 0, ...patch,
});

describe('EDGAR pipeline freshness', () => {
  it('is grey before any runs', () => {
    expect(edgarPipelineStatus([], new Date('2026-12-10T15:00:00Z')).colour).toBe('grey');
  });
  for (const [scheduled, due, before, previous] of [
    ['2026-12-10T14:00:00Z', '2026-12-10T15:00:00Z', '2026-12-10T14:59:59Z', '2026-12-09T22:34:00Z'],
    ['2026-12-10T22:30:00Z', '2026-12-10T23:30:00Z', '2026-12-10T23:29:59Z', '2026-12-10T14:34:00Z'],
  ]) {
    it(`keeps the previous run green until the allowance ends at ${due}`, () => {
      expect(edgarPipelineStatus([run(previous)], new Date(before)).colour).toBe('green');
    });
    it(`turns red at ${due} if that scheduled run is missing`, () => {
      const status = edgarPipelineStatus([run(previous)], new Date(due));
      expect(status.colour).toBe('red');
      expect(status.scheduledAt.toISOString()).toBe(new Date(scheduled).toISOString());
    });
    it(`is green at ${due} for a run finished since ${scheduled}`, () => {
      expect(edgarPipelineStatus([run(scheduled)], new Date(due)).colour).toBe('green');
      const duringAllowance = new Date(Date.parse(scheduled) + 34 * 60_000).toISOString();
      expect(edgarPipelineStatus([run(duringAllowance)], new Date(due)).colour).toBe('green');
    });
    for (const key of ['deferred', 'errors', 'failed'] as const) {
      it(`is amber at ${due} when ${key} is positive`, () => {
        expect(edgarPipelineStatus([run(scheduled, { [key]: 12 })], new Date(due)).colour).toBe('amber');
      });
    }
  }
  it('reports deferred filings and never treats unknown counters as zero', () => {
    const now = new Date('2026-12-10T15:00:00Z');
    expect(edgarPipelineStatus([run('2026-12-10T14:34:00Z', { deferred: 12 })], now).detail).toBe('12 filings left for the next run');
    expect(edgarPipelineStatus([run('2026-12-10T14:34:00Z', { errors: null })], now).colour).toBe('amber');
  });
  it('uses London summer time for both schedule boundaries', () => {
    expect(latestDueSchedule(new Date('2026-07-10T14:00:00Z')).toISOString()).toBe('2026-07-10T13:00:00.000Z');
    expect(latestDueSchedule(new Date('2026-07-10T22:30:00Z')).toISOString()).toBe('2026-07-10T21:30:00.000Z');
  });
  it('handles both DST transition days', () => {
    expect(latestDueSchedule(new Date('2026-03-29T14:00:00Z')).toISOString()).toBe('2026-03-29T13:00:00.000Z');
    expect(latestDueSchedule(new Date('2026-10-25T15:00:00Z')).toISOString()).toBe('2026-10-25T14:00:00.000Z');
  });
  it('selects the newest completion, not receipt order; ignores future completions', () => {
    const now = new Date('2026-12-10T15:00:00Z');
    expect(edgarPipelineStatus([run('2026-12-09T22:34:00Z'), run('2026-12-10T14:34:00Z')], now).colour).toBe('green');
    expect(edgarPipelineStatus([run('2026-12-10T22:34:00Z'), run('2026-12-09T22:34:00Z')], now).colour).toBe('red');
  });
});