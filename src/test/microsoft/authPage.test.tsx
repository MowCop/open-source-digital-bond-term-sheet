import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import AuthPage from '@/pages/AuthPage';
import CompleteSignup from '@/components/CompleteSignup';
import RequireAuth from '@/components/RequireAuth';
const mocks=vi.hoisted(()=>({auth:{signIn:vi.fn(),signUp:vi.fn(),loginAsGuest:vi.fn(),signInWithMicrosoft:vi.fn(),clearGuestSession:vi.fn(),completeMicrosoftSignup:vi.fn(),signOut:vi.fn(),loading:false,session:null as any,guest:null as any,profileStatus:null as any,profileName:'Known name',authUser:{email:'banker@example.test',user_metadata:{full_name:'Alex Banker'}},microsoftSignupRequired:false},released:true}));
vi.mock('@/context/AuthContext',()=>({useAuth:()=>mocks.auth}));
vi.mock('@/lib/microsoftSignIn',async importOriginal=>({...await importOriginal<any>(),get MICROSOFT_RELEASED(){return mocks.released;}}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{functions:{invoke:vi.fn()}}}));
vi.mock('@/hooks/use-toast',()=>({useToast:()=>({toast:vi.fn()})}));
function page(url='/auth?next=%2Fdeals%3FdealId%3Dsasol') {
 window.history.replaceState({},'',url);
 render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><MemoryRouter initialEntries={[url]}><Routes><Route path="/auth" element={<AuthPage/>}/><Route path="/deals" element={<p>Sasol destination</p>}/><Route path="/" element={<p>Home destination</p>}/></Routes></MemoryRouter></QueryClientProvider>);
}
beforeEach(()=>{vi.clearAllMocks();mocks.released=true;mocks.auth.loading=false;mocks.auth.session=null;mocks.auth.guest=null;mocks.auth.profileStatus=null;mocks.auth.microsoftSignupRequired=false;window.sessionStorage.clear();vi.stubGlobal('fetch',vi.fn(async()=>({ok:true,json:async()=>({external:{azure:true}})})));});
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
it('adds the login button but removes signup previews without removing existing tabs',async()=>{
 page();await screen.findByRole('button',{name:'Continue with Microsoft'});
 fireEvent.mouseDown(screen.getByRole('tab',{name:'Sign up'}));fireEvent.click(screen.getByRole('tab',{name:'Sign up'}));
 await screen.findByRole('button',{name:'Create account'});
 expect(screen.queryByText('Link accounts')).not.toBeInTheDocument();
 expect(screen.getByRole('tab',{name:'Log in'})).toBeInTheDocument();
 expect(screen.getByRole('tab',{name:'Sign up'})).toBeInTheDocument();
 expect(screen.queryByRole('tab',{name:'Guest'})).not.toBeInTheDocument();
});
it('leaves the button hidden when not released',()=>{mocks.released=false;page();expect(screen.queryByRole('button',{name:'Continue with Microsoft'})).not.toBeInTheDocument();});
it('popup success honours next and cancellation shows an error',async()=>{
 mocks.auth.signInWithMicrosoft.mockResolvedValueOnce({error:'Microsoft sign-in was cancelled.'});
 page();fireEvent.click(await screen.findByRole('button',{name:'Continue with Microsoft'}));
 await screen.findByRole('alert');expect(mocks.auth.clearGuestSession).not.toHaveBeenCalled();
 expect(mocks.auth.signInWithMicrosoft).toHaveBeenCalledWith('/deals?dealId=sasol');
 mocks.auth.signInWithMicrosoft.mockResolvedValueOnce({next:'/deals?dealId=sasol'});
 fireEvent.click(screen.getByRole('button',{name:'Continue with Microsoft'}));await screen.findByText('Sasol destination');
});
it('redirect success clears guest state before returning to next',async()=>{
 sessionStorage.setItem('issueport.microsoft.return','/deals?dealId=sasol');mocks.auth.session={user:{id:'banker'}};
 page();await screen.findByText('Sasol destination');expect(mocks.auth.clearGuestSession).toHaveBeenCalledTimes(1);
});
it('callback cancellation keeps guest and hides raw errors',async()=>{
 sessionStorage.setItem('issueport.microsoft.return','/deals');page('/auth?error=access_denied');
 expect(await screen.findByRole('alert')).toHaveTextContent('Microsoft sign-in was cancelled.');expect(mocks.auth.clearGuestSession).not.toHaveBeenCalled();
});
it('requires completion before pending approval and prefills the full name',async()=>{
 mocks.auth.session={user:{id:'banker'}};mocks.auth.profileStatus='pending';mocks.auth.microsoftSignupRequired=true;
 mocks.auth.completeMicrosoftSignup.mockResolvedValue({});
 render(<MemoryRouter><RequireAuth><p>Protected screen</p></RequireAuth></MemoryRouter>);
 expect(screen.getByLabelText('Full name')).toHaveValue('Alex Banker');
 expect(screen.getByRole('button',{name:'Continue'})).toBeDisabled();
 fireEvent.change(screen.getByLabelText('Organization'),{target:{value:'Northwind Bank'}});
 fireEvent.click(screen.getByRole('button',{name:'Continue'}));
 await waitFor(()=>expect(mocks.auth.completeMicrosoftSignup).toHaveBeenCalledWith('Alex Banker','Northwind Bank'));
 expect(screen.queryByText('Protected screen')).not.toBeInTheDocument();
});
it('shows pending approval without the completed form',()=>{
 mocks.auth.session={user:{id:'banker'}};mocks.auth.profileStatus='pending';
 render(<MemoryRouter><RequireAuth><p>Protected screen</p></RequireAuth></MemoryRouter>);
 expect(screen.getByText('Account pending approval')).toBeInTheDocument();expect(screen.queryByLabelText('Organization')).not.toBeInTheDocument();
});
