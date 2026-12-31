-- Stage 1 of server-side access control: roles and approval change only through audited functions.

-- 1. Admin and role checks count approved accounts only.
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles r JOIN public.profiles p ON p.user_id = r.user_id
    WHERE r.user_id = _user_id AND r.role = _role AND p.status = 'approved'
  )
$$;
CREATE OR REPLACE FUNCTION public.is_admin(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles r JOIN public.profiles p ON p.user_id = r.user_id
    WHERE r.user_id = _user_id AND r.role IN ('master_admin','syndicate_admin') AND p.status = 'approved'
  )
$$;

-- 2. Internal helpers. A usable master is approved, has a login, and is neither banned nor deleted.
CREATE FUNCTION public.is_usable_master(_user uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT public.has_role(_user, 'master_admin') AND EXISTS (
    SELECT 1 FROM auth.users u WHERE u.id = _user AND u.deleted_at IS NULL
      AND (u.banned_until IS NULL OR u.banned_until <= now()))
$$;
-- Serialises every change that could remove a master, so two demotions cannot pass each other.
CREATE FUNCTION public.lock_role_changes()
RETURNS void LANGUAGE sql VOLATILE SET search_path TO 'public' AS $$ SELECT pg_advisory_xact_lock(746219033) $$;
-- VOLATILE so the check sees changes committed while it waited for the lock.
CREATE FUNCTION public.assert_other_master(_user uuid)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.user_roles r
                 WHERE r.role = 'master_admin' AND r.user_id <> _user AND public.is_usable_master(r.user_id)) THEN
    RAISE EXCEPTION 'The last master admin cannot be removed' USING ERRCODE = '42501';
  END IF;
END $$;
-- Direct maintenance by the database owner (migrations, example data): no app user behind it.
-- API, edge-function and login-service connections never qualify.
CREATE FUNCTION public.is_owner_maintenance()
RETURNS boolean LANGUAGE sql STABLE SET search_path TO 'public' AS $$
  SELECT auth.uid() IS NULL AND pg_has_role(session_user, 'postgres', 'MEMBER')
$$;

-- 3. Guards that hold for every caller, including service credentials.
CREATE FUNCTION public.guard_user_roles()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE actor uuid := auth.uid(); old_user uuid; new_user uuid; removes_master boolean := false; login_gone boolean := false;
BEGIN
  PERFORM public.lock_role_changes();
  IF TG_OP <> 'INSERT' THEN
    old_user := OLD.user_id;
    login_gone := TG_OP = 'DELETE' AND NOT EXISTS (SELECT 1 FROM auth.users WHERE id = OLD.user_id);
    removes_master := OLD.role = 'master_admin';
  END IF;
  IF TG_OP <> 'DELETE' THEN new_user := NEW.user_id; END IF;
  IF NOT public.is_owner_maintenance() AND NOT (login_gone AND NOT removes_master) THEN
    IF actor IS NULL THEN RAISE EXCEPTION 'A signed-in master admin is required to change roles' USING ERRCODE = '42501'; END IF;
    IF actor IN (old_user, new_user) THEN RAISE EXCEPTION 'You cannot change your own role' USING ERRCODE = '42501'; END IF;
    IF NOT public.has_role(actor, 'master_admin') THEN RAISE EXCEPTION 'Master admin required' USING ERRCODE = '42501'; END IF;
  END IF;
  IF removes_master AND NOT EXISTS (SELECT 1 FROM public.profiles WHERE user_id = old_user AND status <> 'approved') THEN
    PERFORM public.assert_other_master(old_user);
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guard_user_roles BEFORE INSERT OR UPDATE OR DELETE ON public.user_roles
  FOR EACH ROW EXECUTE FUNCTION public.guard_user_roles();

