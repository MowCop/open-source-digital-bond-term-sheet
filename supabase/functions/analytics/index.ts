import { createClient } from 'npm:@supabase/supabase-js@2';
import { handle } from './handler.ts';

const url = Deno.env.get('SUPABASE_URL') ?? '';
const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', { auth: { persistSession: false, autoRefreshToken: false } });
const asCaller = (req: Request) => createClient(url, Deno.env.get('SUPABASE_ANON_KEY') ?? '', {
  global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }, auth: { persistSession: false, autoRefreshToken: false },
});

Deno.serve((req) => handle(req, {
  env: (name) => Deno.env.get(name),
  user: async (r) => {
    const token = (r.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    if (!token) return null;
    const { data, error } = await admin.auth.getUser(token);
    return error || !data.user ? null : { id: data.user.id };
  },
  canAccessDeal: async (r, dealId) => {
    const { data } = await asCaller(r).from('deals').select('id').eq('id', dealId).maybeSingle();
    return !!data;
  },
  record: async (row) => !(await admin.from('analytics_calls').insert(row)).error,
  log: (line) => console.log(line),
}));
