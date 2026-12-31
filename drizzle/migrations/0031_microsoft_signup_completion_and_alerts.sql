CREATE TABLE public.signup_alerts (
 user_id uuid PRIMARY KEY REFERENCES public.profiles(user_id) ON DELETE CASCADE,
 details_submitted_at timestamptz,
 claim_token uuid, claimed_at timestamptz, sent_at timestamptz,
 deliveries jsonb NOT NULL DEFAULT '{}'::jsonb,
 audit_recorded boolean NOT NULL DEFAULT false
);
GRANT ALL ON public.signup_alerts TO service_role;
REVOKE ALL ON public.signup_alerts FROM anon, authenticated;
ALTER TABLE public.signup_alerts ENABLE ROW LEVEL SECURITY;
INSERT INTO public.signup_alerts(user_id,details_submitted_at,sent_at,audit_recorded) SELECT user_id,now(),now(),true FROM public.profiles;
CREATE FUNCTION public.own_microsoft_signup_required() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,auth AS $$
 SELECT EXISTS(SELECT 1 FROM public.profiles p WHERE p.user_id=auth.uid() AND p.status='pending') AND EXISTS(SELECT 1 FROM auth.identities WHERE user_id=auth.uid() AND provider='azure') AND NOT EXISTS(SELECT 1 FROM public.signup_alerts WHERE user_id=auth.uid() AND details_submitted_at IS NOT NULL)
$$;
REVOKE ALL ON FUNCTION public.own_microsoft_signup_required() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.own_microsoft_signup_required() TO authenticated;
CREATE FUNCTION public.complete_own_microsoft_signup(full_name text,organization_name text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,auth AS $$
DECLARE p public.profiles;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
 SELECT * INTO p FROM public.profiles WHERE user_id=auth.uid() FOR UPDATE;
 IF p.user_id IS NULL OR p.status <> 'pending' OR NOT EXISTS(SELECT 1 FROM auth.identities WHERE user_id=auth.uid() AND provider='azure') THEN RAISE EXCEPTION 'Pending Microsoft signup required'; END IF;
 IF EXISTS(SELECT 1 FROM public.signup_alerts WHERE user_id=auth.uid() AND details_submitted_at IS NOT NULL) THEN RETURN; END IF;
 IF length(btrim(full_name)) NOT BETWEEN 1 AND 200 OR length(btrim(organization_name)) NOT BETWEEN 1 AND 200 OR full_name IS NULL OR organization_name IS NULL THEN RAISE EXCEPTION 'Full name and organization are required (up to 200 characters)'; END IF;
 UPDATE public.profiles SET name=btrim(full_name),organization=btrim(organization_name) WHERE user_id=auth.uid();
 INSERT INTO public.signup_alerts(user_id,details_submitted_at) VALUES(auth.uid(),now()) ON CONFLICT(user_id) DO UPDATE SET details_submitted_at=now();
END $$;
REVOKE ALL ON FUNCTION public.complete_own_microsoft_signup(text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.complete_own_microsoft_signup(text,text) TO authenticated;
CREATE FUNCTION public.claim_signup_alert(subject_id uuid, token uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,auth AS $$
DECLARE p public.profiles; a public.signup_alerts; e text;
BEGIN
 SELECT * INTO p FROM public.profiles WHERE user_id=subject_id FOR UPDATE;
 IF p.user_id IS NULL OR p.status <> 'pending' OR coalesce(btrim(p.name),'')='' OR coalesce(btrim(p.organization),'')='' THEN RETURN NULL; END IF;
 IF EXISTS(SELECT 1 FROM auth.identities WHERE user_id=subject_id AND provider='azure') AND NOT EXISTS(SELECT 1 FROM public.signup_alerts WHERE user_id=subject_id AND details_submitted_at IS NOT NULL) THEN RETURN NULL; END IF;
 INSERT INTO public.signup_alerts(user_id,details_submitted_at) VALUES(subject_id,now()) ON CONFLICT DO NOTHING;
 SELECT * INTO a FROM public.signup_alerts WHERE user_id=subject_id FOR UPDATE;
 IF a.sent_at IS NOT NULL OR (a.claim_token IS NOT NULL AND a.claimed_at > now()-interval '5 minutes') THEN RETURN NULL; END IF;
 SELECT email INTO e FROM auth.users WHERE id=subject_id;
 UPDATE public.signup_alerts SET claim_token=token,claimed_at=now(),audit_recorded=true WHERE user_id=subject_id;
 IF NOT a.audit_recorded THEN
 INSERT INTO public.audit_log(id,action,entity_type,entity_id,user_id,details) VALUES(gen_random_uuid(),'signup_pending_review','user',subject_id::text,subject_id::text,'New signup pending review — '||p.name||' ('||e||') from '||p.organization);
 END IF;
 RETURN jsonb_build_object('name',p.name,'organization',p.organization,'email',e,'signedUpAt',p.created_at,'deliveries',a.deliveries);
END $$;
CREATE FUNCTION public.record_signup_alert_delivery(subject_id uuid,token uuid,delivery text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF delivery NOT IN ('author','fallback','ack') THEN RAISE EXCEPTION 'Unknown delivery'; END IF;
 UPDATE public.signup_alerts SET deliveries=deliveries||jsonb_build_object(delivery,true) WHERE user_id=subject_id AND claim_token=token;
END $$;
CREATE FUNCTION public.finish_signup_alert(subject_id uuid,token uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 UPDATE public.signup_alerts SET sent_at=CASE WHEN deliveries @> '{"author":true,"fallback":true,"ack":true}'::jsonb THEN now() ELSE NULL END,claim_token=NULL,claimed_at=NULL WHERE user_id=subject_id AND claim_token=token;
END $$;
REVOKE ALL ON FUNCTION public.claim_signup_alert(uuid,uuid),public.record_signup_alert_delivery(uuid,uuid,text),public.finish_signup_alert(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_signup_alert(uuid,uuid),public.record_signup_alert_delivery(uuid,uuid,text),public.finish_signup_alert(uuid,uuid) TO service_role;