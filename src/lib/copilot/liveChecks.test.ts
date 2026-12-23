import { describe, expect, it, vi } from 'vitest';
import { askText, getCheckerStatus, onCheckerStepRequest, openDealChecker, publishCheckerStatus, tally, toLiveChecks } from './liveChecks';
import { tallyChecks, type CheckItem } from '@/lib/bdt-bridge';

describe('Deal Checker → Co-Pilot hand-off', () => {
  it('asks for an approval-gated fix, naming the check and its source', () => {
    const t = askText({ l: 'fail', t: 'Coupon missing', d: 'Interest rate empty', src: 'bdt' });
    expect(t).toContain('fail');
    expect(t).toContain('"Coupon missing"');
    expect(t).toContain('term-editor approval');
  });
  it('marks only user-ignored warnings as ignored', () => {
    const r = toLiveChecks([{ l: 'warn', t: 'a' }, { l: 'fail', t: 'b' }], () => true);
    expect(r.map(c => c.ignored)).toEqual([true, undefined]);
  });
});

describe('Deal Checker → top bar status', () => {
  it('carries the checker\'s full tallies, not the 120-check Co-Pilot share', () => {
    const checks: CheckItem[] = Array.from({ length: 150 }, (_, i) => ({ l: 'fail', t: `f${i}` }));
    expect(tally(toLiveChecks(checks, () => false)).fail).toBe(120);
    publishCheckerStatus('d1', { tally: tallyChecks(checks), open: () => {} });
    expect(getCheckerStatus('d1')?.tally.fail).toBe(150);
    publishCheckerStatus('d1', null);
    expect(getCheckerStatus('d1')).toBeUndefined();          // cleared when the checker goes away
  });
  it('runs the bar\'s own show/hide action on each click and never changes step', () => {
    const toggle = vi.fn(), step = vi.fn();
    const off = onCheckerStepRequest(step);
    publishCheckerStatus('d3', { tally: { pass: 0, warn: 0, fail: 1 }, open: toggle });
    openDealChecker('d3'); openDealChecker('d3');
    expect(toggle).toHaveBeenCalledTimes(2);
    expect(step).not.toHaveBeenCalled();
    off(); publishCheckerStatus('d3', null);
    expect(() => openDealChecker('d3')).not.toThrow();       // no checker mounted: nothing to show
  });
});
