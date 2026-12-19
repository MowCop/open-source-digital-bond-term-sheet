import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';

/** Deal Checker items a banker dismissed on the record (who and when are set by the backend and audited). */
export function useCheckDismissals(dealId?: string) {
  const client = useQueryClient();
  const key = ['check-dismissals', dealId];
  const { data } = useQuery({
    queryKey: key,
    enabled: !!dealId,
    queryFn: async () => {
      const { data, error } = await supabase.from('deal_check_dismissals').select('check_key').eq('deal_id', dealId!);
      if (error) throw error;
      return (data ?? []).map(r => r.check_key);
    },
  });
  const change = useMutation({
    mutationFn: async (checkKey: string) => {
      const { error } = await supabase.rpc('dismiss_deal_check', { _deal: dealId!, _key: checkKey });
      if (error) throw error;
    },
    onError: () => toast.error('Dismissal not saved'),
    onSettled: () => client.invalidateQueries({ queryKey: key }),
  });
  const dismissed = useMemo(() => new Set(data ?? []), [data]);
  return { dismissed, dismiss: (checkKey: string) => { if (dealId) change.mutate(checkKey); } };
}
