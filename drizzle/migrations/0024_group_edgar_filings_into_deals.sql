ALTER TABLE public.edgar_intake_records
  ADD COLUMN deal_group_id uuid,
  ADD COLUMN deal_group_flags text[] NOT NULL DEFAULT '{}';

CREATE INDEX edgar_intake_records_deal_group_idx ON public.edgar_intake_records (deal_group_id, received_at DESC);
CREATE INDEX edgar_intake_records_cusips_idx ON public.edgar_intake_records USING gin (cusips);
CREATE INDEX edgar_intake_records_ciks_idx ON public.edgar_intake_records USING gin (ciks);
CREATE INDEX edgar_intake_records_shelf_date_idx ON public.edgar_intake_records (registration_no, filing_date);

CREATE OR REPLACE FUNCTION public.find_edgar_deal_group(
  _cusips text[],
  _ciks text[],
  _registration_no text,
  _filing_date date,
  _stage text,
  _tranches jsonb
)
RETURNS TABLE(deal_group_id uuid, group_status text, deal_id text, ignore_reason text, flags text[])
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH incoming AS (
    SELECT
      lower(trim(t.value ->> 'coupon_type')) AS coupon_type,
      coalesce(
        nullif(t.value ->> 'maturity_year', '')::integer,
        nullif(substring(t.value ->> 'maturity_date' from '^\d{4}'), '')::integer
      ) AS maturity_year
    FROM jsonb_array_elements(coalesce(_tranches, '[]'::jsonb)) AS t(value)
  ), candidates AS (
    SELECT
      r.deal_group_id,
      r.received_at,
      (cardinality(coalesce(_cusips, '{}')) > 0 AND r.cusips && coalesce(_cusips, '{}')) AS shared_cusip,
      EXISTS (
        SELECT 1
        FROM jsonb_array_elements(coalesce(r.payload -> 'tranches', '[]'::jsonb)) AS pt(value)
        CROSS JOIN incoming AS it
        WHERE nullif(trim(pt.value ->> 'coupon_type'), '') IS NOT NULL
          AND lower(trim(pt.value ->> 'coupon_type')) = it.coupon_type
          AND (
            coalesce(
              nullif(pt.value ->> 'maturity_year', '')::integer,
              nullif(substring(pt.value ->> 'maturity_date' from '^\d{4}'), '')::integer
            ) = it.maturity_year
            OR (coalesce(
              nullif(pt.value ->> 'maturity_year', '')::integer,
              nullif(substring(pt.value ->> 'maturity_date' from '^\d{4}'), '')::integer
            ) IS NULL AND r.stage = 'preliminary')
            OR (it.maturity_year IS NULL AND _stage = 'preliminary')
          )
      ) AS shared_shape,
      EXISTS (
        SELECT 1
        FROM jsonb_array_elements(coalesce(r.payload -> 'tranches', '[]'::jsonb)) AS pt(value)
        CROSS JOIN incoming AS it
        WHERE nullif(trim(pt.value ->> 'coupon_type'), '') IS NOT NULL
          AND lower(trim(pt.value ->> 'coupon_type')) = it.coupon_type
          AND ((coalesce(
              nullif(pt.value ->> 'maturity_year', '')::integer,
              nullif(substring(pt.value ->> 'maturity_date' from '^\d{4}'), '')::integer
            ) IS NULL AND r.stage = 'preliminary')
            OR (it.maturity_year IS NULL AND _stage = 'preliminary'))
      ) AS blank_preliminary_year
    FROM public.edgar_intake_records AS r
    WHERE r.deal_group_id IS NOT NULL
  ), matched AS (
    SELECT c.*
    FROM candidates AS c
    JOIN public.edgar_intake_records AS r ON r.deal_group_id = c.deal_group_id AND r.received_at = c.received_at
    WHERE c.shared_cusip
      OR (
        nullif(trim(coalesce(_registration_no, '')), '') IS NOT NULL
        AND r.registration_no = _registration_no
        AND cardinality(coalesce(_ciks, '{}')) > 0
        AND r.ciks && coalesce(_ciks, '{}')
        AND _filing_date IS NOT NULL
        AND r.filing_date IS NOT NULL
        AND abs(r.filing_date - _filing_date) <= 10
        AND c.shared_shape
      )
    ORDER BY c.shared_cusip DESC, c.received_at DESC
    LIMIT 1
  )
  SELECT
    m.deal_group_id,
    CASE WHEN EXISTS (
      SELECT 1 FROM public.edgar_intake_records g
      WHERE g.deal_group_id = m.deal_group_id AND g.status = 'ignored'
    ) THEN 'ignored' ELSE 'new' END AS group_status,
    (SELECT g.deal_id FROM public.edgar_intake_records g
      WHERE g.deal_group_id = m.deal_group_id AND g.deal_id IS NOT NULL
      ORDER BY g.received_at DESC LIMIT 1) AS deal_id,
    (SELECT g.ignore_reason FROM public.edgar_intake_records g
      WHERE g.deal_group_id = m.deal_group_id AND g.status = 'ignored'
      ORDER BY g.reviewed_at DESC NULLS LAST LIMIT 1) AS ignore_reason,
    CASE WHEN NOT m.shared_cusip AND m.blank_preliminary_year
      THEN ARRAY['Preliminary maturity year is blank — confirm the deal group']
      ELSE '{}'::text[] END AS flags
  FROM matched AS m;
