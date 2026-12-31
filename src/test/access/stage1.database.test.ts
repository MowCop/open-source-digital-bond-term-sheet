// @vitest-environment node
import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const root = new URL('../../../', import.meta.url);
const read = (p: string) => readFileSync(new URL(p, root), 'utf8');
const migrations = readdirSync(new URL('drizzle/migrations/', root));
const migration = (n: string) => read(`drizzle/migrations/${migrations.find(f => f.startsWith(n) && f.endsWith('.sql'))}`);
const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [master, second, synA, synB, reader, pending, dcm] = [1, 2, 3, 4, 5, 6, 7].map(uid);

let db: PGlite;
const q = async (sql: string, args: unknown[] = []) => (await db.query<Record<string, any>>(sql, args)).rows;
/** Runs one request the way the API does: its own login role, then the caller's role and identity. */
async function as<T>(session: string, role: string | null, id: string, run: () => Promise<T>): Promise<T> {
  await db.exec(`SET SESSION AUTHORIZATION ${session}`);
  try {
    if (role) await db.exec(`SET ROLE ${role}`);
    await q("select set_config('request.jwt.claim.sub',$1,false)", [id]);
    return await run();
  } finally {
    await db.exec("RESET ROLE; SET SESSION AUTHORIZATION postgres; select set_config('request.jwt.claim.sub','',false)");
  }
}
const user = <T>(id: string, run: () => Promise<T>) => as('authenticator', 'authenticated', id, run);
const service = <T>(run: () => Promise<T>) => as('authenticator', 'service_role', '', run);
const loginService = <T>(run: () => Promise<T>) => as('supabase_auth_admin', null, '', run);
const call = (id: string, sql: string, args: unknown[] = []) => user(id, () => q(sql, args));
const roles = async (id: string) => (await q('select role::text from user_roles where user_id=$1 order by role', [id])).map(r => r.role);
const status = async (id: string) => (await q('select status::text from profiles where user_id=$1', [id]))[0]?.status;
const audit = async (id: string) => q('select action,user_id,details from audit_log where entity_id=$1 order by timestamp', [id]);
const snapshot = async () => ({ r: await q('select user_id,role::text from user_roles order by 1,2'), p: await q('select user_id,email,status::text from profiles order by 1') });
const signUp = (n: number, meta: object = {}) => loginService(() => q('insert into auth.users(id,email,encrypted_password,raw_user_meta_data,email_confirmed_at) values($1,$2,$3,$4,now())', [uid(n), `p${n}@example.test`, 'hash', JSON.stringify(meta)]));

async function build(masters: string[]) {
  db = new PGlite();
  await db.exec(read('src/test/access/fixtures/0032_baseline.sql'));
  for (const [n, role] of [[1, 'master_admin'], [2, 'master_admin'], [3, 'syndicate_admin'], [4, 'syndicate_admin'], [5, 'vendor_user'], [6, null], [7, 'dcm']] as const) {
    await q('insert into auth.users(id,email,encrypted_password,email_confirmed_at) values($1,$2,$3,now())', [uid(n), `p${n}@example.test`, 'hash']);
    if (!role) continue;
    await db.exec('ALTER TABLE profiles DISABLE TRIGGER USER');
    await q("update profiles set status='approved' where user_id=$1", [uid(n)]);
    await db.exec('ALTER TABLE profiles ENABLE TRIGGER USER');
    await q('insert into user_roles(user_id,role) values($1,$2)', [uid(n), role === 'master_admin' && !masters.includes(uid(n)) ? 'vendor_user' : role]);
  }
  await q("insert into deals values('deal','Mandate','{}')");
  for (const n of ['0030', '0031', '0032']) await db.exec(migration(n));
  const before = await snapshot();
  await db.exec(migration('0033'));
  expect(await snapshot()).toEqual(before);
}
let ready: Awaited<ReturnType<PGlite['dumpDataDir']>>;
beforeAll(async () => { await build([master, second]); ready = await db.dumpDataDir('none'); await db.close(); }, 60000);
beforeEach(async () => { db = new PGlite({ loadDataDir: ready }); await db.waitReady; }, 60000);
afterEach(() => db.close());

