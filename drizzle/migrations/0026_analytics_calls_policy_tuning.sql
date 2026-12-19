DROP POLICY "Deal members and admins read analytics calls" ON public.analytics_calls;
DROP POLICY "Callers record their own browser timing" ON public.analytics_calls;
CREATE POLICY "Deal members and admins read analytics calls" ON public.analytics_calls
  FOR SELECT TO authenticated
  USING (public.can_access_deal(deal_id) OR (select public.is_admin((select auth.uid()))));
CREATE POLICY "Callers record their own browser timing" ON public.analytics_calls
  FOR UPDATE TO authenticated
  USING (user_id = (select auth.uid()))
  WITH CHECK (user_id = (select auth.uid()));