import { supabase } from '@/integrations/supabase/client';
import type { UserRole } from '@/types/bond';

/** Roles a person can be given on screen. Master Admin is deliberately not one of them. */
export const ASSIGNABLE_ROLES = ['vendor_user', 'syndicate_readonly', 'sales_readonly', 'dcm', 'issuer_legal', 'counsel', 'syndicate_admin'] as const;
export type AssignableRole = typeof ASSIGNABLE_ROLES[number];
export const LOWEST_ROLE: AssignableRole = 'vendor_user';

export const assignableRole = (role?: string | null): AssignableRole =>
  ASSIGNABLE_ROLES.find(r => r === role) ?? LOWEST_ROLE;

/** The role to show for someone holding several; admin roles win. */
export const primaryRole = (roles: string[]): UserRole | undefined =>
  (['master_admin', ...[...ASSIGNABLE_ROLES].reverse()] as UserRole[]).find(r => roles.includes(r));

const done = ({ error }: { error: { message: string } | null }) => { if (error) throw new Error(error.message); };

/** Each call checks the caller, saves role, status and audit entry together, and throws if any part fails. */
export const approveUser = async (userId: string, role: AssignableRole = LOWEST_ROLE) =>
  done(await supabase.rpc('admin_approve_user', { _user: userId, _role: role }));
export const setUserRole = async (userId: string, role: AssignableRole) =>
  done(await supabase.rpc('admin_set_user_role', { _user: userId, _role: role }));
export const removeAccess = async (userId: string) =>
  done(await supabase.rpc('admin_set_user_status', { _user: userId, _status: 'rejected' }));
