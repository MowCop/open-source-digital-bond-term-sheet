import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { z } from 'npm:zod@3';

const Body = z.object({ user_id: z.string().uuid() });
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  try {
    const authorization = req.headers.get('Authorization') ?? '';
    if (!authorization.startsWith('Bearer ')) return json({ error: 'Missing auth' }, 401);
    const url = Deno.env.get('SUPABASE_URL')!;
    const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: authorization } } });
    const { data: auth, error: authError } = await caller.auth.getUser(authorization.slice(7));
    if (authError || !auth.user) return json({ error: 'Invalid auth' }, 401);

    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json({ error: 'user_id required', details: parsed.error.flatten().fieldErrors }, 400);
    const { user_id } = parsed.data;

    // The database checks the caller, protects the last master admin, removes access and records who did it.
    const { data: email, error } = await caller.rpc('admin_prepare_user_deletion', { _user: user_id });
    if (error) return json({ error: error.message }, error.code === '42501' ? 403 : 400);

    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { error: deleteError } = await admin.auth.admin.deleteUser(user_id);
    if (deleteError) return json({ error: `Access removed, but the login could not be deleted: ${deleteError.message}` }, 500);

    const { error: auditError } = await admin.from('audit_log').insert({
      id: crypto.randomUUID(), action: 'USER_HARD_DELETED', entity_type: 'user', entity_id: user_id,
      user_id: auth.user.id, details: `Permanently deleted ${email ?? user_id}`,
    });
    if (auditError) console.error('Deletion audit failed', auditError.message);
    return json({ ok: true });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : 'Deletion failed' }, 500);
  }
});