CREATE FUNCTION public.guard_profile_access()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE actor uuid := auth.uid(); owner_change boolean := public.is_owner_maintenance(); login_gone boolean;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'pending' AND NOT owner_change THEN
      RAISE EXCEPTION 'New profiles start pending' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF NOT owner_change AND (NEW.user_id IS DISTINCT FROM OLD.user_id OR NEW.email IS DISTINCT FROM OLD.email) THEN
      RAISE EXCEPTION 'Profile email and account cannot be changed' USING ERRCODE = '42501';
    END IF;
    IF NEW.status IS NOT DISTINCT FROM OLD.status AND NEW.user_id = OLD.user_id THEN RETURN NEW; END IF;
  END IF;
  PERFORM public.lock_role_changes();
  login_gone := TG_OP = 'DELETE' AND NOT EXISTS (SELECT 1 FROM auth.users WHERE id = OLD.user_id);
  IF NOT owner_change AND NOT login_gone THEN
    IF actor IS NULL THEN RAISE EXCEPTION 'A signed-in master admin is required to change account status' USING ERRCODE = '42501'; END IF;
    IF actor = OLD.user_id THEN RAISE EXCEPTION 'You cannot change your own status' USING ERRCODE = '42501'; END IF;
    IF NOT public.has_role(actor, 'master_admin') THEN RAISE EXCEPTION 'Master admin required' USING ERRCODE = '42501'; END IF;
  END IF;
  IF OLD.status = 'approved' AND EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = OLD.user_id AND role = 'master_admin') THEN
    PERFORM public.assert_other_master(OLD.user_id);
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER profiles_prevent_status_self_update ON public.profiles;
DROP FUNCTION public.prevent_profile_status_self_update();
CREATE TRIGGER guard_profile_access BEFORE INSERT OR UPDATE OR DELETE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_profile_access();

CREATE FUNCTION public.guard_master_login()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF public.has_role(OLD.id, 'master_admin') AND (NEW.deleted_at IS NOT NULL OR NEW.banned_until > now()) THEN
    PERFORM public.lock_role_changes();
    PERFORM public.assert_other_master(OLD.id);
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER issueport_guard_master_login BEFORE UPDATE ON auth.users FOR EACH ROW
  WHEN (NEW.banned_until IS DISTINCT FROM OLD.banned_until OR NEW.deleted_at IS DISTINCT FROM OLD.deleted_at)
  EXECUTE FUNCTION public.guard_master_login();

-- 4. Audit: the signed-in user is always the actor; browsers cannot write role, approval or access entries.
CREATE FUNCTION public.stamp_audit_actor()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF auth.uid() IS NOT NULL THEN NEW.user_id := auth.uid()::text; END IF;
  IF current_user IN ('authenticated','anon') AND (lower(NEW.entity_type) = 'master_admin'
     OR NEW.action ~* '^(user_(approved|rejected|revoked|disabled|role_changed|deletion|hard_deleted)|master_|actor_role|deal_team_|signup_)') THEN
    RAISE EXCEPTION 'Role, approval and access entries are recorded by the server' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER stamp_audit_actor BEFORE INSERT ON public.audit_log
  FOR EACH ROW EXECUTE FUNCTION public.stamp_audit_actor();
DROP POLICY "auth insert audit" ON public.audit_log;
CREATE POLICY "auth insert audit" ON public.audit_log FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid())::text);

-- 5. Audited, atomic changes. Any failure undoes the whole call.
CREATE FUNCTION public.begin_access_change(_user uuid)
RETURNS public.profiles LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE p public.profiles;
BEGIN
  PERFORM public.lock_role_changes();
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'master_admin') THEN
    RAISE EXCEPTION 'Master admin required' USING ERRCODE = '42501';
  END IF;
  IF _user = auth.uid() THEN RAISE EXCEPTION 'You cannot change your own role or status' USING ERRCODE = '42501'; END IF;
  SELECT * INTO p FROM public.profiles WHERE user_id = _user FOR UPDATE;
  IF p.user_id IS NULL THEN RAISE EXCEPTION 'User not found'; END IF;
  RETURN p;
END $$;
CREATE FUNCTION public.record_access_change(_action text, _user uuid, _details jsonb)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $$
  INSERT INTO public.audit_log(id, action, entity_type, entity_id, user_id, details)
  VALUES (gen_random_uuid()::text, _action, 'user', _user::text, auth.uid()::text, _details::text)
