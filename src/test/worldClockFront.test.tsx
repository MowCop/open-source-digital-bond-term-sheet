import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AuthPage from '@/pages/AuthPage';
import { shouldOpenPanel } from '@/components/WorldClockFront';

const auth = vi.hoisted(() => ({
  signIn: vi.fn(), signUp: vi.fn(), loginAsGuest: vi.fn(), signInWithMicrosoft: vi.fn(), clearGuestSession: vi.fn(),
  loading: false, session: null,
}));
vi.mock('@/lib/worldClock', () => ({ mountWorldClock: vi.fn(() => vi.fn()) }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { functions: { invoke: vi.fn() } },
}));

// A real browser router, so removing the error from the address changes window.location too.
function open(url: string) {
  window.history.replaceState({}, '', url);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <BrowserRouter><AuthPage /></BrowserRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ external: { azure: true } }) })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('shouldOpenPanel', () => {
  it.each([
    ['?next=/deals', '', true],
    ['?error=access_denied', '', true],
    ['', '#error=access_denied', true],
    ['', '', false],
    ['?mode=login', '#access_token=token', false],
  ])('handles search %s and hash %s', (search, hash, expected) => {
    expect(shouldOpenPanel(search, hash)).toBe(expected);
  });
});

describe('IssuePort front page', () => {
  it('shows the NASA imagery credit', () => {
    open('/auth');
    expect(screen.getByText('Imagery: NASA Earth Observatory')).toBeVisible();
  });

  it.each(['Log in', 'Sign up', 'Guest'])('opens the %s tab', async (label) => {
    open('/auth');
    fireEvent.click(screen.getByRole('button', { name: label }));
    const panel = await screen.findByRole('dialog', { name: 'IssuePort account' });
    const tab = within(panel).getByRole('tab', { name: label });
    expect(tab).toHaveAttribute('aria-selected', 'true');
    expect(tab).toHaveAttribute('data-state', 'active');
  });

  it('shows a cancelled Microsoft sign-in, and keeps showing it once the error leaves the URL', async () => {
    open('/auth?error=access_denied');
    await waitFor(() => expect(window.location.search).toBe(''));
    const panel = screen.getByRole('dialog', { name: 'IssuePort account' });
    expect(within(panel).getByRole('alert')).toHaveTextContent('Microsoft sign-in was cancelled.');
    // Still there after the provider check has re-rendered the page.
    await within(panel).findByRole('button', { name: 'Continue with Microsoft' });
    expect(within(panel).getByRole('alert')).toHaveTextContent('Microsoft sign-in was cancelled.');
  });

  it('offers Microsoft after clicking Log in when the provider is available', async () => {
    open('/auth');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Log in' }));
    const panel = await screen.findByRole('dialog', { name: 'IssuePort account' });
    expect(await within(panel).findByRole('button', { name: 'Continue with Microsoft' })).toBeEnabled();
  });
});
