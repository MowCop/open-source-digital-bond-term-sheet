import { supabase } from '@/integrations/supabase/client';
import type { Transport } from './store';
import type { AdapterReply } from './types';

/** The only browser path to the Analytics Service: the `analytics` backend adapter. Records the browser round-trip time. */
export const adapterTransport: Transport = async (body, signal) => {
  const started = performance.now();
  const { data: { session } } = await supabase.auth.getSession();
  const r = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/analytics`, {
    method: 'POST', signal,
    headers: { 'Content-Type': 'application/json', apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${session?.access_token ?? ''}` },
    body: JSON.stringify(body),
  });
  if (!r.ok) return { unavailable: true, reason: 'unreachable' };
  const reply = await r.json() as AdapterReply;
  if (reply.recorded) {
    const client_ms = Math.round(performance.now() - started);
    void supabase.from('analytics_calls').update({ client_ms }).eq('request_id', body.request.request_id).then(() => undefined);
  }
  return reply;
};