$$;
CREATE FUNCTION public.assert_assignable_role(_role app_role)
RETURNS void LANGUAGE plpgsql IMMUTABLE SET search_path TO 'public' AS $$
BEGIN
  IF _role IS NULL OR _role::text NOT IN ('vendor_user','syndicate_readonly','sales_readonly','dcm','issuer_legal','counsel','syndicate_admin') THEN
    RAISE EXCEPTION 'This role cannot be assigned here' USING ERRCODE = '42501';
  END IF;
END $$;

CREATE FUNCTION public.admin_approve_user(_user uuid, _role app_role DEFAULT 'vendor_user')
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE p public.profiles;
BEGIN
  p := public.begin_access_change(_user);
  PERFORM public.assert_assignable_role(_role);
  IF p.status = 'approved' THEN RAISE EXCEPTION 'User is already approved'; END IF;
  DELETE FROM public.user_roles WHERE user_id = _user;
  INSERT INTO public.user_roles(user_id, role) VALUES (_user, _role);
  UPDATE public.profiles SET status = 'approved' WHERE user_id = _user;
  PERFORM public.record_access_change('USER_APPROVED', _user, jsonb_build_object('email', p.email, 'role', _role, 'previousStatus', p.status));
END $$;

CREATE FUNCTION public.admin_set_user_role(_user uuid, _role app_role)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE p public.profiles; previous jsonb;
BEGIN
  p := public.begin_access_change(_user);
  PERFORM public.assert_assignable_role(_role);
  IF p.status <> 'approved' THEN RAISE EXCEPTION 'Approve this user before changing their role'; END IF;
  SELECT coalesce(jsonb_agg(role ORDER BY role), '[]') INTO previous FROM public.user_roles WHERE user_id = _user;
  IF previous = jsonb_build_array(_role) THEN RETURN; END IF;
  DELETE FROM public.user_roles WHERE user_id = _user;
  INSERT INTO public.user_roles(user_id, role) VALUES (_user, _role);
  PERFORM public.record_access_change('USER_ROLE_CHANGED', _user, jsonb_build_object('email', p.email, 'from', previous, 'to', _role));
END $$;

CREATE FUNCTION public.admin_set_user_status(_user uuid, _status profile_status)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE p public.profiles; previous jsonb;
BEGIN
  p := public.begin_access_change(_user);
  IF _status IS NULL OR _status NOT IN ('rejected','disabled') THEN RAISE EXCEPTION 'Use approval to give access'; END IF;
  SELECT coalesce(jsonb_agg(role ORDER BY role), '[]') INTO previous FROM public.user_roles WHERE user_id = _user;
  DELETE FROM public.user_roles WHERE user_id = _user;
  UPDATE public.profiles SET status = _status WHERE user_id = _user;
  PERFORM public.record_access_change(
    CASE WHEN _status = 'disabled' THEN 'USER_DISABLED' WHEN p.status = 'approved' THEN 'USER_REVOKED' ELSE 'USER_REJECTED' END,
    _user, jsonb_build_object('email', p.email, 'previousStatus', p.status, 'previousRoles', previous));
END $$;

