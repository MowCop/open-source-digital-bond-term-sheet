import { describe, expect, it, vi } from 'vitest';
import { askText, getCheckerStatus, onCheckerStepRequest, openDealChecker, publishCheckerStatus, registerCheckerPanel, tally, toLiveChecks } from './liveChecks';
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
  const panel = (onScreen: boolean) => ({ open: vi.fn(), onScreen: () => onScreen });
  it('carries the checker\'s full tallies, not the 120-check Co-Pilot share', () => {
    const checks: CheckItem[] = Array.from({ length: 150 }, (_, i) => ({ l: 'fail', t: `f${i}` }));
    expect(tally(toLiveChecks(checks, () => false)).fail).toBe(120);
    publishCheckerStatus('d1', { tally: tallyChecks(checks), open: () => {} });
    expect(getCheckerStatus('d1')?.tally.fail).toBe(150);
    publishCheckerStatus('d1', null);
    expect(getCheckerStatus('d1')).toBeUndefined();          // cleared when the checker goes away
  });
  it('keeps the counts when another checker panel for the deal registers', () => {
    const main = panel(true);
    publishCheckerStatus('d2', { tally: { pass: 1, warn: 2, fail: 3 }, open: main.open });
    const off = registerCheckerPanel('d2', panel(true));
    expect(getCheckerStatus('d2')?.tally).toEqual({ pass: 1, warn: 2, fail: 3 });
    off(); publishCheckerStatus('d2', null);
  });
  it('opens the panel on screen without changing step, preferring the DEAL TERMS one', () => {
    const main = panel(true), other = panel(true), step = vi.fn();
    const offs = [registerCheckerPanel('d3', other), registerCheckerPanel('d3', main), onCheckerStepRequest(step)];
    publishCheckerStatus('d3', { tally: { pass: 0, warn: 0, fail: 1 }, open: main.open });
    openDealChecker('d3');
    expect(main.open).toHaveBeenCalledTimes(1);
    expect(other.open).not.toHaveBeenCalled();
    expect(step).not.toHaveBeenCalled();
    offs.forEach(f => f()); publishCheckerStatus('d3', null);
  });
  it('opens the other panel when only that one is on screen', () => {
    const main = panel(false), other = panel(true), step = vi.fn();
    const offs = [registerCheckerPanel('d4', main), registerCheckerPanel('d4', other), onCheckerStepRequest(step)];
    publishCheckerStatus('d4', { tally: { pass: 0, warn: 1, fail: 0 }, open: main.open });
    openDealChecker('d4');
    expect(other.open).toHaveBeenCalledTimes(1);
    expect(main.open).not.toHaveBeenCalled();
    expect(step).not.toHaveBeenCalled();
    offs.forEach(f => f()); publishCheckerStatus('d4', null);
  });
  it('asks for the Bookbuilding step once, then opens DEAL TERMS, when no panel is on screen', () => {
    const main = panel(false), order: string[] = [];
    main.open.mockImplementation(() => order.push('open'));
    const offs = [registerCheckerPanel('d5', main), onCheckerStepRequest(id => order.push(`step:${id}`))];
    publishCheckerStatus('d5', { tally: { pass: 0, warn: 0, fail: 0 }, open: main.open });
    openDealChecker('d5');
    expect(order).toEqual(['step:d5', 'open']);
    offs.forEach(f => f()); publishCheckerStatus('d5', null);
  });
});
