CREATE TABLE public.analytics_calls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id text NOT NULL UNIQUE,
  deal_id text NOT NULL,
  tranche text NOT NULL DEFAULT '',
  user_id uuid NOT NULL,
  caller text NOT NULL DEFAULT 'dts' CHECK (caller IN ('dts','copilot')),
  outcome text NOT NULL CHECK (outcome IN ('ok','timeout','unreachable','upstream_error','invalid','unauthorized')),
  http_status integer,
  attempts integer NOT NULL DEFAULT 1,
  edge_ms integer NOT NULL,
  client_ms integer,
  stamp jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX analytics_calls_deal_idx ON public.analytics_calls (deal_id, created_at DESC);
CREATE INDEX analytics_calls_created_idx ON public.analytics_calls (created_at DESC);
CREATE INDEX analytics_calls_user_idx ON public.analytics_calls (user_id);

GRANT SELECT ON public.analytics_calls TO authenticated;
GRANT UPDATE (client_ms) ON public.analytics_calls TO authenticated;
GRANT ALL ON public.analytics_calls TO service_role;

ALTER TABLE public.analytics_calls ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Deal members and admins read analytics calls" ON public.analytics_calls
  FOR SELECT TO authenticated
  USING (public.can_access_deal(deal_id) OR public.is_admin(auth.uid()));

CREATE POLICY "Callers record their own browser timing" ON public.analytics_calls
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE FUNCTION public.analytics_latency_summary(_hours integer DEFAULT 24)
RETURNS TABLE (calls bigint, failures bigint, edge_p50 integer, edge_p95 integer, client_p50 integer, client_p95 integer, last_call timestamptz)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT count(*),
         count(*) FILTER (WHERE outcome <> 'ok'),
         (percentile_cont(0.5) WITHIN GROUP (ORDER BY edge_ms))::integer,
         (percentile_cont(0.95) WITHIN GROUP (ORDER BY edge_ms))::integer,
         (percentile_cont(0.5) WITHIN GROUP (ORDER BY client_ms) FILTER (WHERE client_ms IS NOT NULL))::integer,
         (percentile_cont(0.95) WITHIN GROUP (ORDER BY client_ms) FILTER (WHERE client_ms IS NOT NULL))::integer,
         max(created_at)
  FROM public.analytics_calls
  WHERE created_at > now() - make_interval(hours => greatest(1, least(_hours, 720)));
$$;
GRANT EXECUTE ON FUNCTION public.analytics_latency_summary(integer) TO authenticated, service_role;