-- Removes access under the real actor before the login itself is deleted.
CREATE FUNCTION public.admin_prepare_user_deletion(_user uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE p public.profiles;
BEGIN
  p := public.begin_access_change(_user);
  DELETE FROM public.user_roles WHERE user_id = _user;
  UPDATE public.profiles SET status = 'disabled' WHERE user_id = _user;
  PERFORM public.record_access_change('USER_DELETION_STARTED', _user, jsonb_build_object('email', p.email, 'previousStatus', p.status));
  RETURN p.email;
END $$;

-- No screen offers this. It approves and grants in one step.
CREATE FUNCTION public.appoint_master_admin(_user uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE p public.profiles; previous jsonb;
BEGIN
  p := public.begin_access_change(_user);
  IF NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = _user AND u.email_confirmed_at IS NOT NULL AND u.deleted_at IS NULL
                 AND (u.banned_until IS NULL OR u.banned_until <= now())) THEN
    RAISE EXCEPTION 'A verified login is required';
  END IF;
  IF public.has_role(_user, 'master_admin') THEN RAISE EXCEPTION 'User is already a master admin'; END IF;
  SELECT coalesce(jsonb_agg(role ORDER BY role), '[]') INTO previous FROM public.user_roles WHERE user_id = _user;
  DELETE FROM public.user_roles WHERE user_id = _user;
  INSERT INTO public.user_roles(user_id, role) VALUES (_user, 'master_admin');
  UPDATE public.profiles SET status = 'approved' WHERE user_id = _user;
  PERFORM public.record_access_change('MASTER_ADMIN_APPOINTED', _user, jsonb_build_object('email', p.email, 'previousStatus', p.status, 'previousRoles', previous));
END $$;

-- 6. Joining a deal team never grants an app-wide role.
CREATE OR REPLACE FUNCTION public.assign_deal_actor(_deal text, _user uuid, _role app_role)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT public.is_admin(auth.uid()) OR NOT public.can_access_deal(_deal) THEN RAISE EXCEPTION 'Administrator required'; END IF;
  IF _role IS NULL OR _role::text NOT IN ('dcm','issuer_legal','counsel','syndicate_admin') THEN RAISE EXCEPTION 'Invalid deal team role'; END IF;
  IF NOT public.is_approved(_user) THEN RAISE EXCEPTION 'Approve this user before adding them'; END IF;
  IF NOT public.has_role(_user, _role) THEN RAISE EXCEPTION 'This user does not hold that role'; END IF;
  INSERT INTO public.deal_team_members(deal_id, user_id, role) VALUES (_deal, _user, _role) ON CONFLICT DO NOTHING;
  INSERT INTO public.audit_log(id, action, entity_type, entity_id, user_id, details)
  VALUES (gen_random_uuid()::text, 'DEAL_TEAM_ASSIGNED', 'deal', _deal, auth.uid()::text, jsonb_build_object('user', _user, 'role', _role)::text);
END $$;
-- Replaced by admin_set_user_role, which identifies the login by account instead of email.
DROP FUNCTION public.admin_set_actor_role(text, app_role);

-- 7. Policies and permissions: reads stay, direct role/status writes go.
DROP POLICY "admins manage roles" ON public.user_roles;
CREATE POLICY "admins read roles" ON public.user_roles FOR SELECT TO authenticated USING ((SELECT public.is_admin((SELECT auth.uid()))));
DROP POLICY "users insert own profile" ON public.profiles;
DROP POLICY "admins update profiles" ON public.profiles;
CREATE POLICY "master updates profiles" ON public.profiles FOR UPDATE TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'master_admin'))) WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'master_admin')));

REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON ALL TABLES IN SCHEMA public FROM anon;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON ALL TABLES IN SCHEMA public FROM authenticated;
REVOKE ALL ON public.user_roles, public.profiles FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.user_roles, public.profiles FROM authenticated;
GRANT UPDATE (name, organization) ON public.profiles TO authenticated;
REVOKE TRUNCATE ON public.user_roles, public.profiles, public.audit_log FROM service_role;

REVOKE EXECUTE ON FUNCTION public.has_role(uuid, app_role), public.is_admin(uuid), public.is_approved(uuid), public.is_deal_actor(uuid),
  public.deal_phase(text), public.deal_team_access(text), public.can_access_deal(text), public.current_app_user_ids(),
  public.current_user_org(), public.get_user_login_stats() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, app_role), public.is_admin(uuid), public.is_approved(uuid), public.is_deal_actor(uuid),
  public.deal_phase(text), public.deal_team_access(text), public.can_access_deal(text), public.current_app_user_ids(),
  public.current_user_org(), public.get_user_login_stats() TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.is_usable_master(uuid), public.lock_role_changes(), public.assert_other_master(uuid), public.is_owner_maintenance(),
  public.guard_user_roles(), public.guard_profile_access(), public.guard_master_login(), public.stamp_audit_actor(),
  public.begin_access_change(uuid), public.record_access_change(text, uuid, jsonb), public.assert_assignable_role(app_role)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.admin_approve_user(uuid, app_role), public.admin_set_user_role(uuid, app_role),
  public.admin_set_user_status(uuid, profile_status), public.admin_prepare_user_deletion(uuid), public.appoint_master_admin(uuid)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.admin_approve_user(uuid, app_role), public.admin_set_user_role(uuid, app_role),
  public.admin_set_user_status(uuid, profile_status), public.admin_prepare_user_deletion(uuid), public.appoint_master_admin(uuid)
  TO authenticated;
