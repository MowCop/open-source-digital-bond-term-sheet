import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import CopilotLauncher from './CopilotLauncher';

afterEach(cleanup);
describe('Co-Pilot Escape dismissal', () => {
  it('closes only Co-Pilot, retaining the active deal and its draft', () => {
    const collapseDeal = vi.fn();
    window.addEventListener('keydown', collapseDeal);
    render(<CopilotLauncher focus="Sasol"><textarea aria-label="Draft" defaultValue="My Sasol draft" /></CopilotLauncher>);
    const launcher = screen.getByRole('button', { name: 'Deal Co-Pilot, focus Sasol' });
    fireEvent.click(launcher);
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Draft' }), { key: 'Escape' });
    expect(launcher).toHaveAttribute('aria-expanded', 'false');
    expect(launcher).toHaveFocus();
    expect(collapseDeal).not.toHaveBeenCalled();
    fireEvent.click(launcher);
    expect(screen.getByRole('textbox', { name: 'Draft' })).toHaveValue('My Sasol draft');
    window.removeEventListener('keydown', collapseDeal);
  });
  it('leaves an expanded draft dialog to handle Escape first', () => {
    render(<CopilotLauncher focus="Sasol"><div role="dialog" aria-label="Expanded draft" /></CopilotLauncher>);
    const launcher = screen.getByRole('button', { name: 'Deal Co-Pilot, focus Sasol' });
    fireEvent.click(launcher);
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(launcher).toHaveAttribute('aria-expanded', 'true');
  });
});