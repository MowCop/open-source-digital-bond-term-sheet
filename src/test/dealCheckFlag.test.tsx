import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import DealCheckFlag from '@/components/DealCheckFlag';
import type { Deal } from '@/types/bond';
import { useDealChecker } from '@/hooks/useDealChecker';
import { publishCheckerStatus, tally, toLiveChecks } from '@/lib/copilot/liveChecks';
import { tallyChecks, type CheckItem } from '@/lib/bdt-bridge';

vi.mock('@/hooks/useDealChecker', () => ({ useDealChecker: vi.fn() }));
const basic = (error = 0, warning = 0) => ({
  results: [], counts: { error, warning, info: 0 },
  flag: error ? 'red' as const : warning ? 'amber' as const : 'green' as const,
  label: error ? `Deal Checker: ${error} errors` : warning ? `Deal Checker: ${warning} warnings` : 'Deal Checker: all checks passed',
});
const deal = (id = 'row-1') => ({ id } as Deal);
const publish = (fail: number, warn = 0, pass = 0, id = 'row-1') => publishCheckerStatus(id, { tally: { fail, warn, pass }, open: vi.fn() });
const dot = () => screen.getByRole('img');
const assertDot = (name: string, colour: string) => {
  expect(dot()).toHaveAccessibleName(name);
  expect(dot()).toHaveAttribute('title', name);
  expect(dot()).toHaveClass(`bg-${colour}`);
};
afterEach(() => {
  cleanup();
  publishCheckerStatus('row-1', null); publishCheckerStatus('row-2', null);
  vi.resetAllMocks();
});

describe('deal-list checker dot', () => {
  it.each([
    [0, 0, 'no issues found', 'green-500'],
    [2, 0, '2 fails', 'red-500'],
    [0, 3, '3 warnings', 'amber-400'],
    [1, 1, '1 fail, 1 warning', 'red-500'],
  ])('keeps basic colour without claiming a full pass (%i fails, %i warnings)', (fail, warn, detail, colour) => {
    vi.mocked(useDealChecker).mockReturnValue(basic(fail, warn));
    render(<DealCheckFlag deal={deal()} listRow />);
    assertDot(`Deal Checker (basic checks): ${detail}`, colour);
    expect(dot().getAttribute('aria-label')).not.toContain('all checks passed');
  });

  it('uses published fails, warnings and pass for colour and label together, then falls back on clear', () => {
    vi.mocked(useDealChecker).mockReturnValue(basic());
    render(<DealCheckFlag deal={deal()} listRow />);
    act(() => publish(2, 3));
    assertDot('Deal Checker: 2 fails, 3 warnings', 'red-500');
    act(() => publish(0, 1));
    assertDot('Deal Checker: 1 warning', 'amber-400');
    act(() => publish(0, 0, 42));
    assertDot('Deal Checker: all checks passed', 'green-500');
    act(() => publishCheckerStatus('row-1', null));
    assertDot('Deal Checker (basic checks): no issues found', 'green-500');
  });

  it('published pass overrides a red basic summary and clearing restores it', () => {
    vi.mocked(useDealChecker).mockReturnValue(basic(2));
    publish(0, 0, 20);
    render(<DealCheckFlag deal={deal()} listRow />);
    assertDot('Deal Checker: all checks passed', 'green-500');
    act(() => publishCheckerStatus('row-1', null));
    assertDot('Deal Checker (basic checks): 2 fails', 'red-500');
  });

  it('does not leak tallies between deals', () => {
    vi.mocked(useDealChecker).mockReturnValue(basic());
    publish(2); publish(0, 3, 0, 'row-2');
    render(<><DealCheckFlag deal={deal()} listRow /><DealCheckFlag deal={deal('row-2')} listRow /></>);
    expect(screen.getByRole('img', { name: 'Deal Checker: 2 fails' })).toHaveClass('bg-red-500');
    expect(screen.getByRole('img', { name: 'Deal Checker: 3 warnings' })).toHaveClass('bg-amber-400');
    act(() => publishCheckerStatus('row-1', null));
    expect(screen.getByRole('img', { name: 'Deal Checker (basic checks): no issues found' })).toHaveClass('bg-green-500');
    expect(screen.getByRole('img', { name: 'Deal Checker: 3 warnings' })).toHaveClass('bg-amber-400');
  });

  it('uses the full tally including failures beyond the 120-detail cap', () => {
    vi.mocked(useDealChecker).mockReturnValue(basic());
    const checks: CheckItem[] = [...Array.from({ length: 120 }, () => ({ l: 'pass' as const, t: 'Passed' })),
      ...Array.from({ length: 150 }, () => ({ l: 'fail' as const, t: 'Failed' }))];
    expect(tally(toLiveChecks(checks, () => false)).fail).toBe(0);
    publishCheckerStatus('row-1', { tally: tallyChecks(checks), open: vi.fn() });
    render(<DealCheckFlag deal={deal()} listRow />);
    assertDot('Deal Checker: 150 fails', 'red-500');
  });

  it('leaves non-list dots unchanged despite a published full tally', () => {
    vi.mocked(useDealChecker).mockReturnValue(basic());
    publish(2);
    render(<DealCheckFlag deal={deal()} />);
    assertDot('Deal Checker: all checks passed', 'green-500');
  });
});