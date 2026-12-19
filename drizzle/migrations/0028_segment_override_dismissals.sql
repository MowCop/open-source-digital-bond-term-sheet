-- Dismissed "issuer segment differs from the ICMA party type default" items: who and when, one row per deal and combination.
-- Written only by dismiss_deal_check; cleared automatically when the saved segment or issuer party type changes.
CREATE TABLE public.deal_check_dismissals (
  deal_id text NOT NULL REFERENCES public.deals(id) ON DELETE CASCADE,
  check_key text NOT NULL,
  dismissed_by uuid NOT NULL,
  dismissed_by_name text NOT NULL,
  dismissed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (deal_id, check_key)
);
GRANT SELECT ON public.deal_check_dismissals TO authenticated;
GRANT ALL ON public.deal_check_dismissals TO service_role;
ALTER TABLE public.deal_check_dismissals ENABLE ROW LEVEL SECURITY;
CREATE POLICY "deal members read check dismissals" ON public.deal_check_dismissals
  FOR SELECT TO authenticated USING (public.can_access_deal(deal_id));

CREATE FUNCTION public.dismiss_deal_check(_deal text, _key text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE who text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.copilot_editor(_deal) THEN RAISE EXCEPTION 'Term editor required'; END IF;
  IF _key IS NULL OR _key !~ '^issuer-segment\|[A-Z_]{1,40}\|[A-Z_]{1,40}$' THEN RAISE EXCEPTION 'Unknown check'; END IF;
  SELECT coalesce(nullif(btrim(p.name), ''), p.email) INTO who FROM public.profiles p WHERE p.user_id = auth.uid();
  who := coalesce(who, auth.uid()::text);
  INSERT INTO public.deal_check_dismissals(deal_id, check_key, dismissed_by, dismissed_by_name)
  VALUES (_deal, _key, auth.uid(), who) ON CONFLICT (deal_id, check_key) DO NOTHING;
  IF NOT FOUND THEN RETURN; END IF;
  INSERT INTO public.audit_log(id, action, entity_type, entity_id, user_id, details)
  VALUES (gen_random_uuid()::text, 'DEAL_CHECK_DISMISSED', 'deal', _deal, auth.uid()::text,
          jsonb_build_object('check', 'issuer segment differs from ICMA party type default', 'segment', split_part(_key, '|', 2), 'partyType', split_part(_key, '|', 3), 'by', who)::text);
END $$;
REVOKE ALL ON FUNCTION public.dismiss_deal_check(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dismiss_deal_check(text, text) TO authenticated;

-- A dismissal holds only while the saved segment and issuer party type stay as they were.
CREATE FUNCTION public.deal_segment_signature(_state jsonb) RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT upper(coalesce(_state->'f'->>'x:issuerSegment', '')) || '|' || upper(coalesce((
    SELECT p->>'PartyType' FROM jsonb_array_elements(CASE WHEN jsonb_typeof(_state->'parties') = 'array' THEN _state->'parties' ELSE '[]'::jsonb END) p
     WHERE jsonb_typeof(p->'Roles') = 'array' AND p->'Roles' ? 'ISSUER' LIMIT 1), ''))
$$;
CREATE FUNCTION public.clear_segment_dismissals() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF public.deal_segment_signature(OLD.bdt_state) IS DISTINCT FROM public.deal_segment_signature(NEW.bdt_state) THEN
    DELETE FROM public.deal_check_dismissals WHERE deal_id = NEW.id AND check_key LIKE 'issuer-segment|%';
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER clear_segment_dismissals AFTER UPDATE OF bdt_state ON public.deals
  FOR EACH ROW EXECUTE FUNCTION public.clear_segment_dismissals();
