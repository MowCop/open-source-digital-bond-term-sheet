CREATE TABLE public.edgar_pipeline_runs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 received_at timestamptz NOT NULL DEFAULT now(),
 source text NOT NULL,
 type text NOT NULL,
 finished_at timestamptz NOT NULL,
 window_from timestamptz NOT NULL,
 window_to timestamptz NOT NULL,
 filings_listed integer, opened integer, passed integer, review integer,
 rejected integer, deferred integer, errors integer,
 reject_reasons jsonb NOT NULL DEFAULT '{}'::jsonb,
 sent integer, stored integer, replaced integer, already_reviewed integer, failed integer,
 raw jsonb NOT NULL
);
GRANT SELECT ON public.edgar_pipeline_runs TO authenticated;
GRANT ALL ON public.edgar_pipeline_runs TO service_role;
ALTER TABLE public.edgar_pipeline_runs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Master admins read pipeline runs" ON public.edgar_pipeline_runs FOR SELECT TO authenticated USING ((select public.has_role((select auth.uid()), 'master_admin')));
CREATE INDEX edgar_pipeline_runs_received_idx ON public.edgar_pipeline_runs (received_at DESC, id DESC);
CREATE INDEX edgar_pipeline_runs_finished_idx ON public.edgar_pipeline_runs (finished_at DESC, received_at DESC);
CREATE FUNCTION public.lock_edgar_pipeline_retention() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(746219031);
 RETURN NEW;
END;
$$;
CREATE FUNCTION public.prune_edgar_pipeline_runs() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
 DELETE FROM public.edgar_pipeline_runs WHERE id IN (SELECT id FROM public.edgar_pipeline_runs ORDER BY received_at DESC, id DESC OFFSET 500);
 RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.lock_edgar_pipeline_retention() FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.prune_edgar_pipeline_runs() FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lock_edgar_pipeline_retention() TO service_role;
GRANT EXECUTE ON FUNCTION public.prune_edgar_pipeline_runs() TO service_role;
CREATE TRIGGER edgar_pipeline_retention_lock BEFORE INSERT ON public.edgar_pipeline_runs FOR EACH ROW EXECUTE FUNCTION public.lock_edgar_pipeline_retention();
CREATE TRIGGER edgar_pipeline_retention AFTER INSERT ON public.edgar_pipeline_runs FOR EACH ROW EXECUTE FUNCTION public.prune_edgar_pipeline_runs();