// @vitest-environment node
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { beforeAll, afterAll, expect, it } from 'vitest';

const db = new PGlite();
beforeAll(async () => {
  await db.exec(`CREATE ROLE authenticated; CREATE ROLE anon; CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth; GRANT USAGE ON SCHEMA auth TO authenticated;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    CREATE TYPE app_role AS ENUM ('master_admin','syndicate_admin');
    CREATE FUNCTION public.has_role(uid uuid, role app_role) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT uid='11111111-1111-4111-8111-111111111111'::uuid AND role='master_admin' $$;`);
  await db.exec(readFileSync(new URL('../../drizzle/migrations/0022_edgar_pipeline_runs.sql', import.meta.url), 'utf8'));
}, 60_000);
afterAll(() => db.close());

it('keeps only the latest 500 received runs', async () => {
  await db.exec(`SET ROLE service_role;
    INSERT INTO public.edgar_pipeline_runs (source,type,finished_at,window_from,window_to,received_at,raw)
    SELECT 'edgar','heartbeat',now(),now(),now(),'2026-12-01'::timestamptz+n*interval '1 minute','{}'::jsonb FROM generate_series(1,505) n;
    RESET ROLE;`);
  const result = await db.query<{ count: number; oldest: string }>("SELECT count(*)::int count, min(received_at)::text oldest FROM public.edgar_pipeline_runs");
  expect(result.rows[0].count).toBe(500);
  expect(result.rows[0].oldest).toContain('2026-12-01 00:06:00');
});
it('only master admins can read and authenticated users cannot write', async () => {
  await db.exec("SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',false)");
  try {
    expect((await db.query('SELECT id FROM public.edgar_pipeline_runs')).rows).toHaveLength(0);
    await db.exec("SELECT set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false)");
    expect((await db.query('SELECT id FROM public.edgar_pipeline_runs')).rows).toHaveLength(500);
    await expect(db.exec("INSERT INTO public.edgar_pipeline_runs(source,type,finished_at,window_from,window_to,raw) VALUES('edgar','heartbeat',now(),now(),now(),'{}')")).rejects.toThrow('permission denied');
    await expect(db.exec('UPDATE public.edgar_pipeline_runs SET stored=1')).rejects.toThrow('permission denied');
    await expect(db.exec('DELETE FROM public.edgar_pipeline_runs')).rejects.toThrow('permission denied');
  } finally { await db.exec('RESET ROLE'); }
  await db.exec('SET ROLE anon');
  try { await expect(db.query('SELECT id FROM public.edgar_pipeline_runs')).rejects.toThrow('permission denied'); }
  finally { await db.exec('RESET ROLE'); }
});