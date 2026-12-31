import React, { createContext, useContext, useEffect, useRef, useState, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { lovableAuth } from '@/integrations/lovable';
import { MICROSOFT_RELEASED, rememberMicrosoftReturn, takeMicrosoftReturn, microsoftError } from '@/lib/microsoftSignIn';
import type { Session, User as AuthUser } from '@supabase/supabase-js';

export type GuestSession = {
  email: string;
  name?: string;
  dealIds: string[];
  passcodeId: string;
  expiresAt?: string;
};

export type ProfileStatus = 'pending' | 'approved' | 'rejected' | 'disabled';

interface AuthContextType {
  clearGuestSession: () => void;
  microsoftSignupRequired: boolean;
  signInWithMicrosoft: (next: string) => Promise<{ error?: string; redirected?: boolean; next?: string }>;
  completeMicrosoftSignup: (name: string, organization: string) => Promise<{ error?: string }>;
  session: Session | null;
  authUser: AuthUser | null;
  profileStatus: ProfileStatus | null;
  profileName: string | null;
  profileOrg: string | null;
  roles: string[];
  isAdmin: boolean;
  isMaster: boolean;
  isSyndicateAdmin: boolean;
  guest: GuestSession | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<{ error?: string }>;
  signUp: (email: string, password: string, name: string, organization: string, redirectTo?: string) => Promise<{ error?: string }>;
  signOut: () => Promise<void>;
  loginAsGuest: (email: string, passcode: string) => Promise<{ error?: string }>;
  refreshProfile: () => Promise<void>;
}

// Kept on globalThis so hot reloads reuse one context object (avoids provider/consumer mismatch).
const g = globalThis as { __vdrAuthContext?: React.Context<AuthContextType | null> };
const AuthContext = g.__vdrAuthContext ?? (g.__vdrAuthContext = createContext<AuthContextType | null>(null));

const GUEST_KEY = 'bondvdr.guestSession';

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [profileStatus, setProfileStatus] = useState<ProfileStatus | null>(null);
  const [profileName, setProfileName] = useState<string | null>(null);
  const [profileOrg, setProfileOrg] = useState<string | null>(null);
  const [roles, setRoles] = useState<string[]>([]);
  const [guest, setGuest] = useState<GuestSession | null>(() => {
    try {
      const raw = localStorage.getItem(GUEST_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch { return null; }
  });
  const [microsoftSignupRequired, setMicrosoftSignupRequired] = useState(false);
  const [loading, setLoading] = useState(true);

  // Who the state below belongs to. `generation` moves on every user change or
  // sign-out, so answers that arrive late for a previous user are dropped.
  const activeUser = useRef<string | null>(null);
  const loadedUser = useRef<string | null>(null);
  const firstLoadPending = useRef(false);
  const generation = useRef(0);
  const requests = useRef(0);
  const committedRequest = useRef(0);

  const loadProfile = useCallback(async (uid: string) => {
    const startedIn = generation.current;
    const request = ++requests.current;
    const [{ data: profile, error: profileError }, { data: roleRows, error: roleError }, { data: needsDetails, error: detailsError }] = await Promise.all([
      supabase.from('profiles').select('status, name, organization').eq('user_id', uid).maybeSingle(),
      supabase.from('user_roles').select('role').eq('user_id', uid),
      supabase.rpc('own_microsoft_signup_required'),
    ]);
    if (startedIn !== generation.current || uid !== activeUser.current) return;
    if (profileError || roleError || detailsError) throw profileError || roleError || detailsError;
    // A slower, older refresh must not overwrite a newer answer.
    if (request < committedRequest.current) return;
    committedRequest.current = request;
    loadedUser.current = uid;
    setMicrosoftSignupRequired(needsDetails === true);
    setProfileStatus((profile?.status as ProfileStatus) ?? 'pending');
    setProfileName(profile?.name ?? null);
    setProfileOrg(profile?.organization ?? null);
    setRoles((roleRows ?? []).map((r: { role: string }) => r.role));
  }, []);

  useEffect(() => {
    const resetProfile = () => {
      generation.current++;
      loadedUser.current = null;
      setProfileStatus(null);
      setProfileName(null);
      setProfileOrg(null);
      setRoles([]);
      setMicrosoftSignupRequired(false);
    };

    const clearUser = () => {
      resetProfile();
      activeUser.current = null;
      firstLoadPending.current = false;
      setSession(null);
      setAuthUser(null);
      setLoading(false);
    };

    const verifyAndLoad = async (uid: string, startedIn: number, firstLoad: boolean) => {
      try {
        if (startedIn !== generation.current) return;
        const { data, error } = await supabase.auth.getUser();
        if (startedIn !== generation.current) return;
        if (error || data.user?.id !== uid) throw error ?? new Error('Session could not be verified');
        await loadProfile(uid);
      } catch {
        // Fail closed until this user has loaded once; afterwards keep what is known.
        if (startedIn === generation.current && loadedUser.current !== uid) {
          setProfileStatus('pending');
          setRoles([]);
          setMicrosoftSignupRequired(false);
        }
      } finally {
        if (firstLoad && startedIn === generation.current) {
          firstLoadPending.current = false;
          setLoading(false);
        }
      }
    };

    const adoptSession = (sess: Session) => {
      const uid = sess.user.id;
      const userChanged = activeUser.current !== uid;
      if (userChanged) {
        resetProfile();
        activeUser.current = uid;
        firstLoadPending.current = true;
        setLoading(true);
      }
      setSession(sess);
      setAuthUser(sess.user);
      if (!userChanged && firstLoadPending.current) return;
      const startedIn = generation.current;
      // defer to avoid deadlock
      setTimeout(() => { void verifyAndLoad(uid, startedIn, userChanged); }, 0);
    };

    // Set up listener BEFORE getSession
    const { data: sub } = supabase.auth.onAuthStateChange((event, sess) => {
      if (sess?.user) adoptSession(sess);
      // An empty INITIAL_SESSION is not a sign-out; the getSession call below settles it.
      else if (event !== 'INITIAL_SESSION') clearUser();
    });

    const startedIn = generation.current;
    void (async () => {
      let restored: Session | null = null;
      try {
        restored = (await supabase.auth.getSession()).data.session;
      } catch { /* no readable session: continue to login */ }
      // A listener event already took over, and owns the loading state.
      if (startedIn !== generation.current) return;
      if (restored?.user) adoptSession(restored);
      else setLoading(false);
    })();

    return () => {
      sub.subscription.unsubscribe();
      generation.current++;
      activeUser.current = null;
      loadedUser.current = null;
      firstLoadPending.current = false;
    };
  }, [loadProfile]);

  const clearGuestSession = useCallback(() => { localStorage.removeItem(GUEST_KEY); setGuest(null); }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) return { error: error.message };
    // clear any guest session
    localStorage.removeItem(GUEST_KEY);
    setGuest(null);
    return {};
  }, []);

  const signUp = useCallback(async (email: string, password: string, name: string, organization: string, redirectTo?: string) => {
    const redirectUrl = redirectTo ?? `${window.location.origin}/`;
    const { data, error } = await supabase.auth.signUp({
      email, password,
      options: { emailRedirectTo: redirectUrl, data: { name, organization } },
    });
    if (error) return { error: error.message };
    // Notify project author (best effort; ignore failure)
    try {
      if (data.session) await supabase.functions.invoke('notify-author-on-signup', { body: {} });
    } catch (e) {
      console.warn('[auth] notify-author-on-signup failed', e);
    }
    return {};
  }, []);

  const signInWithMicrosoft = useCallback(async (next: string) => {
    if (!MICROSOFT_RELEASED) return { error: microsoftError('Not released') };
    rememberMicrosoftReturn(next);
    try {
      const result = await lovableAuth.signInWithOAuth('microsoft', { redirect_uri: `${window.location.origin}/auth` });
      if (result.redirected) return { redirected: true };
      if (result.error) throw result.error;
      const { error } = await supabase.auth.setSession(result.tokens);
      if (error) throw error;
      const verified = await supabase.auth.getUser();
      if (verified.error || !verified.data.user) throw verified.error ?? new Error('No user');
      await loadProfile(verified.data.user.id);
      localStorage.removeItem(GUEST_KEY);
      setGuest(null);
      return { next: takeMicrosoftReturn() };
    } catch (error) {
      takeMicrosoftReturn();
      return { error: microsoftError(error) };
    }
  }, [loadProfile]);

  const completeMicrosoftSignup = useCallback(async (name: string, organization: string) => {
    try {
      const { error } = await supabase.rpc('complete_own_microsoft_signup', { full_name: name, organization_name: organization });
      if (error) return { error: error.message };
      await refreshProfileAfterCompletion();
      return {};
    } catch (error) { return { error: error instanceof Error ? error.message : 'Could not save your profile.' }; }
    async function refreshProfileAfterCompletion() {
      const { data, error } = await supabase.auth.getUser();
      if (error || !data.user) throw error ?? new Error('Sign in required');
      await loadProfile(data.user.id);
    }
  }, [loadProfile]);

  // A completed pending signup retries the same server-owned alert, never a new one.
  useEffect(() => {
    if (!loading && authUser && profileStatus === 'pending' && !microsoftSignupRequired && profileOrg?.trim()) {
      void supabase.functions.invoke('notify-author-on-signup', { body: {} });
    }
  }, [loading, authUser?.id, profileStatus, microsoftSignupRequired, profileOrg]);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    localStorage.removeItem(GUEST_KEY);
    setGuest(null);
  }, []);

  const loginAsGuest = useCallback(async (email: string, passcode: string) => {
    const { data, error } = await supabase.functions.invoke('guest-login', {
      body: { email, passcode },
    });
    if (error) return { error: error.message || 'Invalid email or passcode' };
    if (!data?.ok) return { error: data?.error || 'Invalid email or passcode' };
    const g: GuestSession = {
      email: data.email,
      name: data.name,
      dealIds: data.dealIds || [],
      passcodeId: data.passcodeId,
      expiresAt: data.expiresAt,
    };
    localStorage.setItem(GUEST_KEY, JSON.stringify(g));
    setGuest(g);
    return {};
  }, []);

  const refreshProfile = useCallback(async () => {
    if (authUser) await loadProfile(authUser.id);
  }, [authUser, loadProfile]);

  const isAdmin = roles.includes('master_admin') || roles.includes('syndicate_admin');
  const isMaster = roles.includes('master_admin');
  const isSyndicateAdmin = !isMaster && roles.includes('syndicate_admin');

  return (
    <AuthContext.Provider value={{
      session, authUser, profileStatus, profileName, profileOrg,
      roles, isAdmin, isMaster, isSyndicateAdmin, guest, loading,
      signIn, signUp, signOut, loginAsGuest, refreshProfile,
      signInWithMicrosoft, completeMicrosoftSignup, microsoftSignupRequired, clearGuestSession,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}