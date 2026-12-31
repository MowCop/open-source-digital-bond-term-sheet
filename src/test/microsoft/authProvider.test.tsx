import { StrictMode, useEffect } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import RequireAuth from '@/components/RequireAuth';
import { MICROSOFT_RELEASED } from '@/lib/microsoftSignIn';

type Account = { status: string; name: string; organization: string | null; roles: string[]; needsDetails?: boolean };
const m = vi.hoisted(() => ({
  emit: null as null | ((event: string, session: any) => void),
  stored: null as any,
  accounts: {} as Record<string, any>,
  getUser: vi.fn(), getSession: vi.fn(), profile: vi.fn(), roles: vi.fn(), details: vi.fn(), unsubscribe: vi.fn(),
}));
vi.mock('@/integrations/lovable', () => ({ lovableAuth: { signInWithOAuth: vi.fn() } }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: {
      onAuthStateChange: (callback: any) => { m.emit = callback; return { data: { subscription: { unsubscribe: m.unsubscribe } } }; },
      getUser: m.getUser, getSession: m.getSession, signOut: vi.fn(),
    },
    from: (table: string) => ({
      select: () => ({
        eq: (_column: string, uid: string) => table === 'profiles' ? { maybeSingle: () => m.profile(uid) } : m.roles(uid),
      }),
    }),
    rpc: m.details,
    functions: { invoke: vi.fn(async () => ({})) },
  },
}));

const APPROVED: Account = { status: 'approved', name: 'Alex Banker', organization: 'Northwind Bank', roles: ['syndicate_admin'] };
const session = (id: string, token = 'first') => ({ access_token: token, user: { id, email: `${id}@example.test`, user_metadata: {} } });
const deferred = <T,>() => { let resolve!: (value: T) => void; const promise = new Promise<T>(r => { resolve = r; }); return { promise, resolve }; };
// Auth events run their work on a zero timeout, so let that and the answers settle.
const settle = () => act(async () => { for (let i = 0; i < 3; i++) await new Promise(r => setTimeout(r, 0)); });
const emit = async (event: string, value: any) => {
  if (value) m.stored = value; else m.stored = null;
  act(() => m.emit!(event, value));
};

let mounts = 0;
let protectedRenders: string[] = [];
let seen: { user?: string; roles: string[]; loading: boolean }[] = [];
function Probe() {
  const a = useAuth();
  seen.push({ user: a.authUser?.id, roles: a.roles, loading: a.loading });
  return <output data-testid="auth">{JSON.stringify({ user: a.authUser?.id ?? null, token: a.session?.access_token ?? null, status: a.profileStatus, name: a.profileName, org: a.profileOrg, roles: a.roles, details: a.microsoftSignupRequired, loading: a.loading })}</output>;
}
function Terms() {
  const { authUser } = useAuth();
  useEffect(() => { mounts++; }, []);
  protectedRenders.push(authUser?.id ?? 'none');
  return <input aria-label="Coupon" defaultValue="" />;
}
const auth = () => JSON.parse(screen.getByTestId('auth').textContent!);
const coupon = () => screen.getByLabelText('Coupon') as HTMLInputElement;
const tree = () => <AuthProvider><Probe /><MemoryRouter><Routes>
  <Route path="/auth" element={<p>Login screen</p>} />
  <Route path="/" element={<RequireAuth><Terms /></RequireAuth>} />
</Routes></MemoryRouter></AuthProvider>;
async function openApp() {
  m.stored = session('alex');
  render(tree());
  await settle();
  fireEvent.change(coupon(), { target: { value: '4.125' } });
}

beforeEach(() => {
  mounts = 0; protectedRenders = []; seen = []; m.stored = null; localStorage.clear();
  m.accounts = { alex: APPROVED, sam: { status: 'approved', name: 'Sam Vendor', organization: 'Other Bank', roles: ['vendor_user'] } };
  m.getUser.mockReset().mockImplementation(async () => ({ data: { user: m.stored?.user ?? null }, error: null }));
  m.getSession.mockReset().mockImplementation(async () => ({ data: { session: m.stored }, error: null }));
  m.profile.mockReset().mockImplementation(async (uid: string) => ({ data: m.accounts[uid], error: null }));
  m.roles.mockReset().mockImplementation(async (uid: string) => ({ data: m.accounts[uid].roles.map((role: string) => ({ role })), error: null }));
  m.details.mockReset().mockImplementation(async () => ({ data: m.accounts[m.stored.user.id].needsDetails === true, error: null }));
});
afterEach(cleanup);

