// @vitest-environment node
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { beforeAll, afterAll, it, expect } from 'vitest';
const db = new PGlite();
const sql = (file:string) => readFileSync(new URL(`../../../drizzle/migrations/${file}`,import.meta.url),'utf8');
const q = async (s:string,p:unknown[]=[]) => (await db.query<Record<string,any>>(s,p)).rows;
const issuer='https://login.microsoftonline.com/11111111-2222-3333-4444-555555555555/v2.0';
const identity=async(id:string,provider='azure',verified=true,iss=issuer) => q('insert into auth.identities(user_id,provider,identity_data) values($1,$2,$3)',[id,provider,JSON.stringify({email_verified:verified,iss})]);
const user=async(n:number,password='') => {const id=`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;await q('insert into auth.users(id,email,encrypted_password) values($1,$2,$3)',[id,`person${n}@example.test`,password]);await q("insert into profiles(user_id,email,status,name,organization) values($1,$2,'pending','Known name','')",[id,`person${n}@example.test`]);return id;};
const who=async(id:string)=>q("select set_config('request.jwt.claim.sub',$1,false)",[id]);
beforeAll(async()=>{
 await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;CREATE SCHEMA auth;
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 CREATE TABLE auth.users(id uuid primary key,email text,encrypted_password text);
 CREATE TABLE auth.identities(id uuid default gen_random_uuid(),user_id uuid,provider text,identity_data jsonb);
 CREATE TABLE profiles(user_id uuid primary key,email text,status text,name text,organization text,created_at timestamptz default now());
 CREATE TABLE user_roles(user_id uuid,role text);
 CREATE TABLE audit_log(id uuid,action text,entity_type text,entity_id text,user_id text,details text);
 CREATE FUNCTION bootstrap_master_admin() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NEW; END $$;
 CREATE TRIGGER bootstrap_master_admin_trigger BEFORE INSERT ON profiles FOR EACH ROW EXECUTE FUNCTION bootstrap_master_admin();`);
 await db.exec(sql('0030_microsoft_identity_safeguard.sql'));
 const admin=await user(1);await q("update profiles set status='approved',organization='Admin desk' where user_id=$1",[admin]);await q("insert into user_roles values($1,'master_admin')",[admin]);
 await db.exec(sql('0031_microsoft_signup_completion_and_alerts.sql'));
},60000);
afterAll(()=>db.close());
it('keeps a new Microsoft user pending, completes only once and creates no role',async()=>{
 const id=await user(2);await identity(id);await who(id);
 expect((await q('select own_microsoft_signup_required() required'))[0].required).toBe(true);
 await expect(q("select complete_own_microsoft_signup('','Bank')")).rejects.toThrow('required');
 await q("select complete_own_microsoft_signup(' Alex ', ' Bank ')");
 await q("select complete_own_microsoft_signup('Replacement','Other')");
 expect((await q('select name,organization,status from profiles where user_id=$1',[id]))[0]).toEqual({name:'Alex',organization:'Bank',status:'pending'});
 expect((await q('select own_microsoft_signup_required() required'))[0].required).toBe(false);
 expect(await q('select * from user_roles where user_id=$1',[id])).toEqual([]);
});
it('refuses linking to a password or another identity and unverified or personal accounts',async()=>{
 const password=await user(3,'hash');await expect(identity(password)).rejects.toThrow('existing IssuePort account');
 const email=await user(4);await identity(email,'email');await expect(identity(email)).rejects.toThrow('existing IssuePort account');
 const unverified=await user(5);await expect(identity(unverified,'azure',false)).rejects.toThrow('not verified');
 const personal=await user(6);await expect(identity(personal,'azure',true,'https://login.microsoftonline.com/9188040d-6c67-4c5b-b112-36a304b66dad/v2.0')).rejects.toThrow('work or school');
 const returning=await user(7);await identity(returning);await q('update auth.identities set identity_data=identity_data where user_id=$1',[returning]);
});
it('cannot notify before Microsoft details and serializes claims, audit and completed retries',async()=>{
 const id=await user(8);await identity(id);const t='11111111-1111-4111-8111-111111111111';
 expect((await q('select claim_signup_alert($1,$2) alert',[id,t]))[0].alert).toBeNull();
 await who(id);await q("select complete_own_microsoft_signup('Alex','Northwind')");
 expect((await q('select claim_signup_alert($1,$2) alert',[id,t]))[0].alert.email).toBe('person8@example.test');
 expect((await q('select claim_signup_alert($1,gen_random_uuid()) alert',[id]))[0].alert).toBeNull();
 for(const slot of ['author','fallback','ack'])await q('select record_signup_alert_delivery($1,$2,$3)',[id,t,slot]);
 await q('select finish_signup_alert($1,$2)',[id,t]);
 expect((await q('select claim_signup_alert($1,gen_random_uuid()) alert',[id]))[0].alert).toBeNull();
 expect((await q('select count(*)::int n from audit_log where entity_id=$1',[id]))[0].n).toBe(1);
});
it('blocks access to private alert RPCs and another user cannot complete someone else',async()=>{
 const id=await user(9);await who(id);await expect(q("select complete_own_microsoft_signup('Bad','Bank')")).rejects.toThrow('Microsoft');
 await db.exec('SET ROLE authenticated');try { await expect(q('select claim_signup_alert($1,gen_random_uuid())',[id])).rejects.toThrow('permission denied'); await expect(q('select * from signup_alerts')).rejects.toThrow('permission denied'); }finally{await db.exec('RESET ROLE');}
});
it('requires a usable admin and preserves all roles when dropping bootstrap',async()=>{
 const before=await q('select * from user_roles');
 await q("update profiles set status='pending' where status='approved'");
 await expect(db.exec(sql('0032_remove_bootstrap_master_admin.sql'))).rejects.toThrow('approved master admin');
 await q("update profiles set status='approved' where user_id='00000000-0000-4000-8000-000000000001'");
 await db.exec(sql('0032_remove_bootstrap_master_admin.sql'));
 expect(await q('select * from user_roles')).toEqual(before);
 expect((await q("select to_regprocedure('bootstrap_master_admin()') f"))[0].f).toBeNull();
 const id=await user(10);await q("update profiles set email='karl.mallalieu@gmail.com' where user_id=$1",[id]);
 expect((await q('select status from profiles where user_id=$1',[id]))[0].status).toBe('pending');
 expect(await q('select * from user_roles where user_id=$1',[id])).toEqual([]);
});