describe('existing master admins', () => {
  it('one or several keep their role, status and powers through the migration', async () => {
    await call(master, 'select admin_approve_user($1)', [pending]);
    await call(second, "select admin_set_user_role($1,'counsel')", [dcm]);
    await build([master]);
    await call(master, 'select admin_approve_user($1)', [pending]);
    expect(await roles(pending)).toEqual(['vendor_user']);
  }, 60000);
});

describe('a syndicate admin calling the API directly', () => {
  const unchanged = async (sql: string, args: unknown[] = [], message = /permission denied|required|own|recorded by the server|not hold|does not exist|violates/) => {
    const before = await snapshot();
    await expect(call(synB, sql, args)).rejects.toThrow(message);
    expect(await snapshot()).toEqual(before);
  };
  it('cannot write the roles table, for self or others', async () => {
    for (const target of [synB, synA, pending, master]) await unchanged("insert into user_roles(user_id,role) values($1,'master_admin')", [target]);
    for (const target of [synB, synA, master]) {
      await unchanged("update user_roles set role='master_admin' where user_id=$1", [target]);
      await unchanged('delete from user_roles where user_id=$1', [target]);
    }
  });
  it('cannot use any role function, for self or others', async () => {
    for (const target of [synB, synA, reader, pending, master]) {
      await unchanged('select appoint_master_admin($1)', [target], /Master admin required/);
      for (const role of ['master_admin', 'syndicate_admin', 'vendor_user']) {
        await unchanged('select admin_set_user_role($1,$2)', [target, role], /Master admin required/);
        await unchanged('select admin_approve_user($1,$2)', [target, role], /Master admin required/);
      }
      for (const s of ['rejected', 'disabled']) await unchanged('select admin_set_user_status($1,$2)', [target, s], /Master admin required/);
      await unchanged('select admin_prepare_user_deletion($1)', [target], /Master admin required/);
    }
    await unchanged("select admin_set_actor_role('x','dcm')", [], /does not exist/);
    for (const fn of ['begin_access_change', 'assert_other_master']) await unchanged(`select ${fn}($1)`, [master], /permission denied/);
  });
  it('cannot grant any role through a deal team', async () => {
    await unchanged("select assign_deal_actor('deal',$1,'syndicate_admin')", [reader], /does not hold/);
    await unchanged("select assign_deal_actor('deal',$1,'dcm')", [synB], /does not hold/);
    await unchanged("select assign_deal_actor('deal',$1,'master_admin')", [synB], /Invalid deal team role/);
    await unchanged("insert into deal_team_members values('deal',$1,'syndicate_admin')", [reader], /row-level security/);
    expect(await q('select * from deal_team_members')).toEqual([]);
  });
  it('cannot change status, email or insert a profile', async () => {
    await unchanged("update profiles set status='approved' where user_id=$1", [pending]);
    await unchanged("update profiles set status='rejected' where user_id=$1", [master]);
    await unchanged("update profiles set email='p1@example.test' where user_id=$1", [synB]);
    await call(synB, "update profiles set name='Hijacked' where user_id=$1", [master]);
    expect((await q('select name from profiles where user_id=$1', [master]))[0].name).toBe('p1@example.test');
  });
  it('still assigns people who already hold the role to a deal team', async () => {
    await call(synA, "select assign_deal_actor('deal',$1,'dcm')", [dcm]);
    expect(await roles(dcm)).toEqual(['dcm']);
    expect(await audit('deal')).toMatchObject([{ action: 'DEAL_TEAM_ASSIGNED', user_id: synA }]);
  });
});

