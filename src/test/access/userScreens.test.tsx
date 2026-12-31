import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ rpc: vi.fn(), toast: vi.fn(), profiles: [] as any[], roles: [] as any[] }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {
  rpc: h.rpc,
  from: (t: string) => { const r: any = Promise.resolve({ data: t === 'profiles' ? h.profiles : h.roles, error: null }); r.select = r.order = r.in = r.eq = () => r; return r; },
} }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ isMaster: true, isAdmin: true, authUser: { id: 'me' } }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: h.toast }) }));
vi.mock('@/components/BankIntakeAdmin', () => ({ default: () => null }));
vi.mock('@/components/admin/EdgarIntakeAdmin', () => ({ default: () => null }));
vi.mock('@/components/admin/AnalyticsLatencyAdmin', () => ({ default: () => null }));
import MasterAdminPage from '@/pages/MasterAdminPage';
import { ASSIGNABLE_ROLES, LOWEST_ROLE, assignableRole, primaryRole } from '@/lib/userAccess';

const person = (user_id: string, status: string) => ({ user_id, email: `${user_id}@example.test`, name: user_id, organization: '', status });
beforeEach(() => {
  h.rpc.mockReset().mockResolvedValue({ error: null }); h.toast.mockReset();
  h.profiles = [person('me', 'approved'), person('other-master', 'approved'), person('new', 'pending'), person('reader', 'approved')];
  h.roles = [{ user_id: 'me', role: 'master_admin' }, { user_id: 'other-master', role: 'master_admin' }, { user_id: 'reader', role: 'vendor_user' }];
});

describe('Master Admin page', () => {
  it('activates a new person as Read Only', async () => {
    render(<MasterAdminPage />);
    fireEvent.click(await screen.findByRole('switch', { name: 'Active: new@example.test' }));
    expect(h.rpc).toHaveBeenCalledExactlyOnceWith('admin_approve_user', { _user: 'new', _role: 'vendor_user' });
  });
  it('shows a failure and leaves the person pending', async () => {
    h.rpc.mockResolvedValue({ error: { message: 'Role could not be saved' } });
    render(<MasterAdminPage />);
    fireEvent.click(await screen.findByRole('switch', { name: 'Active: new@example.test' }));
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith(expect.objectContaining({ variant: 'destructive', description: 'Role could not be saved' })));
    expect(h.toast).toHaveBeenCalledTimes(1);
    expect(within(screen.getByRole('row', { name: /new@example/ })).getByText('Pending')).toBeInTheDocument();
  });
  it('locks your own row and any master admin role', async () => {
    render(<MasterAdminPage />);
    expect(await screen.findByRole('switch', { name: 'Active: me@example.test' })).toBeDisabled();
    for (const who of ['me', 'other-master', 'new']) expect(screen.getByRole('switch', { name: `Syndicate Admin: ${who}@example.test` })).toBeDisabled();
    expect(screen.getByRole('switch', { name: 'Syndicate Admin: reader@example.test' })).toBeEnabled();
  });
});

describe('role choices', () => {
  it('default to the lowest role and never include Master Admin', () => {
    expect(LOWEST_ROLE).toBe('vendor_user');
    expect(ASSIGNABLE_ROLES).not.toContain('master_admin');
    for (const r of [undefined, null, 'master_admin', 'guest_readonly']) expect(assignableRole(r)).toBe('vendor_user');
    expect(primaryRole(['dcm', 'master_admin'])).toBe('master_admin');
    expect(primaryRole([])).toBeUndefined();
  });
  it('no screen offers Master Admin or calls the appointment action', () => {
    const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(f => f.isDirectory() ? files(join(dir, f.name)) : [join(dir, f.name)]);
    const screens = files('src').filter(f => /\.tsx?$/.test(f) && !/test|integrations/.test(f)).map(f => readFileSync(f, 'utf8')).join('\n');
    expect(screens).not.toMatch(/<SelectItem[^>]*master_admin/);
    expect(screens).not.toContain('appoint_master_admin');
  });
});