$$;
REVOKE EXECUTE ON FUNCTION public.find_edgar_deal_group(text[], text[], text, date, text, jsonb) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.find_edgar_deal_group(text[], text[], text, date, text, jsonb) TO service_role;

DO $$
DECLARE
  r record;
  m record;
BEGIN
  FOR r IN SELECT * FROM public.edgar_intake_records WHERE deal_group_id IS NULL ORDER BY received_at, id
  LOOP
    SELECT * INTO m FROM public.find_edgar_deal_group(r.cusips, r.ciks, r.registration_no, r.filing_date, r.stage, r.payload -> 'tranches');
    IF m.deal_group_id IS NOT NULL THEN
      UPDATE public.edgar_intake_records
      SET deal_group_id = m.deal_group_id,
          deal_group_flags = m.flags,
          deal_id = coalesce(deal_id, m.deal_id),
          status = CASE WHEN m.group_status = 'ignored' THEN 'ignored' ELSE status END,
          ignore_reason = CASE WHEN m.group_status = 'ignored' THEN coalesce(ignore_reason, m.ignore_reason, 'Ignored with filing group') ELSE ignore_reason END,
          reviewed_at = CASE WHEN m.group_status = 'ignored' THEN coalesce(reviewed_at, now()) ELSE reviewed_at END
      WHERE id = r.id;
    ELSE
      UPDATE public.edgar_intake_records SET deal_group_id = gen_random_uuid() WHERE id = r.id;
    END IF;
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.prune_ignored_edgar_records(_cutoff timestamptz)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _groups uuid[];
  _ids uuid[];
  _n integer;
BEGIN
  SELECT coalesce(array_agg(DISTINCT deal_group_id), '{}') INTO _groups
  FROM public.edgar_intake_records
  WHERE status = 'ignored' AND reviewed_at IS NOT NULL AND reviewed_at < _cutoff
    AND deal_group_id IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.edgar_intake_records linked
      WHERE linked.deal_group_id = edgar_intake_records.deal_group_id AND linked.status = 'linked'
    );

  SELECT coalesce(array_agg(id), '{}') INTO _ids
  FROM public.edgar_intake_records
  WHERE (deal_group_id = ANY(_groups))
     OR (deal_group_id IS NULL AND status = 'ignored' AND reviewed_at IS NOT NULL AND reviewed_at < _cutoff)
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
  DELETE FROM public.edgar_intake_records WHERE id = ANY(_ids);
  GET DIAGNOSTICS _n = ROW_COUNT;
  RETURN _n;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.prune_ignored_edgar_records(timestamptz) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prune_ignored_edgar_records(timestamptz) TO service_role;

COMMENT ON COLUMN public.edgar_intake_records.deal_group_id IS 'Shared by all SEC filings for one bond deal; the intake list shows one row per group.';
COMMENT ON COLUMN public.edgar_intake_records.deal_group_flags IS 'Human-review flags from deal grouping, including a blank preliminary maturity year.';