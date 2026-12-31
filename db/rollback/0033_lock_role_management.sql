-- Rollback for migration 0033, for use only as the body of a NEW migration.
-- Safe fallback: the previous screens work again for approved master admins only.
-- It never restores the old rule that let a syndicate admin change roles.
DROP TRIGGER guard_user_roles ON public.user_roles;
DROP TRIGGER guard_profile_access ON public.profiles;
DROP TRIGGER issueport_guard_master_login ON auth.users;
DROP TRIGGER stamp_audit_actor ON public.audit_log;

-- The last usable master stays protected, in one small guard.
CREATE FUNCTION public.guard_last_master()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  PERFORM public.lock_role_changes();
  IF TG_TABLE_NAME = 'user_roles' THEN
    IF OLD.role = 'master_admin' AND NOT EXISTS (SELECT 1 FROM public.profiles WHERE user_id = OLD.user_id AND status <> 'approved') THEN PERFORM public.assert_other_master(OLD.user_id); END IF;
  ELSIF OLD.status = 'approved' AND (TG_OP = 'DELETE' OR NEW.status <> 'approved')
    AND EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = OLD.user_id AND role = 'master_admin') THEN
    PERFORM public.assert_other_master(OLD.user_id);
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.guard_last_master() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER guard_last_master BEFORE UPDATE OR DELETE ON public.user_roles FOR EACH ROW EXECUTE FUNCTION public.guard_last_master();
CREATE TRIGGER guard_last_master BEFORE UPDATE OR DELETE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.guard_last_master();
CREATE TRIGGER issueport_guard_master_login BEFORE UPDATE ON auth.users FOR EACH ROW
  WHEN (NEW.banned_until IS DISTINCT FROM OLD.banned_until OR NEW.deleted_at IS DISTINCT FROM OLD.deleted_at)
  EXECUTE FUNCTION public.guard_master_login();

-- Direct writes used by the previous screens, for approved master admins only.
GRANT INSERT, UPDATE, DELETE ON public.user_roles TO authenticated;
GRANT UPDATE (status) ON public.profiles TO authenticated;
CREATE POLICY "master manages roles" ON public.user_roles FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'master_admin')) WITH CHECK (public.has_role(auth.uid(), 'master_admin'));
CREATE FUNCTION public.prevent_profile_status_self_update()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status AND NOT public.has_role(auth.uid(), 'master_admin') THEN
    RAISE EXCEPTION 'Only master admins can change profile status';
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.prevent_profile_status_self_update() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER profiles_prevent_status_self_update BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.prevent_profile_status_self_update();
DROP POLICY "auth insert audit" ON public.audit_log;
CREATE POLICY "auth insert audit" ON public.audit_log FOR INSERT TO authenticated
  WITH CHECK (user_id = (auth.uid())::text OR public.has_role(auth.uid(), 'master_admin'));