describe('events for the user already loaded', () => {
  it.each(['SIGNED_IN', 'TOKEN_REFRESHED', 'USER_UPDATED', 'INITIAL_SESSION'])('%s refreshes without unmounting unsaved input', async event => {
    await openApp();
    const input = coupon();
    seen = [];
    await emit(event, session('alex', 'renewed'));
    expect(coupon()).toBe(input);
    await settle();
    expect(coupon()).toBe(input);
    expect(input).toHaveValue('4.125');
    expect(mounts).toBe(1);
    expect(seen.some(s => s.loading)).toBe(false);
    expect(auth()).toMatchObject({ token: 'renewed', status: 'approved', roles: ['syndicate_admin'] });
  });

  it('a background refresh still picks up changed access', async () => {
    await openApp();
    m.accounts.alex = { ...APPROVED, status: 'rejected', roles: [] };
    await emit('TOKEN_REFRESHED', session('alex', 'renewed'));
    await settle();
    expect(screen.getByText('Access denied')).toBeInTheDocument();
    expect(auth().roles).toEqual([]);
  });

  it.each([
    ['getUser returns an error', () => m.getUser.mockResolvedValue({ data: { user: null }, error: new Error('offline') })],
    ['getUser throws', () => m.getUser.mockRejectedValue(new Error('offline'))],
    ['the profile read fails', () => m.profile.mockResolvedValue({ data: null, error: new Error('offline') })],
    ['the roles read throws', () => m.roles.mockRejectedValue(new Error('offline'))],
    ['the details check fails', () => m.details.mockResolvedValue({ data: null, error: new Error('offline') })],
  ])('keeps an approved user in the app when %s', async (_name, fail) => {
    await openApp();
    const input = coupon();
    fail();
    await emit('SIGNED_IN', session('alex'));
    await settle();
    expect(coupon()).toBe(input);
    expect(input).toHaveValue('4.125');
    expect(auth()).toMatchObject({ user: 'alex', status: 'approved', roles: ['syndicate_admin'], details: false, loading: false });
  });

  it('keeps the details step when its background refresh fails', async () => {
    m.accounts.alex = { status: 'pending', name: 'Alex Banker', organization: null, roles: [], needsDetails: true };
    m.stored = session('alex');
    render(tree());
    await settle();
    m.details.mockResolvedValue({ data: null, error: new Error('offline') });
    await emit('SIGNED_IN', session('alex'));
    await settle();
    expect(screen.getByLabelText('Organization')).toBeInTheDocument();
    expect(auth().details).toBe(true);
  });

  it('an older, slower refresh does not overwrite a newer one', async () => {
    await openApp();
    const slow = deferred<any>();
    m.profile.mockImplementationOnce(() => slow.promise);
    await emit('SIGNED_IN', session('alex'));
    await settle();
    m.accounts.alex = { ...APPROVED, name: 'New name' };
    await emit('USER_UPDATED', session('alex'));
    await settle();
    slow.resolve({ data: { ...APPROVED, name: 'Old name' }, error: null });
    await settle();
    expect(auth().name).toBe('New name');
  });
});

describe('changing user', () => {
  it('shows loading and never the previous user\'s roles', async () => {
    await openApp();
    const slow = deferred<any>();
    m.profile.mockImplementationOnce(() => slow.promise);
    seen = []; protectedRenders = [];
    await emit('SIGNED_IN', session('sam'));
    expect(screen.queryByLabelText('Coupon')).not.toBeInTheDocument();
    expect(auth()).toMatchObject({ user: 'sam', status: null, name: null, org: null, roles: [], loading: true });
    await settle();
    expect(auth().loading).toBe(true);
    expect(protectedRenders).toEqual([]);
    slow.resolve({ data: m.accounts.sam, error: null });
    await settle();
    expect(auth()).toMatchObject({ user: 'sam', name: 'Sam Vendor', roles: ['vendor_user'], loading: false });
    expect(seen.filter(s => s.user === 'sam').flatMap(s => s.roles)).not.toContain('syndicate_admin');
    expect(coupon()).toHaveValue('');
  });

  it('ignores a late answer for the previous user', async () => {
    m.stored = session('alex');
    const late = deferred<any>();
    m.profile.mockImplementationOnce(() => late.promise);
    render(tree());
    await settle();
    await emit('SIGNED_IN', session('sam'));
    await settle();
    late.resolve({ data: APPROVED, error: null });
    await settle();
    expect(auth()).toMatchObject({ user: 'sam', name: 'Sam Vendor', roles: ['vendor_user'], loading: false });
  });

  it('a late failure for the previous user does not end the new user\'s loading', async () => {
    m.stored = session('alex');
    const lateAlex = deferred<any>(), slowSam = deferred<any>();
    m.profile.mockImplementationOnce(() => lateAlex.promise).mockImplementationOnce(() => slowSam.promise);
    render(tree());
    await settle();
    await emit('SIGNED_IN', session('sam'));
    await settle();
    lateAlex.resolve({ data: null, error: new Error('offline') });
    await settle();
    expect(auth()).toMatchObject({ user: 'sam', status: null, loading: true });
    slowSam.resolve({ data: m.accounts.sam, error: null });
    await settle();
    expect(auth()).toMatchObject({ status: 'approved', loading: false });
  });
});

