-- Regulatory capital confirm-from-documents ticks: one row per ticked item, saved the moment it is ticked.
-- Rows are written only by set_regcap_confirmation, which records who and when and audits ticks and unticks.
CREATE TABLE public.deal_regcap_confirmations (
  deal_id text NOT NULL REFERENCES public.deals(id) ON DELETE CASCADE,
  tranche_id text NOT NULL,
  item text NOT NULL,
  confirmed_by uuid NOT NULL,
  confirmed_by_name text NOT NULL,
  confirmed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (deal_id, tranche_id, item)
);
GRANT SELECT ON public.deal_regcap_confirmations TO authenticated;
GRANT ALL ON public.deal_regcap_confirmations TO service_role;
ALTER TABLE public.deal_regcap_confirmations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "deal members read regcap confirmations" ON public.deal_regcap_confirmations
  FOR SELECT TO authenticated USING (public.can_access_deal(deal_id));

CREATE FUNCTION public.set_regcap_confirmation(_deal text, _tranche text, _item text, _confirmed boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE who text; label text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.copilot_editor(_deal) THEN RAISE EXCEPTION 'Term editor required'; END IF;
  IF coalesce(btrim(_tranche), '') = '' OR coalesce(btrim(_item), '') = '' OR length(_item) > 500 OR _confirmed IS NULL THEN
    RAISE EXCEPTION 'Tranche and item required';
  END IF;
  SELECT coalesce(nullif(btrim(p.name), ''), p.email) INTO who FROM public.profiles p WHERE p.user_id = auth.uid();
  who := coalesce(who, auth.uid()::text);
  SELECT t->>'label' INTO label
    FROM public.deals d,
         jsonb_array_elements(CASE WHEN jsonb_typeof(d.deal_workspace->'tranches') = 'array' THEN d.deal_workspace->'tranches' ELSE '[]'::jsonb END) t
   WHERE d.id = _deal AND t->>'id' = _tranche LIMIT 1;
  label := coalesce(nullif(label, ''), _tranche);
  IF _confirmed THEN
    INSERT INTO public.deal_regcap_confirmations(deal_id, tranche_id, item, confirmed_by, confirmed_by_name)
    VALUES (_deal, _tranche, _item, auth.uid(), who) ON CONFLICT (deal_id, tranche_id, item) DO NOTHING;
  ELSE
    DELETE FROM public.deal_regcap_confirmations WHERE deal_id = _deal AND tranche_id = _tranche AND item = _item;
  END IF;
  IF NOT FOUND THEN RETURN; END IF;
  INSERT INTO public.audit_log(id, action, entity_type, entity_id, user_id, details)
  VALUES (gen_random_uuid()::text, CASE WHEN _confirmed THEN 'REGCAP_CONFIRMED' ELSE 'REGCAP_UNCONFIRMED' END, 'deal', _deal, auth.uid()::text,
          jsonb_build_object('tranche', label, 'item', _item, 'by', who)::text);
END $$;
REVOKE ALL ON FUNCTION public.set_regcap_confirmation(text, text, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_regcap_confirmation(text, text, text, boolean) TO authenticated;
