import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors'
import { notifySignup } from './notify.ts'
import { sendAndLog } from '../_shared/send-and-log.ts'
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

// The primary recipient is the AUTHOR_NOTIFICATION_EMAIL secret (set in Lovable Cloud),
// so no personal address is kept in source. The business mailbox is the fallback.
const FALLBACK_EMAIL = 'karl@eurobondmarkets.com';
const AUTHOR_EMAIL = Deno.env.get('AUTHOR_NOTIFICATION_EMAIL') || FALLBACK_EMAIL;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405, headers: corsHeaders });
  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return new Response(JSON.stringify({ ok: false, error: 'Unauthorized' }), {
        status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    const userClient = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: authHeader } } },
    );
    const token = authHeader.replace('Bearer ', '');
    const { data: userData, error: userErr } = await userClient.auth.getUser(token);
    if (userErr || !userData?.user) {
      return new Response(JSON.stringify({ ok: false, error: 'Unauthorized' }), {
        status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    const callerId = userData.user.id;
    // Identity and message content come exclusively from Auth and saved profile data.
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    );
    const result = await notifySignup(callerId, AUTHOR_EMAIL, FALLBACK_EMAIL, {
      claim: async (subject_id, token) => {
        const { data, error } = await supabase.rpc('claim_signup_alert', { subject_id, token });
        if (error) throw error;
        return data;
      },
      record: async (subject_id, token, delivery) => {
        const { error } = await supabase.rpc('record_signup_alert_delivery', { subject_id, token, delivery });
        if (error) throw error;
      },
      finish: async (subject_id, token) => {
        const { error } = await supabase.rpc('finish_signup_alert', { subject_id, token });
        if (error) throw error;
      },
      send: sendAndLog,
    });

    return new Response(JSON.stringify(result), {
      status: result.ok ? 200 : 503, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (e: any) {
    return new Response(JSON.stringify({ ok: false, error: e.message }), {
      status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});