describe('self-service limits', () => {
  it('nobody changes their own role or status, including a master', async () => {
    for (const id of [master, synA, reader, pending]) {
      for (const sql of ["select admin_set_user_role($1,'vendor_user')", "select admin_set_user_status($1,'disabled')", 'select admin_approve_user($1)', 'select appoint_master_admin($1)', 'select admin_prepare_user_deletion($1)'])
        await expect(call(id, sql, [id])).rejects.toThrow(/own role or status|Master admin required/);
      for (const sql of ["update profiles set status='approved' where user_id=$1", "update profiles set email='x@example.test' where user_id=$1", "update user_roles set role='master_admin' where user_id=$1"])
        await expect(call(id, sql, [id])).rejects.toThrow('permission denied');
    }
    // The guard also refuses when table permissions are not in the way.
    await db.exec('GRANT ALL ON user_roles, profiles TO service_role');
    for (const [sql, message] of [["delete from user_roles where user_id=$1", 'own role'], ["update profiles set status='rejected' where user_id=$1", 'own status']] as const)
      await expect(as('authenticator', 'service_role', master, () => q(sql, [master]))).rejects.toThrow(message);
  });
  it('users edit their own name and stated organisation', async () => {
    for (const id of [reader, pending]) {
      await call(id, "update profiles set name='New name',organization='Stated bank' where user_id=$1", [id]);
      expect((await q('select name,organization from profiles where user_id=$1', [id]))[0]).toEqual({ name: 'New name', organization: 'Stated bank' });
    }
  });
  it('a login without a profile cannot insert an approved one', async () => {
    await db.exec('ALTER TABLE auth.users DISABLE TRIGGER USER'); await q('insert into auth.users(id,email) values($1,$2)', [uid(20), 'p20@example.test']); await db.exec('ALTER TABLE auth.users ENABLE TRIGGER USER');
    for (const s of ['approved', 'pending']) await expect(call(uid(20), 'insert into profiles(user_id,email,status) values($1,$2,$3)', [uid(20), 'p20@example.test', s])).rejects.toThrow('permission denied');
    await expect(service(() => q("insert into profiles(user_id,email,status) values($1,'p20@example.test','approved')", [uid(20)]))).rejects.toThrow('start pending');
  });
});

describe('the last usable master admin', () => {
  beforeEach(async () => { await call(master, "select admin_set_user_role($1,'syndicate_admin')", [second]); });
  const survives = async () => { expect(await roles(master)).toEqual(['master_admin']); expect(await status(master)).toBe('approved'); expect((await q('select is_usable_master($1) ok', [master]))[0].ok).toBe(true); };
  it('survives service credentials, the login service and the database owner', async () => {
    const owner = <T>(run: () => Promise<T>) => run();
    for (const via of [service, owner]) for (const sql of [
      'delete from user_roles where user_id=$1', "update user_roles set role='vendor_user' where user_id=$1", `update user_roles set user_id='${synA}' where user_id=$1`,
      "update profiles set status='rejected' where user_id=$1", "update profiles set status='disabled' where user_id=$1", "update profiles set status='pending' where user_id=$1", 'delete from profiles where user_id=$1',
    ]) { await expect(via(() => q(sql, [master]))).rejects.toThrow(/last master admin|signed-in master admin/); await survives(); }
    for (const via of [loginService, owner]) for (const sql of [
      'delete from auth.users where id=$1', "update auth.users set banned_until=now()+interval '1 day' where id=$1", 'update auth.users set deleted_at=now() where id=$1',
    ]) { await expect(via(() => q(sql, [master]))).rejects.toThrow(/last master admin|signed-in master admin/); await survives(); }
  });
  it('does not count a banned, deleted, rejected or disabled master as cover', async () => {
    for (const change of ["update auth.users set banned_until=now()+interval '1 day' where id=$1", 'update auth.users set deleted_at=now() where id=$1', "update profiles set status='rejected' where user_id=$1", "update profiles set status='disabled' where user_id=$1"]) {
      await db.exec('BEGIN');
      try {
        await q("insert into user_roles(user_id,role) values($1,'master_admin')", [second]);
        await q(change, [second]);
        await expect(q('delete from user_roles where user_id=$1', [master])).rejects.toThrow('last master admin');
      } finally { await db.exec('ROLLBACK'); }
    }
  });
  it('ordinary sign-in updates to that login still work', async () => {
    await loginService(() => q('update auth.users set last_sign_in_at=now() where id=$1', [master]));
    await survives();
  });
});

