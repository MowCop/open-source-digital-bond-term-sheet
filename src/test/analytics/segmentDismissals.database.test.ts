// @vitest-environment node
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const db = new PGlite();
const editor = '11111111-1111-4111-8111-111111111111', reader = '22222222-2222-4222-8222-222222222222';
const q = async (sql: string, args: unknown[] = []) => (await db.query<Record<string, unknown>>(sql, args)).rows;
const who = async (id: string) => { await q("select set_config('request.jwt.claim.sub',$1,false)", [id]); };
const KEY = 'issuer-segment|AGENCIES|PROVINCE';
const bdt = (segment: string, type: string, coupon = '5') => JSON.stringify({ f: { 'x:issuerSegment': segment, coupon }, parties: [{ PartyName: 'Lead', Roles: ['BOOKRUNNER'], PartyType: 'FINANCIALINSTITUTION' }, { PartyName: 'Province of X', Roles: ['ISSUER'], PartyType: type }] });
const save = (segment: string, type: string, coupon?: string) => q("update deals set bdt_state=$1 where id='d1'", [bdt(segment, type, coupon)]);
const dismissed = async () => (await q('select check_key from deal_check_dismissals')).map(r => r.check_key);

beforeAll(async () => {
  await db.exec(`CREATE ROLE authenticated; CREATE ROLE service_role; CREATE ROLE anon; CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    CREATE TABLE deals(id text PRIMARY KEY, bdt_state jsonb);
    CREATE TABLE profiles(user_id uuid, name text, email text);
    CREATE TABLE audit_log(id text, action text, entity_type text, entity_id text, user_id text, timestamp timestamptz DEFAULT now(), details text);
    CREATE FUNCTION can_access_deal(_deal_id text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT auth.uid() IS NOT NULL $$;
    CREATE FUNCTION copilot_editor(_deal text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT auth.uid()='${editor}'::uuid $$;`);
  await db.exec(readFileSync(new URL('./fixtures/segment_dismissals.sql', import.meta.url), 'utf8'));
  await q("insert into deals values('d1',$1)", [bdt('AGENCIES', 'PROVINCE')]);
  await q("insert into profiles values($1,'Karl M','k@example.com')", [editor]);
}, 60000);
afterAll(() => db.close());

describe('Dismissing the issuer-segment override item', () => {
  it('records who dismissed it and when, and audits it once', async () => {
    await who(editor);
    await q('select dismiss_deal_check($1,$2)', ['d1', KEY]);
    await q('select dismiss_deal_check($1,$2)', ['d1', KEY]);
    const rows = await q('select check_key,dismissed_by,dismissed_by_name,dismissed_at from deal_check_dismissals');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ check_key: KEY, dismissed_by: editor, dismissed_by_name: 'Karl M' });
    expect(rows[0].dismissed_at).toBeInstanceOf(Date);
    const audit = await q('select action,entity_id,user_id,details from audit_log');
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ action: 'DEAL_CHECK_DISMISSED', entity_id: 'd1', user_id: editor });
    expect(JSON.parse(String(audit[0].details))).toMatchObject({ segment: 'AGENCIES', partyType: 'PROVINCE', by: 'Karl M' });
  });
  it('stays dismissed when other terms are saved', async () => {
    await save('AGENCIES', 'PROVINCE', '5.25');
    expect(await dismissed()).toEqual([KEY]);
  });
  it('is cleared when the segment changes, even if it is later changed back', async () => {
    await save('SOVEREIGNS', 'PROVINCE');
    expect(await dismissed()).toEqual([]);
    await save('AGENCIES', 'PROVINCE');
    expect(await dismissed()).toEqual([]);
  });
  it('is cleared when the issuer party type changes', async () => {
    await q('select dismiss_deal_check($1,$2)', ['d1', KEY]);
    await save('AGENCIES', 'STATE');
    expect(await dismissed()).toEqual([]);
  });
  it('refuses unknown checks and anyone without term-editor rights', async () => {
    await expect(q('select dismiss_deal_check($1,$2)', ['d1', 'vdr|Something else'])).rejects.toThrow('Unknown check');
    await who(reader);
    await expect(q('select dismiss_deal_check($1,$2)', ['d1', KEY])).rejects.toThrow('Term editor required');
    expect(await dismissed()).toEqual([]);
  });
});
