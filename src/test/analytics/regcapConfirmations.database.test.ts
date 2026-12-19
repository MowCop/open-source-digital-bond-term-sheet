// @vitest-environment node
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const db = new PGlite();
const editor = '11111111-1111-4111-8111-111111111111', reader = '22222222-2222-4222-8222-222222222222';
const q = async (sql: string, args: unknown[] = []) => (await db.query<Record<string, unknown>>(sql, args)).rows;
const who = async (id: string) => { await q("select set_config('request.jwt.claim.sub',$1,false)", [id]); };
const ITEM = 'Subordination to policyholders and non-subordinated creditors';
const tick = (tranche: string, on: boolean, item = ITEM) => q('select set_regcap_confirmation($1,$2,$3,$4)', ['d1', tranche, item, on]);

beforeAll(async () => {
  await db.exec(`CREATE ROLE authenticated; CREATE ROLE service_role; CREATE ROLE anon; CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    CREATE TABLE deals(id text PRIMARY KEY, deal_workspace jsonb);
    CREATE TABLE profiles(user_id uuid, name text, email text);
    CREATE TABLE audit_log(id text, action text, entity_type text, entity_id text, user_id text, timestamp timestamptz DEFAULT now(), details text);
    CREATE FUNCTION can_access_deal(_deal_id text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT auth.uid() IS NOT NULL $$;
    CREATE FUNCTION copilot_editor(_deal text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT auth.uid()='${editor}'::uuid $$;`);
  await db.exec(readFileSync(new URL('./fixtures/regcap_confirmations.sql', import.meta.url), 'utf8'));
  await q("insert into deals values('d1',$1)", [JSON.stringify({ tranches: [{ id: 'tr_a', label: 'A' }, { id: 'tr_b', label: 'B' }] })]);
  await q("insert into profiles values($1,'Karl M','k@example.com')", [editor]);
}, 60000);
afterAll(() => db.close());

describe('Regulatory capital confirmations', () => {
  it('saves a tick at once with who and when, and audits it', async () => {
    await who(editor);
    await tick('tr_b', true);
    const rows = await q('select tranche_id,item,confirmed_by,confirmed_by_name,confirmed_at from deal_regcap_confirmations');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ tranche_id: 'tr_b', item: ITEM, confirmed_by: editor, confirmed_by_name: 'Karl M' });
    expect(rows[0].confirmed_at).toBeInstanceOf(Date);
    const audit = await q('select action,entity_id,user_id,details from audit_log');
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ action: 'REGCAP_CONFIRMED', entity_id: 'd1', user_id: editor });
    expect(JSON.parse(String(audit[0].details))).toEqual({ tranche: 'B', item: ITEM, by: 'Karl M' });
  });
  it('keeps each tranche separate and does not record a repeat tick twice', async () => {
    await tick('tr_b', true);
    await tick('A', true);
    expect((await q('select tranche_id from deal_regcap_confirmations order by tranche_id')).map(r => r.tranche_id)).toEqual(['A', 'tr_b']);
    expect((await q("select count(*)::int n from audit_log where action='REGCAP_CONFIRMED'"))[0].n).toBe(2);
  });
  it('records an untick in the audit record and removes the tick', async () => {
    await tick('tr_b', false);
    expect((await q("select count(*)::int n from deal_regcap_confirmations where tranche_id='tr_b'"))[0].n).toBe(0);
    const last = (await q("select details from audit_log where action='REGCAP_UNCONFIRMED'"));
    expect(last).toHaveLength(1);
    expect(JSON.parse(String(last[0].details))).toEqual({ tranche: 'B', item: ITEM, by: 'Karl M' });
  });
  it('refuses anyone without term-editor rights', async () => {
    await who(reader);
    await expect(tick('A', false)).rejects.toThrow('Term editor required');
    await who('');
    await expect(tick('A', true)).rejects.toThrow('Term editor required');
    expect((await q("select count(*)::int n from deal_regcap_confirmations where tranche_id='A'"))[0].n).toBe(1);
  });
});