describe('two master admins', () => {
  it('a demoted master can no longer demote the other, and removing both at once fails', async () => {
    await expect(q("delete from user_roles where role='master_admin'")).rejects.toThrow('last master admin');
    expect(await roles(second)).toEqual(['master_admin']);
    await call(master, "select admin_set_user_role($1,'vendor_user')", [second]);
    await expect(call(second, "select admin_set_user_role($1,'vendor_user')", [master])).rejects.toThrow('Master admin required');
    expect(await roles(master)).toEqual(['master_admin']);
  });
  it('a master role cannot be removed or granted without a signed-in master', async () => {
    await expect(service(() => q('delete from user_roles where user_id=$1', [second]))).rejects.toThrow('signed-in master admin');
    await expect(service(() => q("insert into user_roles(user_id,role) values($1,'master_admin')", [reader]))).rejects.toThrow('signed-in master admin');
    await expect(loginService(() => q('delete from auth.users where id=$1', [second]))).rejects.toThrow('signed-in master admin');
    await expect(service(() => q('select appoint_master_admin($1)', [reader]))).rejects.toThrow('permission denied');
  });
});

describe('appointing a master admin', () => {
  it('approves and grants together, audited with the real actor', async () => {
    await call(master, 'select appoint_master_admin($1)', [pending]);
    expect([await status(pending), await roles(pending)]).toEqual(['approved', ['master_admin']]);
    expect(await audit(pending)).toMatchObject([{ action: 'MASTER_ADMIN_APPOINTED', user_id: master }]);
  });
  it('needs a verified, active login', async () => {
    for (const change of ['email_confirmed_at=null', "banned_until=now()+interval '1 day'", 'deleted_at=now()']) {
      await db.exec('BEGIN');
      try { await q(`update auth.users set ${change} where id=$1`, [pending]); await q("select set_config('request.jwt.claim.sub',$1,true)", [master]); await expect(q('select appoint_master_admin($1)', [pending])).rejects.toThrow('verified login'); }
      finally { await db.exec('ROLLBACK'); }
    }
    expect([await status(pending), await roles(pending)]).toEqual(['pending', []]);
  });
  it('is not reachable through ordinary approval or role change', async () => {
    await expect(call(master, "select admin_approve_user($1,'master_admin')", [pending])).rejects.toThrow('cannot be assigned');
    await expect(call(master, "select admin_set_user_role($1,'master_admin')", [reader])).rejects.toThrow('cannot be assigned');
  });
});

describe('rejected and disabled admins', () => {
  it.each(['rejected', 'disabled', 'pending'])('%s: a leftover admin role gives no power', async s => {
    await q('update profiles set status=$2 where user_id=$1', [second, s]);
    await q('update profiles set status=$2 where user_id=$1', [synB, s]);
    expect(await roles(second)).toEqual(['master_admin']);
    await expect(call(second, 'select admin_approve_user($1)', [pending])).rejects.toThrow('Master admin required');
    await expect(call(synB, "select assign_deal_actor('deal',$1,'dcm')", [dcm])).rejects.toThrow('Administrator required');
    for (const id of [second, synB]) {
      expect((await call(id, 'select is_admin($1) a', [id]))[0].a).toBe(false);
      expect(await call(id, 'select id from deals')).toEqual([]);
      expect(await call(id, 'select user_id from profiles')).toEqual([{ user_id: id }]);
      expect(await call(id, 'select id from audit_log')).toEqual([]);
    }
  });
});

