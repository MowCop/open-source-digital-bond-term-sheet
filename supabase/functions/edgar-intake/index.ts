import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { handle, type Store } from './handler.ts';

const url = Deno.env.get('SUPABASE_URL');
const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
if (!url || !key) throw new Error('Intake storage is not configured');
const db = createClient(url, key, { auth: { persistSession: false } });
const T = 'edgar_intake_records';

const store: Store = {
  async isTombstoned(accession) {
    const { data, error } = await db.from('edgar_intake_tombstones').select('accession').eq('accession', accession).maybeSingle();
    if (error) throw error;
    return !!data;
  },
  async pruneIgnored(cutoff) {
    const { data, error } = await db.rpc('prune_ignored_edgar_records', { _cutoff: cutoff.toISOString() });
    if (error) throw error;
    return Number(data ?? 0);
  },
  async insertHeartbeat(row) {
    const { error } = await db.from('edgar_pipeline_runs').insert(row);
    if (error) throw error;
  },
  async findByAccession(accession) {
    const { data, error } = await db.from(T).select('id,status').eq('accession', accession).maybeSingle();
    if (error) throw error;
    return data;
  },
  async replaceNew(id, row) {
    const { data, error } = await db.from(T).update(row).eq('id', id).eq('status', 'new').select('id,status').maybeSingle();
    if (error) throw error;
    return data;
  },
  async findDuplicate(cusips, hash, stage, form) {
    if (cusips.length) {
      const { data, error } = await db.from(T).select('id').overlaps('cusips', cusips).eq('stage', stage).eq('form', form).neq('status', 'ignored').order('received_at').limit(1);
      if (error) throw error;
      if (data?.length) return data[0];
    }
    const { data, error } = await db.from(T).select('id').eq('payload_hash', hash).neq('status', 'ignored').order('received_at').limit(1);
    if (error) throw error;
    return data?.[0] ?? null;
  },
  async findDealGroup(candidate) {
    const { data, error } = await db.rpc('find_edgar_deal_group', {
      _cusips: candidate.cusips, _ciks: candidate.ciks, _registration_no: candidate.registration_no,
      _filing_date: candidate.filing_date, _stage: candidate.stage, _tranches: candidate.tranches,
    });
    if (error) throw error;
    return data?.[0] ?? null;
  },
  async insert(row) {
    const { data, error } = await db.from(T).insert(row).select('id,status').single();
    if (error) throw error;
    return data;
  },
};

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  try {
    const r = await handle(req, Deno.env.get('EDGAR_INTAKE_KEY'), store);
    return new Response(JSON.stringify(r.body), { status: r.status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  } catch (e) {
    console.error('[edgar-intake]', e);
    return new Response(JSON.stringify({ error: 'Could not store the record' }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }
});
