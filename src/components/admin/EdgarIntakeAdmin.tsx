import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import type { Tables } from '@/integrations/supabase/types';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { mapEdgarRecord, fillProposals, EDGAR_CROSSWALK_VERSION, type EdgarPayload, type EdgarMapping } from '@/lib/taxonomy/edgarCrosswalk';
import { matchPreliminaries, type MatchRecord } from '@/lib/taxonomy/edgarMatch';
import { STAGES } from '@/lib/termsheet/fields.js';
import { stageLabel, dealToBdtState, bdtStageForDeal } from '@/lib/bdt-bridge';
import { edgarDealStage } from '@/lib/taxonomy/edgarCrosswalk';
import { refreshAuto } from '@/lib/termsheet/index.js';
import { canCreateNewDeal } from '@/lib/newDeal';
import { queueEdgarProposals, queueEdgarTrancheProposals } from '@/lib/edgarHandoff';
import { laterTrancheGroups } from '@/lib/edgarTrancheReview';
import { useApp } from '@/context/AppContext';
import type { DealWorkspace } from '@/lib/dealWorkspace';
import PartyProposalReview from '@/components/edgar/PartyProposalReview';
import { ratingsLabel } from '@/lib/taxonomy/labels';
import type { PartyRow } from '@/lib/taxonomy/partyReview';
import EdgarPipelineMonitor from '@/components/edgar/EdgarPipelineMonitor';

type Row = Tables<'edgar_intake_records'>;
const db = supabase as any;
const letter = (i: number) => String.fromCharCode(65 + i);
const payloadOf = (r: Row) => r.payload as unknown as EdgarPayload;
const asMatch = (r: Row): MatchRecord => ({ id: r.id, stage: r.stage as MatchRecord['stage'], status: r.status, filing_date: r.filing_date, ciks: r.ciks ?? [], registration_no: r.registration_no, accession: r.accession, tranches: payloadOf(r).tranches ?? [] });
const sizeOf = (r: Row) => {
  const t = payloadOf(r).tranches ?? [];
  const by: Record<string, number> = {};
  for (const x of t) if (typeof x.principal_amount === 'number') by[x.currency || '?'] = (by[x.currency || '?'] ?? 0) + x.principal_amount;
  const parts = Object.entries(by).map(([c, v]) => `${c} ${v >= 1e9 ? `${+(v / 1e9).toFixed(3)}bn` : `${+(v / 1e6).toFixed(1)}m`}`);
  return parts.join(' + ') || (t[0]?.currency ?? '—');
};