describe('audit log', () => {
  const insert = 'insert into audit_log(id,action,entity_type,entity_id,user_id,details) values(gen_random_uuid()::text,$1,$2,$3,$4,$5)';
  it('records the signed-in user whatever the browser claims', async () => {
    for (const id of [synB, reader, master]) await call(id, insert, ['DEAL_UPDATED', 'deal', id, id === master ? synA : master, '']);
    for (const id of [synB, reader, master]) expect(await audit(id)).toMatchObject([{ user_id: id }]);
  });
  it('refuses browser-written role, approval and access entries', async () => {
    for (const id of [synB, master]) {
      for (const action of ['USER_APPROVED', 'user_role_changed', 'USER_REJECTED', 'USER_REVOKED', 'USER_DISABLED', 'USER_HARD_DELETED', 'MASTER_ADMIN_APPOINTED', 'DEAL_TEAM_ASSIGNED', 'signup_pending_review'])
        await expect(call(id, insert, [action, 'user', 'forged', id, ''])).rejects.toThrow('recorded by the server');
      await expect(call(id, insert, ['ANY', 'master_admin', 'forged', id, ''])).rejects.toThrow('recorded by the server');
    }
    expect(await audit('forged')).toEqual([]);
  });
  it('master admins can still edit and delete entries, others cannot', async () => {
    await call(synB, insert, ['DEAL_UPDATED', 'deal', 'entry', synB, 'before']);
    await call(synB, "update audit_log set details='x' where entity_id='entry'");
    expect((await audit('entry'))[0].details).toBe('before');
    await call(master, "update audit_log set details='after' where entity_id='entry'");
    expect((await audit('entry'))[0].details).toBe('after');
    await call(master, "delete from audit_log where entity_id='entry'");
    expect(await audit('entry')).toEqual([]);
  });
});

describe('normal flows', () => {
  it('password sign-up creates a pending profile with no role, then approval defaults to Read Only', async () => {
    await signUp(30, { name: 'Alex', organization: 'Any bank', status: 'approved', role: 'master_admin' });
    expect((await q('select name,organization,status::text from profiles where user_id=$1', [uid(30)]))[0]).toEqual({ name: 'Alex', organization: 'Any bank', status: 'pending' });
    expect(await roles(uid(30))).toEqual([]);
    await call(master, 'select admin_approve_user($1)', [uid(30)]);
    expect([await status(uid(30)), await roles(uid(30))]).toEqual(['approved', ['vendor_user']]);
    expect(await audit(uid(30))).toMatchObject([{ action: 'USER_APPROVED', user_id: master }]);
  });
  it('Microsoft completion and the sign-up alert work, and record the applicant', async () => {
    const id = uid(31), token = '11111111-1111-4111-8111-111111111111';
    await loginService(async () => { await q("insert into auth.users(id,email,email_confirmed_at) values($1,'p31@example.test',now())", [id]); });
    await loginService(() => q('insert into auth.identities(user_id,provider,identity_data) values($1,$2,$3)', [id, 'azure', JSON.stringify({ email_verified: true, iss: 'https://login.microsoftonline.com/11111111-2222-3333-4444-555555555555/v2.0' })]));
    await call(id, "select complete_own_microsoft_signup('Alex','Northwind')");
    expect((await q('select name,organization,status::text from profiles where user_id=$1', [id]))[0]).toEqual({ name: 'Alex', organization: 'Northwind', status: 'pending' });
    expect((await service(() => q('select claim_signup_alert($1,$2) a', [id, token])))[0].a.email).toBe('p31@example.test');
    for (const slot of ['author', 'fallback', 'ack']) await service(() => q('select record_signup_alert_delivery($1,$2,$3)', [id, token, slot]));
    await service(() => q('select finish_signup_alert($1,$2)', [id, token]));
    expect(await audit(id)).toMatchObject([{ action: 'signup_pending_review', user_id: id }]);
  });
  it('changes role, revokes, re-approves and rejects, each audited', async () => {
    await call(master, "select admin_set_user_role($1,'counsel')", [reader]);
    expect(await roles(reader)).toEqual(['counsel']);
    await call(master, "select admin_set_user_status($1,'rejected')", [reader]);
    expect([await status(reader), await roles(reader)]).toEqual(['rejected', []]);
    await call(master, "select admin_approve_user($1,'dcm')", [reader]);
    await call(master, "select admin_set_user_status($1,'rejected')", [pending]);
    expect((await audit(reader)).map(a => [a.action, a.user_id])).toEqual([['USER_ROLE_CHANGED', master], ['USER_REVOKED', master], ['USER_APPROVED', master]]);
    expect((await audit(pending)).map(a => a.action)).toEqual(['USER_REJECTED']);
    await expect(call(master, "select admin_set_user_status($1,'approved')", [pending])).rejects.toThrow('Use approval');
  });
  it('a role that cannot be saved leaves the user pending with nothing recorded', async () => {
    await db.exec("CREATE FUNCTION fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'storage failure'; END $$; CREATE TRIGGER zz_fail AFTER INSERT ON user_roles FOR EACH ROW EXECUTE FUNCTION fail();");
    await expect(call(master, 'select admin_approve_user($1)', [pending])).rejects.toThrow('storage failure');
    expect([await status(pending), await roles(pending), await audit(pending)]).toEqual(['pending', [], []]);
  });
  it('an audit entry that cannot be saved undoes the change', async () => {
    await db.exec("ALTER TABLE audit_log ADD CONSTRAINT refuse CHECK (action <> 'USER_ROLE_CHANGED')");
    await expect(call(master, "select admin_set_user_role($1,'counsel')", [reader])).rejects.toThrow('refuse');
    expect(await roles(reader)).toEqual(['vendor_user']);
  });
  it('permanent deletion removes access as the real admin, then the login', async () => {
    for (const id of [reader, second]) {
      expect((await call(master, 'select admin_prepare_user_deletion($1) e', [id]))[0].e).toMatch('@example.test');
      expect([await status(id), await roles(id)]).toEqual(['disabled', []]);
      await loginService(() => q('delete from auth.users where id=$1', [id]));
      expect(await status(id)).toBeUndefined();
      expect(await audit(id)).toMatchObject([{ action: 'USER_DELETION_STARTED', user_id: master }]);
    }
  });
  it('an ordinary login deleted by the login service still cascades', async () => {
    await loginService(() => q('delete from auth.users where id=$1', [reader]));
    expect(await status(reader)).toBeUndefined();
  });
  it('signed-out callers cannot query roles, approval or deal phase, or read roles and profiles', async () => {
    for (const sql of [`select has_role('${master}','master_admin')`, `select is_admin('${master}')`, `select is_approved('${master}')`, "select deal_phase('deal')", 'select * from user_roles', 'select * from profiles', `select admin_approve_user('${pending}')`])
      await expect(as('authenticator', 'anon', '', () => q(sql))).rejects.toThrow('permission denied');
  });
});

