// Drives a draft's own test backend through its public API, bypassing the screens.
// Needs one approved master admin login. Usage: MASTER_EMAIL=.. MASTER_PASSWORD=.. DEAL_ID=.. bun scripts/access/stage1-api-check.mjs
import { createClient } from '@supabase/supabase-js';
import assert from 'node:assert/strict';

const url = 'http://127.0.0.1:8001'; // never a live address
const anonKey = process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.SUPABASE_ANON_KEY ?? process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const service = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY, options);
const visitor = createClient(url, anonKey, options);
const run = Date.now(), password = `Check-${run}!`, deal = process.env.DEAL_ID;
let checks = 0;
const ok = (label, value) => { assert.ok(value, label); checks++; };
const must = async (label, query) => { const r = await query; ok(`${label}: ${r.error?.message ?? ''}`, !r.error); return r.data; };
const refused = async (label, query) => { const r = await query; ok(`${label} should be refused, got ${JSON.stringify(r.data)}`, r.error || (Array.isArray(r.data) && r.data.length === 0)); };
const login = async (email, pass) => { const c = createClient(url, anonKey, options); const r = await c.auth.signInWithPassword({ email, password: pass }); assert.ifError(r.error); return { c, id: r.data.user.id, email, token: r.data.session.access_token }; };
/** Ordinary password sign-up, as the login page does it. */
const signUp = async name => {
  const c = createClient(url, anonKey, options), email = `${name}-${run}@example.com`;
  const r = await c.auth.signUp({ email, password, options: { data: { name, organization: 'Example Bank', role: 'master_admin', status: 'approved' } } });
  assert.ifError(r.error);
  return r.data.session ? { c, id: r.data.user.id, email, token: r.data.session.access_token } : login(email, password);
};
const state = async id => ({
  status: (await service.from('profiles').select('status').eq('user_id', id).maybeSingle()).data?.status,
  roles: (await service.from('user_roles').select('role').eq('user_id', id)).data.map(r => r.role).sort(),
});
const fn = async (who, name, body) => { const r = await fetch(`${url}/functions/v1/${name}`, { method: 'POST', headers: { Authorization: `Bearer ${who.token}`, apikey: anonKey, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json() }; };

const master = await login(process.env.MASTER_EMAIL, process.env.MASTER_PASSWORD);
const [syn, syn2, reader, pending, second] = await Promise.all(['syn', 'syn2', 'reader', 'pending', 'second'].map(signUp));
for (const p of [syn, reader, pending]) assert.deepEqual(await state(p.id), { status: 'pending', roles: [] });
await must('approve admin', master.c.rpc('admin_approve_user', { _user: syn.id, _role: 'syndicate_admin' }));
await must('approve admin 2', master.c.rpc('admin_approve_user', { _user: syn2.id, _role: 'syndicate_admin' }));
await must('approve with default role', master.c.rpc('admin_approve_user', { _user: reader.id }));
assert.deepEqual(await state(reader.id), { status: 'approved', roles: ['vendor_user'] });

// Syndicate admin: every direct route to the master role, for self and others.
const people = [syn, syn2, reader, pending, master], before = await Promise.all(people.map(p => state(p.id)));
for (const t of people) {
  await refused('insert role', syn.c.from('user_roles').insert({ user_id: t.id, role: 'master_admin' }).select());
  await refused('update role', syn.c.from('user_roles').update({ role: 'master_admin' }).eq('user_id', t.id).select());
  await refused('delete role', syn.c.from('user_roles').delete().eq('user_id', t.id).select());
  await refused('set status', syn.c.from('profiles').update({ status: 'approved' }).eq('user_id', t.id).select());
  await refused('set email', syn.c.from('profiles').update({ email: master.email }).eq('user_id', t.id).select());
  await refused('insert profile', syn.c.from('profiles').upsert({ user_id: t.id, email: t.email, status: 'approved' }).select());
  await refused('appoint', syn.c.rpc('appoint_master_admin', { _user: t.id }));
  await refused('approve as master', syn.c.rpc('admin_approve_user', { _user: t.id, _role: 'master_admin' }));
  await refused('change role', syn.c.rpc('admin_set_user_role', { _user: t.id, _role: 'syndicate_admin' }));
  await refused('reject', syn.c.rpc('admin_set_user_status', { _user: t.id, _status: 'rejected' }));
  await refused('prepare deletion', syn.c.rpc('admin_prepare_user_deletion', { _user: t.id }));
  for (const role of ['master_admin', 'syndicate_admin', 'dcm']) if (!(role === 'syndicate_admin' && [syn, syn2].includes(t))) await refused(`deal team ${role}`, syn.c.rpc('assign_deal_actor', { _deal: deal, _user: t.id, _role: role }));
  ok('delete function forbidden', (await fn(syn, 'admin-delete-user', { user_id: t.id })).status === 403);
}
assert.deepEqual(await Promise.all(people.map(p => state(p.id))), before);

// Self-service, audit and signed-out visitors.
for (const p of [master, reader, pending]) {
  await refused('own status', p.c.from('profiles').update({ status: 'approved' }).eq('user_id', p.id).select());
  await refused('own role', p.c.rpc('admin_set_user_role', { _user: p.id, _role: 'syndicate_admin' }));
}
await must('own name', reader.c.from('profiles').update({ name: 'Reader', organization: 'Stated Bank' }).eq('user_id', reader.id));
await refused('forged approval entry', syn.c.from('audit_log').insert({ id: `forged-${run}`, action: 'USER_APPROVED', entity_type: 'user', entity_id: syn.id, user_id: master.id, details: '' }));
await must('ordinary entry', syn.c.from('audit_log').insert({ id: `entry-${run}`, action: 'DEAL_UPDATED', entity_type: 'deal', entity_id: deal, user_id: master.id, details: '' }));
ok('real actor stamped', (await service.from('audit_log').select('user_id').eq('id', `entry-${run}`).single()).data.user_id === syn.id);
await refused('visitor role lookup', visitor.rpc('is_admin', { _user_id: master.id }));
await refused('visitor approval', visitor.rpc('admin_approve_user', { _user: pending.id }));

// Service credentials cannot bypass the guards either.
await refused('service grant', service.from('user_roles').insert({ user_id: reader.id, role: 'master_admin' }).select());
await refused('service removes last master', service.from('user_roles').delete().eq('user_id', master.id).select());
await refused('service rejects last master', service.from('profiles').update({ status: 'rejected' }).eq('user_id', master.id).select());
for (const r of [await service.auth.admin.updateUserById(master.id, { ban_duration: '24h' }), await service.auth.admin.deleteUser(master.id), await service.auth.admin.deleteUser(master.id, true)]) ok('login service cannot ban or delete the last master', r.error);
assert.deepEqual(await state(master.id), { status: 'approved', roles: ['master_admin'] });
await login(process.env.MASTER_EMAIL, process.env.MASTER_PASSWORD);

// Normal flows.
await must('role change', master.c.rpc('admin_set_user_role', { _user: reader.id, _role: 'dcm' }));
await must('deal team', syn.c.rpc('assign_deal_actor', { _deal: deal, _user: reader.id, _role: 'dcm' }));
assert.deepEqual((await state(reader.id)).roles, ['dcm']);
await must('reject', master.c.rpc('admin_set_user_status', { _user: pending.id, _status: 'rejected' }));
await must('disable admin', master.c.rpc('admin_set_user_status', { _user: syn2.id, _status: 'disabled' }));
ok('disabled admin sees no other profiles', (await syn2.c.from('profiles').select('user_id')).data.length === 1);
for (const [name, body] of [['invite-guest', { email: 'g@example.com', dealIds: [deal] }], ['notify-user-on-approval', { userId: reader.id }], ['generate-bulletin-from-deal', { dealId: deal }], ['extract-deal-from-chat', { text: 'x'.repeat(30) }]]) {
  const r = await fn(syn2, name, body); ok(`${name} refuses a disabled admin: ${r.status}`, r.status === 403);
}
const invite = await fn(syn, 'invite-guest', { email: 'g@example.com', dealIds: [deal] });
ok('guest invite still works', invite.status === 200);
ok('guest passcode login still works', (await (await fetch(`${url}/functions/v1/guest-login`, { method: 'POST', headers: { apikey: anonKey, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'g@example.com', passcode: invite.body.passcode }) })).json()).ok);
const deleted = await fn(master, 'admin-delete-user', { user_id: pending.id });
ok(`permanent deletion: ${JSON.stringify(deleted.body)}`, deleted.status === 200 && (await service.auth.admin.getUserById(pending.id)).error);
const trail = (await service.from('audit_log').select('action,user_id').eq('entity_id', pending.id)).data;
ok('deletion names the real admin', ['USER_DELETION_STARTED', 'USER_HARD_DELETED'].every(a => trail.some(t => t.action === a && t.user_id === master.id)));
ok('self deletion refused', (await fn(master, 'admin-delete-user', { user_id: master.id })).status === 403);

// Two masters demoting each other at the same moment: exactly one succeeds, every time.
await must('appoint', master.c.rpc('appoint_master_admin', { _user: second.id }));
for (let i = 0; i < 25; i++) {
  const r = await Promise.all([master.c.rpc('admin_set_user_role', { _user: second.id, _role: 'vendor_user' }), second.c.rpc('admin_set_user_role', { _user: master.id, _role: 'vendor_user' })]);
  ok(`round ${i}: one demotion wins`, r.filter(x => !x.error).length === 1);
  const [winner, loser] = r[0].error ? [second, master] : [master, second];
  assert.deepEqual([(await state(winner.id)).roles, (await state(loser.id)).roles], [['master_admin'], ['vendor_user']]);
  await must('re-appoint', winner.c.rpc('appoint_master_admin', { _user: loser.id }));
}
await must('leave one master', master.c.rpc('admin_set_user_role', { _user: second.id, _role: 'vendor_user' }));
console.log(`${checks} API checks passed`);
