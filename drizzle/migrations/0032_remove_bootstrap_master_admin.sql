DO $$ BEGIN
IF NOT EXISTS(SELECT 1 FROM public.user_roles r JOIN public.profiles p ON p.user_id=r.user_id JOIN auth.users u ON u.id=r.user_id WHERE r.role='master_admin' AND p.status='approved') THEN RAISE EXCEPTION 'An approved master admin with a login must exist before removing bootstrap'; END IF;
END $$;
DROP TRIGGER IF EXISTS bootstrap_master_admin_trigger ON public.profiles;
DROP FUNCTION IF EXISTS public.bootstrap_master_admin();