describe('rollback', () => {
  it('restores the previous screens for a master admin only and keeps the last master', async () => {
    const before = await snapshot();
    await db.exec(read('db/rollback/0033_lock_role_management.sql'));
    expect(await snapshot()).toEqual(before);
    // Exactly the direct writes the previous screens make.
    await call(master, "update profiles set status='approved' where user_id=$1", [pending]);
    await call(master, "insert into user_roles(user_id,role) values($1,'syndicate_readonly')", [pending]);
    await call(master, "insert into audit_log(id,action,entity_type,entity_id,user_id,details) values('old','USER_APPROVED','user','x','admin','')");
    expect([await status(pending), await roles(pending)]).toEqual(['approved', ['syndicate_readonly']]);
    await expect(call(synB, "insert into user_roles(user_id,role) values($1,'master_admin')", [synB])).rejects.toThrow('row-level security');
    await expect(call(synB, "update profiles set status='rejected' where user_id=$1", [synB])).rejects.toThrow('Only master admins');
    await expect(call(synB, 'select appoint_master_admin($1)', [synB])).rejects.toThrow('Master admin required');
    await call(master, "delete from user_roles where user_id=$1 and role='master_admin'", [second]);
    await expect(call(master, 'delete from user_roles where user_id=$1', [master])).rejects.toThrow('last master admin');
    await expect(loginService(() => q("update auth.users set banned_until=now()+interval '1 day' where id=$1", [master]))).rejects.toThrow('last master admin');
    await signUp(40);
    expect(await status(uid(40))).toBe('pending');
  });
});
