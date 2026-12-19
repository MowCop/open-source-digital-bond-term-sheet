import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { regCapTrancheId, type RegCapConfirmationRow } from '@/lib/analytics';

/** A deal's regulatory capital ticks. Each change is saved at once; the backend records who and when and audits it. */
export function useRegCapConfirmations(dealId: string) {
  const client = useQueryClient();
  const key = ['regcap-confirmations', dealId];
  const { data } = useQuery({
    queryKey: key,
    queryFn: async (): Promise<RegCapConfirmationRow[]> => {
      const { data, error } = await supabase.from('deal_regcap_confirmations').select('tranche_id,item,confirmed_by_name,confirmed_at').eq('deal_id', dealId);
      if (error) throw error;
      return data ?? [];
    },
  });
  const change = useMutation({
    mutationFn: async (v: { trancheKey: string; item: string; confirmed: boolean }) => {
      const { error } = await supabase.rpc('set_regcap_confirmation', { _deal: dealId, _tranche: regCapTrancheId(v.trancheKey), _item: v.item, _confirmed: v.confirmed });
      if (error) throw error;
    },
    onError: () => toast.error('Confirmation not saved'),
    onSettled: () => client.invalidateQueries({ queryKey: key }),
  });
  return { rows: data, saving: change.isPending, set: (trancheKey: string, item: string, confirmed: boolean) => change.mutate({ trancheKey, item, confirmed }) };
}
