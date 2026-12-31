-- Frozen copy of the live access rules just before migration 0033 (tests only; never a deployment source).
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
CREATE ROLE authenticator LOGIN; GRANT anon, authenticated, service_role TO authenticator;
CREATE ROLE supabase_auth_admin LOGIN BYPASSRLS;
CREATE SCHEMA auth; GRANT USAGE ON SCHEMA auth TO PUBLIC;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
CREATE TABLE auth.users(id uuid PRIMARY KEY, email text, encrypted_password text, raw_user_meta_data jsonb DEFAULT '{}', email_confirmed_at timestamptz, confirmed_at timestamptz, last_sign_in_at timestamptz, created_at timestamptz DEFAULT now(), banned_until timestamptz, deleted_at timestamptz);
CREATE TABLE auth.identities(id uuid DEFAULT gen_random_uuid(), user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE, provider text, identity_data jsonb);
GRANT ALL ON auth.users, auth.identities TO supabase_auth_admin;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated, service_role;
CREATE TYPE public.app_role AS ENUM ('master_admin','syndicate_admin','syndicate_readonly','sales_readonly','vendor_user','guest','dcm','issuer_legal','counsel');
CREATE TYPE public.profile_status AS ENUM ('pending','approved','rejected','disabled');
CREATE TABLE public.profiles(user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE, email text NOT NULL, name text, organization text, status public.profile_status NOT NULL DEFAULT 'pending', legacy_user_id text, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.user_roles(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE, role public.app_role NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(user_id, role));
CREATE TABLE public.audit_log(id text PRIMARY KEY, action text NOT NULL, entity_type text NOT NULL, entity_id text NOT NULL, user_id text NOT NULL, "timestamp" timestamptz NOT NULL DEFAULT now(), details text NOT NULL, ip_address text);
CREATE TABLE public.users(id text PRIMARY KEY, email text);
CREATE TABLE public.deals(id text PRIMARY KEY, stage text, bdt_state jsonb);
CREATE TABLE public.deal_team_members(deal_id text REFERENCES public.deals(id) ON DELETE CASCADE, user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE, role public.app_role, PRIMARY KEY(deal_id, user_id, role));
CREATE TABLE public.chat_channels(deal_id text, participant_ids jsonb);
CREATE TABLE public.messages(deal_ids jsonb, sender_id text, recipients jsonb);
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY; ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY; ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deals ENABLE ROW LEVEL SECURITY; ALTER TABLE public.deal_team_members ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION public.bootstrap_master_admin() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NEW; END $$;
CREATE TRIGGER bootstrap_master_admin_trigger BEFORE INSERT ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.bootstrap_master_admin();
SET check_function_bodies = off;
CREATE OR REPLACE FUNCTION public.admin_set_actor_role(_legacy text, _role app_role)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ DECLARE uid uuid; BEGIN IF NOT public.is_admin(auth.uid()) OR _role::text NOT IN ('dcm','issuer_legal','counsel') THEN RAISE EXCEPTION 'Administrator required for actor roles'; END IF; SELECT p.user_id INTO uid FROM public.profiles p JOIN public.users u ON lower(u.email)=lower(p.email) WHERE u.id=_legacy AND p.status='approved'; IF uid IS NULL THEN RETURN; END IF; IF public.has_role(uid,'master_admin') THEN RAISE EXCEPTION 'Master admin role cannot be changed here'; END IF; DELETE FROM public.user_roles WHERE user_id=uid; INSERT INTO public.user_roles(user_id,role) VALUES(uid,_role); INSERT INTO public.audit_log(id,action,entity_type,entity_id,user_id,details) VALUES(gen_random_uuid()::text,'ACTOR_ROLE_CHANGED','user',uid::text,auth.uid()::text,_role::text); END $function$
;
CREATE OR REPLACE FUNCTION public.assign_deal_actor(_deal text, _user uuid, _role app_role)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ BEGIN IF NOT public.is_admin(auth.uid()) OR NOT public.can_access_deal(_deal) THEN RAISE EXCEPTION 'Administrator required'; END IF; IF _role::text NOT IN ('dcm','issuer_legal','counsel','syndicate_admin') THEN RAISE EXCEPTION 'Invalid deal team role'; END IF; IF NOT public.is_approved(_user) THEN RAISE EXCEPTION 'Approve this user before adding them'; END IF; INSERT INTO public.user_roles(user_id,role) VALUES(_user,_role) ON CONFLICT(user_id,role) DO NOTHING; INSERT INTO public.deal_team_members(deal_id,user_id,role) VALUES(_deal,_user,_role) ON CONFLICT DO NOTHING; INSERT INTO public.audit_log(id,action,entity_type,entity_id,user_id,details) VALUES(gen_random_uuid()::text,'DEAL_TEAM_ASSIGNED','deal',_deal,auth.uid()::text,jsonb_build_object('user',_user,'role',_role)::text); END $function$
;
CREATE OR REPLACE FUNCTION public.can_access_deal(_deal_id text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ SELECT public.is_admin(auth.uid()) OR public.deal_team_access(_deal_id) OR (NOT public.is_deal_actor(auth.uid()) AND (EXISTS(SELECT 1 FROM public.chat_channels c WHERE c.deal_id=_deal_id AND c.participant_ids ?| public.current_app_user_ids()) OR EXISTS(SELECT 1 FROM public.messages m WHERE m.deal_ids ? _deal_id AND (m.sender_id=ANY(public.current_app_user_ids()) OR m.recipients ?| public.current_app_user_ids())))) $function$
;
CREATE OR REPLACE FUNCTION public.copilot_member(_deal text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ SELECT public.is_approved(auth.uid()) AND EXISTS(SELECT 1 FROM public.deals WHERE id=_deal) AND public.can_access_deal(_deal) $function$
;
CREATE OR REPLACE FUNCTION public.current_app_user_ids()
 RETURNS text[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT COALESCE(
    (SELECT array_agg(u.id)
       FROM public.users u
       JOIN public.profiles p ON lower(p.email) = lower(u.email)
      WHERE p.user_id = auth.uid()),
    ARRAY[]::text[]
  ) || ARRAY[auth.uid()::text];
$function$
;
CREATE OR REPLACE FUNCTION public.current_user_org()
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT organization FROM public.profiles WHERE user_id = auth.uid();
$function$
;
CREATE OR REPLACE FUNCTION public.deal_phase(_deal text)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ SELECT CASE WHEN stage='Settled' THEN 'closed' WHEN stage NOT IN ('Mandate','Announced') OR coalesce((bdt_state->>'stage')::int,1)>=2 OR coalesce(bdt_state->'f'->>'x:iptSpread','')<>'' THEN 'execution' ELSE 'setup' END FROM public.deals WHERE id=_deal $function$
;
CREATE OR REPLACE FUNCTION public.deal_team_access(_deal text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ SELECT public.is_approved(auth.uid()) AND EXISTS(SELECT 1 FROM public.deal_team_members WHERE deal_id=_deal AND user_id=auth.uid()) $function$
;
CREATE OR REPLACE FUNCTION public.deal_team_directory(_deal text)
 RETURNS TABLE(user_id uuid, role app_role, name text, organization text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ SELECT t.user_id,t.role,p.name,p.organization FROM public.deal_team_members t JOIN public.profiles p ON p.user_id=t.user_id WHERE t.deal_id=_deal AND public.copilot_member(_deal) $function$
;
CREATE OR REPLACE FUNCTION public.get_user_login_stats()
 RETURNS TABLE(email text, last_sign_in_at timestamp with time zone, confirmed_at timestamp with time zone, user_created_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
  SELECT
    u.email::text,
    u.last_sign_in_at,
    u.confirmed_at,
    u.created_at AS user_created_at
  FROM auth.users u
  WHERE public.is_admin(auth.uid());
$function$
;
CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  INSERT INTO public.profiles (user_id, email, name, organization, status)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'name', NEW.email),
    COALESCE(NEW.raw_user_meta_data->>'organization', ''),
    'pending'
  )
  ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role app_role)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role
  )
$function$
;
CREATE OR REPLACE FUNCTION public.is_admin(_user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id AND role IN ('master_admin','syndicate_admin')
  )
$function$
;
CREATE OR REPLACE FUNCTION public.is_approved(uid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE user_id = uid AND status = 'approved'
  );
$function$
;
CREATE OR REPLACE FUNCTION public.is_deal_actor(_user uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ SELECT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=_user AND role::text IN ('dcm','issuer_legal','counsel')) AND NOT public.is_admin(_user) $function$
;
CREATE OR REPLACE FUNCTION public.prevent_profile_status_self_update()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NOT public.is_admin(auth.uid()) THEN
      RAISE EXCEPTION 'Only admins can change profile status';
    END IF;
  END IF;
  -- Also prevent self-changing email to something unexpected isn't required here;
  -- focus on status escalation.
  RETURN NEW;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.set_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$function$
;
SET check_function_bodies = on;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
CREATE TRIGGER profiles_prevent_status_self_update BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.prevent_profile_status_self_update();
CREATE TRIGGER profiles_set_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE POLICY "admins read audit" ON public.audit_log FOR SELECT TO authenticated USING (is_admin(auth.uid()));
CREATE POLICY "auth insert audit" ON public.audit_log FOR INSERT TO authenticated WITH CHECK (((user_id = (auth.uid())::text) OR is_admin(auth.uid())));
CREATE POLICY "master deletes audit" ON public.audit_log FOR DELETE TO authenticated USING (has_role(auth.uid(), 'master_admin'::app_role));
CREATE POLICY "master reads all audit" ON public.audit_log FOR SELECT TO authenticated USING (has_role(auth.uid(), 'master_admin'::app_role));
CREATE POLICY "master updates audit" ON public.audit_log FOR UPDATE TO authenticated USING (has_role(auth.uid(), 'master_admin'::app_role)) WITH CHECK (has_role(auth.uid(), 'master_admin'::app_role));
CREATE POLICY team_manage ON public.deal_team_members FOR ALL TO authenticated USING ((is_admin(auth.uid()) AND can_access_deal(deal_id))) WITH CHECK ((is_admin(auth.uid()) AND can_access_deal(deal_id) AND has_role(user_id, role)));
CREATE POLICY team_read ON public.deal_team_members FOR SELECT TO authenticated USING ((is_admin(auth.uid()) OR deal_team_access(deal_id)));
CREATE POLICY "admin update deals" ON public.deals FOR UPDATE TO authenticated USING (is_admin(auth.uid())) WITH CHECK (is_admin(auth.uid()));
CREATE POLICY "approved read deals" ON public.deals FOR SELECT TO authenticated USING ((is_approved(auth.uid()) AND ((NOT is_deal_actor(auth.uid())) OR deal_team_access(id))));
CREATE POLICY "admins read all profiles" ON public.profiles FOR SELECT TO authenticated USING (is_admin(auth.uid()));
CREATE POLICY "admins update profiles" ON public.profiles FOR UPDATE TO authenticated USING (is_admin(auth.uid())) WITH CHECK (is_admin(auth.uid()));
CREATE POLICY "users insert own profile" ON public.profiles FOR INSERT TO authenticated WITH CHECK ((auth.uid() = user_id));
CREATE POLICY "users read own profile" ON public.profiles FOR SELECT TO authenticated USING ((auth.uid() = user_id));
CREATE POLICY "users update own profile" ON public.profiles FOR UPDATE TO authenticated USING ((auth.uid() = user_id)) WITH CHECK ((auth.uid() = user_id));
CREATE POLICY "admins manage roles" ON public.user_roles FOR ALL TO authenticated USING (is_admin(auth.uid())) WITH CHECK (is_admin(auth.uid()));
CREATE POLICY "users read own roles" ON public.user_roles FOR SELECT TO authenticated USING ((auth.uid() = user_id));
