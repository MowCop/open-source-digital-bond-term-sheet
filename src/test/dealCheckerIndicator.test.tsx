import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import DealCheckerIndicator from '@/components/DealCheckerIndicator';
import { setCopilotFocus } from '@/lib/copilot/focus';
import { publishCheckerStatus, registerCheckerPanel } from '@/lib/copilot/liveChecks';

const focus = (kind: 'deal' | 'update' = 'deal') => setCopilotFocus({ kind, dealId: 'deal-1', label: 'Acme', context: '' });
const publish = (pass: number, warn: number, fail: number, open = vi.fn()) => { publishCheckerStatus('deal-1', { tally: { pass, warn, fail }, open }); return open; };
const light = () => screen.getByRole('button');

afterEach(() => { act(() => { setCopilotFocus(null); publishCheckerStatus('deal-1', null); }); cleanup(); });

describe('top-bar Deal Checker light', () => {
  it('is red on any fail, amber on any warning, otherwise green, with the detail only in the label', () => {
    focus(); publish(40, 16, 1);
    render(<DealCheckerIndicator />);
    expect(light()).toHaveAttribute('data-light', 'red');
    expect(light()).toHaveAccessibleName('Deal Checker: 1 fail, 16 warnings');
    expect(light()).toHaveTextContent(/^Deal Checker$/);          // no count text on screen
    act(() => { publish(40, 3, 0); });
    expect(light()).toHaveAttribute('data-light', 'amber');
    expect(light()).toHaveAccessibleName('Deal Checker: 3 warnings');
    act(() => { publish(57, 0, 0); });
    expect(light()).toHaveAttribute('data-light', 'green');
    expect(light()).toHaveAccessibleName('Deal Checker: all clear');
  });
  it('is hidden with no deal in focus, a non-deal focus, or before the checker has counted', () => {
    publish(1, 0, 1);
    render(<DealCheckerIndicator />);
    expect(screen.queryByRole('button')).toBeNull();               // counts exist, nothing in focus
    act(() => focus('update'));
    expect(screen.queryByRole('button')).toBeNull();
    act(() => { focus(); publishCheckerStatus('deal-1', null); });
    expect(screen.queryByRole('button')).toBeNull();               // in focus, no counts yet
    act(() => { publish(1, 0, 1); });
    expect(light()).toBeInTheDocument();
  });
  it('runs the checker\'s own open action once on click', () => {
    focus();
    const open = publish(0, 0, 2);
    const off = registerCheckerPanel('deal-1', { open, onScreen: () => true });
    render(<DealCheckerIndicator />);
    fireEvent.click(light());
    expect(open).toHaveBeenCalledTimes(1);
    off();
  });
});
