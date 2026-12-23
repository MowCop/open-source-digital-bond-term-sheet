import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export interface DealSend {
  id: string;
  created_at: string;
  status: string;
  sent: boolean;
}

const londonDay = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' });
const londonDate = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'short' });
const londonTime = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

export function formatLastSent(createdAt: string, now = new Date()): string {
  const sentAt = new Date(createdAt);
  const time = londonTime.format(sentAt);
  return londonDay.format(sentAt) === londonDay.format(now)
    ? `Last sent ${time}`
    : `Last sent ${londonDate.format(sentAt)}, ${time}`;
}

export function lastSentText(sends: DealSend[], now = new Date()): string {
  const latest = sends.find(s => s.sent);
  return latest ? formatLastSent(latest.created_at, now) : 'Not sent yet';
}

export function useDealSends(dealId: string) {
  const queryClient = useQueryClient();
  const queryKey = ['deal-sends', dealId] as const;
  const { data: sends = [], isLoading: loading } = useQuery({
    queryKey,
    queryFn: async (): Promise<DealSend[]> => {
      const { data } = await supabase
        .from('alert_sends')
        .select('id,created_at,alert_send_chunks(status)')
        .eq('deal_id', dealId)
        .order('created_at', { ascending: false })
        .limit(10);
      return (data ?? []).map(s => ({
        id: s.id,
        created_at: s.created_at,
        status: s.alert_send_chunks.map(c => c.status).join(' / ') || 'pending',
        sent: s.alert_send_chunks.some(c => c.status === 'sent'),
      }));
    },
  });

  useEffect(() => {
    const reload = () => { void queryClient.invalidateQueries({ queryKey: ['deal-sends', dealId] }); };
    const channel = supabase.channel(`timeline-${dealId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'alert_send_chunks' }, reload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'alert_sends', filter: `deal_id=eq.${dealId}` }, reload)
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [dealId, queryClient]);

  return { sends, loading };
}