export default function EdgarIntakeAdmin() {
  const qc = useQueryClient();
  const { data: rows = [], error } = useQuery({
    queryKey: ['edgar-intake'],
    queryFn: async () => {
      const { data, error } = await db.from('edgar_intake_records').select('*').order('received_at', { ascending: false }).limit(500);
      if (error) throw error;
      return data as Row[];
    },
  });
  const [openId, setOpenId] = useState<string | null>(null);
  const matches = useMemo(() => {
    const all = rows.map(asMatch);
    return Object.fromEntries(rows.map(r => [r.id, matchPreliminaries(asMatch(r), all)]));
  }, [rows]);
  const open = rows.find(r => r.id === openId) ?? null;

  return (
    <Card>
      <CardContent className="pt-6 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">EDGAR intake</h2>
            <p className="text-xs text-muted-foreground">SEC filings received from the extraction pipeline. Values arrive as proposals; nothing is applied until a person accepts and saves.</p>
          </div>
          <div className="flex w-full items-start gap-3">
            <EdgarPipelineMonitor />
            <Button size="sm" variant="outline" onClick={() => { qc.invalidateQueries({ queryKey: ['edgar-intake'] }); qc.invalidateQueries({ queryKey: ['edgar-pipeline-runs'] }); }}>Refresh</Button>
          </div>
        </div>
        {error && <p className="text-sm text-destructive">{(error as Error).message}</p>}
        {!rows.length ? <p className="text-sm text-muted-foreground">No filings received yet.</p> : (
          <Table>
            <TableHeader><TableRow>
              <TableHead>Issuer</TableHead><TableHead>Form</TableHead><TableHead>Stage</TableHead><TableHead>Tranches</TableHead>
              <TableHead>Currency / size</TableHead><TableHead>Filed</TableHead><TableHead>Status</TableHead><TableHead />
            </TableRow></TableHeader>
            <TableBody>
              {rows.map(r => (
                <TableRow key={r.id} className="cursor-pointer" onClick={() => setOpenId(r.id)}>
                  <TableCell className="font-medium">{r.company ?? '—'}</TableCell>
                  <TableCell>{r.form}</TableCell>
                  <TableCell>{r.stage}</TableCell>
                  <TableCell>{payloadOf(r).tranches?.length ?? 0}</TableCell>
                  <TableCell>{sizeOf(r)}</TableCell>
                  <TableCell>{r.filing_date}</TableCell>
                  <TableCell><Badge variant={r.status === 'new' ? 'default' : 'secondary'}>{r.status}</Badge></TableCell>
                  <TableCell>{matches[r.id]?.length > 0 && r.status !== 'linked' && <Badge variant="outline">Possible match</Badge>}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
      {open && <RecordDialog row={open} rows={rows} candidates={matches[open.id] ?? []} onClose={() => setOpenId(null)} />}
    </Card>
  );
}

function RecordDialog({ row, rows, candidates, onClose }: { row: Row; rows: Row[]; candidates: { id: string; flags: string[]; strong?: true }[]; onClose: () => void }) {
  const qc = useQueryClient();
  const nav = useNavigate();
  const { deals, createDeal, updateDealStage } = useApp();
  const p = payloadOf(row);
  const m: EdgarMapping = useMemo(() => mapEdgarRecord(p), [row.id]);
  const [dealPick, setDealPick] = useState<string>(() => {
    const pre = rows.find(r => r.id === candidates[0]?.id);
    return candidates.length === 1 && pre?.deal_id ? pre.deal_id : '';
  });
  const [reason, setReason] = useState('');
  const source = `EDGAR ${row.form} ${row.accession}`;
  const tranches = p.tranches ?? [];
  const groups: { title: string; tranche: number | null }[] = [{ title: 'Deal-wide', tranche: null }, ...tranches.map((t, i) => ({ title: `Tranche ${letter(i)}${t.tranche_label ? ` — ${t.tranche_label}` : ''}`, tranche: i }))];

  const update = async (patch: Partial<Row>) => {
    const { data: u } = await supabase.auth.getUser();
    const { error } = await db.from('edgar_intake_records').update({ ...patch, reviewed_by: u.user?.id ?? null, reviewed_at: new Date().toISOString(), crosswalk_version: EDGAR_CROSSWALK_VERSION }).eq('id', row.id);
    if (error) { toast.error(error.message); return false; }
    qc.invalidateQueries({ queryKey: ['edgar-intake'] });
    return true;
  };

  /** Hands Tranche A / deal-wide proposals to All fields and later tranches to the Deal term sheets review; nothing is written until the user saves. */
  const openInDeal = async (dealId: string, matched?: string) => {
    const { data, error } = await db.from('deals').select('bdt_state').eq('id', dealId).single();
    if (error) { toast.error(error.message); return; }
    const deal = deals.find(d => d.id === dealId);
    const state = (data?.bdt_state as any) ?? (deal ? dealToBdtState(deal) : { f: {} });
    // The filing's stage (LAUNCH / PRICED) moves the deal forward, never backwards and never to Settled.
    const target = edgarDealStage(m.stage);
    if (deal && bdtStageForDeal(deal.stage) < m.stage) updateDealStage(dealId, target, `From EDGAR ${row.form} ${row.accession}`);
    if (Number((state as any).stage ?? 0) < m.stage) {
      (state as any).stage = m.stage;
      await db.from('deals').update({ bdt_state: state }).eq('id', dealId);
    }
    queueEdgarProposals(dealId, fillProposals(m, source, { f: {}, ...state }));
    queueEdgarTrancheProposals(dealId, laterTrancheGroups(m, p, source));
    if (!(await update({ status: 'linked', deal_id: dealId, matched_record_id: matched ?? row.matched_record_id }))) return;
    onClose();
    nav(`/deals?dealId=${encodeURIComponent(dealId)}&review=edgar`);
  };

  const createFromRecord = async () => {
    const parties = (m.proposals.find(x => x.group === 'parties')?.payload ?? []) as any[];
    const issuer = parties.find(x => x.Roles.includes('ISSUER'))?.PartyName ?? row.company ?? '';
    const bookrunners = parties.filter(x => x.Roles.some((r: string) => ['JOINT_BOOKRUNNER', 'LEAD_MANAGER', 'JOINT_LEAD_MANAGER', 'PLACEMENT_AGENT', 'UNDERWRITER'].includes(r)))
      .map(x => ({ name: x.PartyName as string, role: 'active' as const, isGlobalCoordinator: false }));
    if (!canCreateNewDeal(issuer, bookrunners)) { toast.error('A deal needs an issuer and at least one bookrunner; this filing names none. Create it by hand in New Deal.'); return; }
    const draft = { issuerName: issuer, currency: '', size: '', tenor: '', coupon: '', stage: edgarDealStage(m.stage), bookrunners };
    const bdtState = dealToBdtState({ ...draft, id: '', createdAt: new Date(), updatedAt: new Date(), stageHistory: [] } as any);
    bdtState.stage = m.stage;
    bdtState.fieldMeta = {};
    refreshAuto(bdtState);
    // Structure only (labels and rate type); amounts, currencies and terms stay proposals.
    const ws: DealWorkspace = { version: 1, shared: {}, plannedTotals: {}, fx: {}, tranches: (tranches.length ? tranches : [{}]).map((t: any, i: number) => ({
      id: `tr_edgar_${i}`, label: letter(i), rateType: t.coupon_type === 'floating' ? 'floating' : t.coupon_type === 'zero_coupon' ? 'zero' : 'fixed', currency: '', amount: null, values: {},
      ...(typeof t.cusip === 'string' && t.cusip.trim() ? { cusip: t.cusip.replace(/\s+/g, '').toUpperCase() } : {}),
    })) };
    const created = createDeal({ ...draft, bdtState } as any, undefined, { workspace: ws });
    // createDeal persists asynchronously; queue now so the Fill panel picks the proposals up when it mounts.
    queueEdgarProposals(created.id, fillProposals(m, source, bdtState as any));
    queueEdgarTrancheProposals(created.id, laterTrancheGroups(m, p, source));
    if (await update({ status: 'linked', deal_id: created.id })) { onClose(); nav(`/deals?dealId=${encodeURIComponent(created.id)}&review=edgar`); }
  };

  const hasLater = m.proposals.some(x => x.tranche != null && x.tranche > 0 && x.path);

  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{row.company ?? 'EDGAR filing'} — {row.form}</DialogTitle></DialogHeader>
        <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm">
          <div>Accession: <span className="font-mono">{row.accession}</span></div>
          <div>Filed: {row.filing_date}</div>
          <div>Shelf: {row.registration_no ?? '—'}</div>
          <div>CIKs: {(row.ciks ?? []).join(', ') || '—'}</div>
          <div>EDGAR stage: {row.stage} → DTS stage <b>{stageLabel(m.stage)}</b> ({STAGES[m.stage - 1].t})</div>
          <div>Status: <Badge variant="secondary">{row.status}</Badge>{row.deal_id && <> · deal {row.deal_id}</>}</div>
          {row.document_url && <a className="inline-flex items-center gap-1 text-primary underline col-span-2" href={row.document_url} target="_blank" rel="noreferrer">Open the EDGAR document <ExternalLink className="h-3 w-3" /></a>}
        </div>

        {(m.warnings.length > 0 || m.gaps.length > 0) && (
          <div className="rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-sm space-y-1">
            <div className="font-medium">Needs a person</div>
            {m.warnings.map((w, i) => <div key={`w${i}`}>• {w}</div>)}
            {m.gaps.map((g, i) => <div key={`g${i}`}>• {g.tranche != null ? `Tranche ${letter(g.tranche)}: ` : ''}{g.message}</div>)}
          </div>
        )}

        <div className="rounded-md border p-3 text-sm space-y-2">
          <div className="font-medium">Matching</div>
          {row.stage === 'preliminary' ? <p className="text-muted-foreground">Preliminary filing: create a deal from it, or link it to an existing deal.</p>
            : candidates.length === 0 ? <p className="text-muted-foreground">No preliminary on file matches this final filing. Create a deal, or link it to an existing one.</p>
            : <div className="space-y-1">{candidates.map(c => { const pre = rows.find(r => r.id === c.id); return (
              <div key={c.id} className="flex items-center justify-between gap-2">
                <span>{pre?.form} {pre?.accession} · filed {pre?.filing_date}{pre?.deal_id ? ` · deal ${pre.deal_id}` : ' · not linked to a deal'}{c.flags.map(f => <Badge key={f} variant={c.strong ? 'default' : 'outline'} className="ml-2">{f}</Badge>)}</span>
                {pre?.deal_id && <Button size="sm" onClick={() => openInDeal(pre.deal_id!, c.id)}>Update that deal</Button>}
              </div>); })}
              {candidates.length > 1 && <p className="text-amber-600">More than one preliminary matches: choose one. Nothing is applied until you do.</p>}
            </div>}
        </div>

        <div className="flex flex-wrap items-end gap-2">
          <Button onClick={createFromRecord} disabled={row.status === 'linked'}>Create deal from this record</Button>
          <div className="flex items-end gap-2">
            <Select value={dealPick} onValueChange={setDealPick}>
              <SelectTrigger className="w-64" aria-label="Deal to link"><SelectValue placeholder="Pick a deal" /></SelectTrigger>
              <SelectContent>{deals.map(d => <SelectItem key={d.id} value={d.id}>{d.issuerName} · {d.id}</SelectItem>)}</SelectContent>
            </Select>
            <Button variant="outline" disabled={!dealPick} onClick={() => openInDeal(dealPick)}>Link to existing deal</Button>
          </div>
          <Input className="w-48" placeholder="Reason for ignoring" value={reason} onChange={e => setReason(e.target.value)} />
          <Button variant="ghost" disabled={!reason.trim()} onClick={async () => { if (await update({ status: 'ignored', ignore_reason: reason.trim() })) onClose(); }}>Ignore</Button>
          <Button variant="ghost" onClick={async () => { if (await update({ status: 'duplicate' })) onClose(); }}>Mark duplicate</Button>
        </div>
        {hasLater && <p className="text-xs text-muted-foreground">Tranche B+ values open in the deal's Deal term sheets review for Accept / Ignore, matched to the deal's tranches by CUSIP, then maturity year + coupon type; anything unmatched asks you to pick the tranche.</p>}

        {groups.map(g => {
          const list = m.proposals.filter(x => x.tranche === g.tranche);
          const qs = m.openQuestions.filter(x => x.tranche === g.tranche);
          const nh = m.noHome.filter(x => x.tranche === g.tranche);
          if (!list.length && !qs.length && !nh.length) return null;
          return (
            <section key={g.title} className="space-y-1">
              <h3 className="text-sm font-semibold mt-2">{g.title}</h3>
              <Table>
                <TableHeader><TableRow><TableHead>BDT field</TableHead><TableHead>Value</TableHead><TableHead>EDGAR quote / basis</TableHead></TableRow></TableHeader>
                <TableBody>
                  {list.map((x, i) => x.group === 'parties' ? (
                    <TableRow key={i}><TableCell colSpan={3}>
                      {x.flag && <Badge variant="outline" className="mb-2">{x.flag}</Badge>}
                      <PartyProposalReview rows={x.payload as PartyRow[]} quotes={x.quotes ?? (x.quote ? { 'deal.managers': x.quote } : {})} />
                    </TableCell></TableRow>
                  ) : (
                    <TableRow key={i}>
                      <TableCell className="text-xs">{x.label}</TableCell>
                      <TableCell className="text-xs font-medium">{x.group === 'ratings' ? ratingsLabel(x.payload as any[]) : x.value}{x.flag && <Badge variant="outline" className="ml-2">{x.flag}</Badge>}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">{x.quote ? `“${x.quote}”` : <Badge variant="secondary">{x.kind}</Badge>}</TableCell>
                    </TableRow>
                  ))}
                  {qs.map((x, i) => (
                    <TableRow key={`q${i}`}><TableCell className="text-xs">{x.label}</TableCell><TableCell className="text-xs">{x.value || '—'}</TableCell><TableCell className="text-xs text-amber-600">Open question: {x.destination}</TableCell></TableRow>
                  ))}
                  {nh.map((x, i) => (
                    <TableRow key={`n${i}`}><TableCell className="text-xs">{x.label}</TableCell><TableCell className="text-xs">{x.value}</TableCell><TableCell className="text-xs text-muted-foreground">Not in BDT → {x.destination}</TableCell></TableRow>
                  ))}
                </TableBody>
              </Table>
            </section>
          );
        })}
        <p className="text-xs text-muted-foreground">Crosswalk {EDGAR_CROSSWALK_VERSION} · extractor {row.extractor_version ?? '—'} · Deal-wide and Tranche A proposals open in All fields, later tranches in Deal term sheets, each for Accept / Ignore; the deal is saved only when you press Save.</p>
      </DialogContent>
    </Dialog>
  );
}
