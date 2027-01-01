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
const toast = vi.hoisted(() => vi.fn());
vi.mock('@/lib/worldClock', () => ({ mountWorldClock: vi.fn(() => vi.fn()) }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast }) }));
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
  vi.clearAllMocks();
  auth.signIn.mockResolvedValue({});
  auth.signUp.mockResolvedValue({});
  auth.loginAsGuest.mockResolvedValue({});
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

  it.each(['Log in', 'Sign up'])('opens the %s tab', async (label) => {
    open('/auth');
    fireEvent.click(screen.getByRole('button', { name: label }));
    const panel = await screen.findByRole('dialog', { name: 'IssuePort account' });
    const tab = within(panel).getByRole('tab', { name: label });
    expect(tab).toHaveAttribute('aria-selected', 'true');
    expect(tab).toHaveAttribute('data-state', 'active');
  });

  it('has no separate Guest button or tab', async () => {
    open('/auth');
    expect(screen.queryByRole('button', { name: 'Guest' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Log in' }));
    const panel = await screen.findByRole('dialog', { name: 'IssuePort account' });
    expect(within(panel).queryByRole('tab', { name: 'Guest' })).not.toBeInTheDocument();
    expect(within(panel).getAllByRole('tab')).toHaveLength(2);
    expect(within(panel).getByRole('tablist')).toHaveClass('grid-cols-2');
    expect(within(panel).getByText('Log in or sign up')).toBeInTheDocument();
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

describe('Log in with a password or guest passcode', () => {
  async function openLogin() {
    open('/auth');
    fireEvent.click(screen.getByRole('button', { name: 'Log in' }));
    return within(await screen.findByRole('dialog', { name: 'IssuePort account' }));
  }

  function enterCredentials(panel: ReturnType<typeof within>, email: string, password: string) {
    fireEvent.change(panel.getByRole('textbox'), { target: { value: email } });
    const passwordInput = document.querySelector('input[type="password"]');
    if (!passwordInput) throw new Error('Password field not found');
    fireEvent.change(passwordInput, { target: { value: password } });
    return panel.getByRole('button', { name: 'Log in', exact: true });
  }

  it('never calls guest login after normal login succeeds', async () => {
    const panel = await openLogin();
    const submit = enterCredentials(panel, 'user@example.com', 'ordinary-password');
    fireEvent.click(submit);
    await waitFor(() => expect(window.location.pathname).toBe('/'));
    expect(auth.signIn).toHaveBeenCalledWith('user@example.com', 'ordinary-password');
    expect(auth.loginAsGuest).not.toHaveBeenCalled();
  });

  it('never calls guest login for a wrong ordinary password', async () => {
    auth.signIn.mockResolvedValue({ error: 'Invalid login credentials' });
    const panel = await openLogin();
    const submit = enterCredentials(panel, 'user@example.com', 'wrong-password');
    fireEvent.click(submit);
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Login failed', description: 'Invalid login credentials',
    })));
    expect(auth.loginAsGuest).not.toHaveBeenCalled();
    expect(submit).toBeEnabled();
  });

  it('uppercases a trimmed lower-case passcode and opens Messages', async () => {
    auth.signIn.mockResolvedValue({ error: 'Invalid login credentials' });
    const panel = await openLogin();
    const submit = enterCredentials(panel, 'guest@example.com', '  abcd-1234  ');
    fireEvent.click(submit);
    await waitFor(() => expect(window.location.pathname).toBe('/messages'));
    expect(auth.loginAsGuest).toHaveBeenCalledWith('guest@example.com', 'ABCD-1234');
    expect(auth.signIn.mock.invocationCallOrder[0]).toBeLessThan(auth.loginAsGuest.mock.invocationCallOrder[0]);
    expect(toast).toHaveBeenCalledWith({ title: 'Welcome', description: 'Read-only guest access granted.' });
  });

  it('shows the combined message when password and passcode attempts fail', async () => {
    auth.signIn.mockResolvedValue({ error: 'Invalid login credentials' });
    auth.loginAsGuest.mockResolvedValue({ error: 'Invalid email or passcode' });
    const panel = await openLogin();
    fireEvent.click(enterCredentials(panel, 'guest@example.com', 'ABCD-1234'));
    await waitFor(() => expect(toast).toHaveBeenCalledWith({
      title: 'Login failed', description: 'Invalid email, password or passcode.', variant: 'destructive',
    }));
    expect(toast).toHaveBeenCalledTimes(1);
  });

  it('shows the guest function message for too many attempts', async () => {
    auth.signIn.mockResolvedValue({ error: 'Invalid login credentials' });
    auth.loginAsGuest.mockResolvedValue({ error: 'Too many attempts. Try again later.' });
    const panel = await openLogin();
    fireEvent.click(enterCredentials(panel, 'guest@example.com', 'ABCD-1234'));
    await waitFor(() => expect(toast).toHaveBeenCalledWith({
      title: 'Login failed', description: 'Too many attempts. Try again later.', variant: 'destructive',
    }));
    expect(toast).toHaveBeenCalledTimes(1);
  });

  it('signs in normally when an account password has the passcode shape', async () => {
    const panel = await openLogin();
    fireEvent.click(enterCredentials(panel, 'user@example.com', 'ABCD-1234'));
    await waitFor(() => expect(window.location.pathname).toBe('/'));
    expect(auth.signIn).toHaveBeenCalledWith('user@example.com', 'ABCD-1234');
    expect(auth.loginAsGuest).not.toHaveBeenCalled();
  });

  it('re-enables Log in when an attempt throws', async () => {
    auth.signIn.mockRejectedValue(new Error('Network error'));
    auth.loginAsGuest.mockRejectedValue(new Error('Too many attempts. Try again later.'));
    const panel = await openLogin();
    const submit = enterCredentials(panel, 'guest@example.com', 'ABCD-1234');
    fireEvent.click(submit);
    await waitFor(() => expect(submit).toBeEnabled());
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ description: 'Too many attempts. Try again later.' }));
  });
});
