CREATE TABLE public.edgar_intake_tombstones (
  accession text PRIMARY KEY,
  company text,
  form text,
  filing_date date,
  ignore_reason text,
  ignored_at timestamptz,
  deleted_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.edgar_intake_tombstones ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Master admins read EDGAR tombstones" ON public.edgar_intake_tombstones
  FOR SELECT TO authenticated USING ((select public.has_role((select auth.uid()), 'master_admin'::public.app_role)));
REVOKE INSERT, UPDATE, DELETE ON public.edgar_intake_tombstones FROM anon, authenticated;
GRANT SELECT ON public.edgar_intake_tombstones TO authenticated;
GRANT ALL ON public.edgar_intake_tombstones TO service_role;

CREATE OR REPLACE FUNCTION public.prune_ignored_edgar_records(_cutoff timestamptz)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _ids uuid[];
  _n integer;
BEGIN
  SELECT coalesce(array_agg(id), '{}') INTO _ids
  FROM public.edgar_intake_records
  WHERE status = 'ignored' AND reviewed_at IS NOT NULL AND reviewed_at < _cutoff
  FOR UPDATE;
  IF cardinality(_ids) = 0 THEN RETURN 0; END IF;
  INSERT INTO public.edgar_intake_tombstones (accession, company, form, filing_date, ignore_reason, ignored_at)
    SELECT accession, company, form, filing_date, ignore_reason, reviewed_at
    FROM public.edgar_intake_records WHERE id = ANY(_ids)
  ON CONFLICT (accession) DO NOTHING;
  UPDATE public.edgar_intake_records SET matched_record_id = NULL
    WHERE matched_record_id = ANY(_ids) AND NOT (id = ANY(_ids));
  UPDATE public.edgar_intake_records SET duplicate_of = NULL
    WHERE duplicate_of = ANY(_ids) AND NOT (id = ANY(_ids));
  DELETE FROM public.edgar_intake_records WHERE id = ANY(_ids) AND status = 'ignored';
  GET DIAGNOSTICS _n = ROW_COUNT;
  RETURN _n;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.prune_ignored_edgar_records(timestamptz) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prune_ignored_edgar_records(timestamptz) TO service_role;