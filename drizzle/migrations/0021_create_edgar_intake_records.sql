CREATE TABLE public.edgar_intake_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  received_at timestamptz NOT NULL DEFAULT now(),
  accession text NOT NULL UNIQUE,
  form text NOT NULL,
  filing_date date,
  company text,
  cik text,
  ciks text[] NOT NULL DEFAULT '{}',
  registration_no text,
  document_url text,
  stage text NOT NULL CHECK (stage IN ('preliminary','final')),
  instrument_type text,
  payload jsonb NOT NULL,
  payload_hash text NOT NULL,
  cusips text[] NOT NULL DEFAULT '{}',
  extractor_version text,
  crosswalk_version text,
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new','in_review','linked','ignored','duplicate')),
  deal_id text REFERENCES public.deals(id) ON DELETE SET NULL,
  matched_record_id uuid REFERENCES public.edgar_intake_records(id) ON DELETE SET NULL,
  duplicate_of uuid REFERENCES public.edgar_intake_records(id) ON DELETE SET NULL,
  reviewed_by uuid,
  reviewed_at timestamptz,
  notes text,
  ignore_reason text
);
GRANT SELECT, UPDATE ON public.edgar_intake_records TO authenticated;
GRANT ALL ON public.edgar_intake_records TO service_role;
ALTER TABLE public.edgar_intake_records ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Master admins read EDGAR intake" ON public.edgar_intake_records FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'master_admin'));
CREATE POLICY "Master admins update EDGAR intake" ON public.edgar_intake_records FOR UPDATE TO authenticated USING (public.has_role(auth.uid(), 'master_admin')) WITH CHECK (public.has_role(auth.uid(), 'master_admin'));
CREATE INDEX edgar_intake_received_idx ON public.edgar_intake_records (received_at DESC);
CREATE INDEX edgar_intake_regno_idx ON public.edgar_intake_records (registration_no);
CREATE INDEX edgar_intake_hash_idx ON public.edgar_intake_records (payload_hash);
CREATE INDEX edgar_intake_ciks_idx ON public.edgar_intake_records USING gin (ciks);
CREATE INDEX edgar_intake_cusips_idx ON public.edgar_intake_records USING gin (cusips);
CREATE INDEX edgar_intake_deal_idx ON public.edgar_intake_records (deal_id);
CREATE INDEX edgar_intake_matched_idx ON public.edgar_intake_records (matched_record_id);
CREATE INDEX edgar_intake_dup_idx ON public.edgar_intake_records (duplicate_of);