describe('signing out', () => {
  it('clears everything and returns to login', async () => {
    await openApp();
    await emit('SIGNED_OUT', null);
    expect(auth()).toEqual({ user: null, token: null, status: null, name: null, org: null, roles: [], details: false, loading: false });
    expect(screen.getByText('Login screen')).toBeInTheDocument();
  });

  it('mid-load ends loading and ignores the late answer', async () => {
    m.stored = session('alex');
    const late = deferred<any>();
    m.profile.mockImplementationOnce(() => late.promise);
    render(tree());
    await settle();
    await emit('SIGNED_OUT', null);
    expect(auth().loading).toBe(false);
    late.resolve({ data: APPROVED, error: null });
    await settle();
    expect(auth()).toMatchObject({ user: null, status: null, roles: [], loading: false });
    expect(protectedRenders).toEqual([]);
  });

  it('is not undone by a session read that started earlier', async () => {
    const read = deferred<any>();
    m.getSession.mockImplementationOnce(() => read.promise);
    render(tree());
    await emit('SIGNED_OUT', null);
    read.resolve({ data: { session: session('alex') }, error: null });
    await settle();
    expect(auth()).toMatchObject({ user: null, loading: false });
  });
});

describe('first load', () => {
  it.each([
    ['getUser throws', () => m.getUser.mockRejectedValue(new Error('offline'))],
    ['getUser returns an error', () => m.getUser.mockResolvedValue({ data: { user: null }, error: new Error('offline') })],
    ['the verified user differs', () => m.getUser.mockResolvedValue({ data: { user: { id: 'sam' } }, error: null })],
    ['the profile read fails', () => m.profile.mockResolvedValue({ data: null, error: new Error('offline') })],
    ['the roles read fails', () => m.roles.mockResolvedValue({ data: null, error: new Error('offline') })],
    ['the details check throws', () => m.details.mockRejectedValue(new Error('offline'))],
  ])('stays pending with no roles when %s', async (_name, fail) => {
    fail();
    m.stored = session('alex');
    render(tree());
    await settle();
    expect(auth()).toMatchObject({ user: 'alex', status: 'pending', roles: [], details: false, loading: false });
    expect(screen.getByText('Account pending approval')).toBeInTheDocument();
    expect(protectedRenders).toEqual([]);
  });

  it('recovers on the next event after a failed first load', async () => {
    m.profile.mockResolvedValueOnce({ data: null, error: new Error('offline') });
    m.stored = session('alex');
    render(tree());
    await settle();
    await emit('SIGNED_IN', session('alex'));
    await settle();
    expect(auth()).toMatchObject({ status: 'approved', roles: ['syndicate_admin'] });
    expect(coupon()).toBeInTheDocument();
  });

  it('ends loading at login when getSession throws', async () => {
    m.getSession.mockRejectedValue(new Error('storage unavailable'));
    render(tree());
    await settle();
    expect(auth().loading).toBe(false);
    expect(screen.getByText('Login screen')).toBeInTheDocument();
  });

  it('completes when React mounts effects twice', async () => {
    m.stored = session('alex');
    render(<StrictMode>{tree()}</StrictMode>);
    await settle();
    expect(auth()).toMatchObject({ status: 'approved', loading: false });
  });
});

it('a new Microsoft user goes from loading to the details step without protected content', async () => {
  expect(MICROSOFT_RELEASED).toBe(false);
  await openApp();
  await emit('SIGNED_OUT', null);
  protectedRenders = [];
  cleanup();
  render(tree());
  await settle();
  m.accounts.nina = { status: 'pending', name: 'Nina New', organization: null, roles: [], needsDetails: true };
  const details = deferred<any>();
  m.details.mockImplementationOnce(() => details.promise);
  await emit('SIGNED_IN', session('nina'));
  await settle();
  expect(auth().loading).toBe(true);
  expect(screen.queryByText('Account pending approval')).not.toBeInTheDocument();
  details.resolve({ data: true, error: null });
  await settle();
  expect(auth()).toMatchObject({ status: 'pending', roles: [], details: true, loading: false });
  expect(protectedRenders).toEqual([]);
});
