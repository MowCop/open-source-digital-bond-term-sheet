import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, ArrowDown, ArrowUp, ChevronDown, ChevronRight } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import { DEFAULT_SORT, groupByDate, hoursUntilDeletion, ignoredExpired, matchesDateFilter, nextSort, sortRows, type DateFilter, type DateGroup, type Sort, type SortKey } from '@/lib/edgarIntakeList';
import { buildDealGroups, canToggleGroupIgnore, edgarGroupSegment, filingTrailLabel, groupStatusLabel, type EdgarDealGroup } from '@/lib/edgarIntakeGroups';
import { ISSUER_SEGMENTS, segmentFromCode } from '@/lib/issuerSegments';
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
import { fillProposals, EDGAR_CROSSWALK_VERSION, type EdgarPayload, type EdgarMapping, edgarDealStage } from '@/lib/taxonomy/edgarCrosswalk';
import { mapEdgarGroup } from '@/lib/taxonomy/edgarGroupReview';
import { STAGES } from '@/lib/termsheet/fields.js';
import { stageLabel, dealToBdtState, bdtStageForDeal } from '@/lib/bdt-bridge';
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
type Group = EdgarDealGroup<Row>;
const db = supabase as any;
const letter = (i: number) => String.fromCharCode(65 + i);
const payloadOf = (r: Row) => r.payload as unknown as EdgarPayload;
const sizeOf = (r: Row) => {
  const t = payloadOf(r).tranches ?? [];
  const by: Record<string, number> = {};
  for (const x of t) if (typeof x.principal_amount === 'number') by[x.currency || '?'] = (by[x.currency || '?'] ?? 0) + x.principal_amount;
  const parts = Object.entries(by).map(([c, v]) => `${c} ${v >= 1e9 ? `${+(v / 1e9).toFixed(3)}bn` : `${+(v / 1e6).toFixed(1)}m`}`);
  return parts.join(' + ') || (t[0]?.currency ?? '—');
};
const sizeValue = (r: Row) => (payloadOf(r).tranches ?? []).reduce((n, x) => n + (typeof x.principal_amount === 'number' ? x.principal_amount : 0), 0) || null;
const sortValue = (g: Group, k: SortKey): string | number | null =>
  k === 'filed' ? g.latest.filing_date : k === 'issuer' ? g.latest.company : k === 'form' ? g.latest.form : k === 'stage' ? g.latest.stage : k === 'size' ? sizeValue(g.latest) : groupStatusLabel(g.status);
const FILTERS: { id: DateFilter; label: string }[] = [
  { id: 'all', label: 'All' }, { id: 'today', label: 'Today' }, { id: 'yesterday', label: 'Yesterday' },
  { id: '7d', label: 'Last 7 days' }, { id: '30d', label: 'Last 30 days' }, { id: 'custom', label: 'Custom range' },
];

/** Ticking ignores every filing in the deal group; unticking reinstates the group with a dated note. */
async function toggleIgnore(group: Group, ignore: boolean) {
  const { data: u } = await supabase.auth.getUser();
  const now = new Date();
  const patch = ignore
    ? { status: 'ignored', ignore_reason: 'Ignored from list' }
    : { status: 'new', ignore_reason: null, notes: [group.latest.notes, `Reinstated from list ${now.toLocaleDateString()}`].filter(Boolean).join('\n') };
  const { error } = await db.from('edgar_intake_records').update({ ...patch, reviewed_by: u.user?.id ?? null, reviewed_at: now.toISOString() }).in('id', group.filings.map(r => r.id));
  if (error) toast.error(error.message);
  return !error;
}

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
  const dealGroups = useMemo(() => buildDealGroups(rows), [rows]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const open = dealGroups.find(g => g.id === openId) ?? null;
  const [sort, setSort] = useState<Sort>(DEFAULT_SORT);
  const [filter, setFilter] = useState<DateFilter>('all');
  const [searchParams, setSearchParams] = useSearchParams();
  const segment = segmentFromCode(searchParams.get('segment')) ?? 'all';
  const [range, setRange] = useState<{ from?: string; to?: string }>({});
  const [collapsed, setCollapsed] = useState<Set<DateGroup>>(new Set());
  const now = new Date();
  const live = dealGroups.filter(g => !ignoredExpired({ status: g.status, reviewed_at: g.reviewed_at }, now));
  const shown = live.filter(g => matchesDateFilter(g.latest.filing_date, filter, now, range) && (segment === 'all' || edgarGroupSegment(g) === segment));
  const groups = groupByDate(sortRows(shown, sort, sortValue), g => g.latest.filing_date, now, sort.key === 'filed' ? sort.dir : 'desc');
  const onToggle = async (g: Group, v: boolean) => { if (await toggleIgnore(g, v)) qc.invalidateQueries({ queryKey: ['edgar-intake'] }); };
  const Head = ({ k, children }: { k: SortKey; children: string }) => (
    <TableHead aria-sort={sort.key === k ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button type="button" className="inline-flex items-center gap-1 hover:text-foreground" onClick={() => setSort(nextSort(sort, k))}>
        {children}{sort.key === k && (sort.dir === 'asc' ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}
      </button>
    </TableHead>
  );

  return (
    <Card>
      <CardContent className="pt-6 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">EDGAR intake</h2>
            <p className="text-xs text-muted-foreground">One row per deal, with every SEC filing kept in its trail. Values arrive as proposals; nothing is applied until a person accepts and saves.</p>
          </div>
          <div className="flex w-full items-start gap-3">
            <EdgarPipelineMonitor />
            <Button size="sm" variant="outline" onClick={() => { qc.invalidateQueries({ queryKey: ['edgar-intake'] }); qc.invalidateQueries({ queryKey: ['edgar-pipeline-runs'] }); }}>Refresh</Button>
          </div>
        </div>
        {error && <p className="text-sm text-destructive">{(error as Error).message}</p>}
        {!live.length ? <p className="text-sm text-muted-foreground">No filings received yet.</p> : (<>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {FILTERS.map(f => <Button key={f.id} size="sm" variant={filter === f.id ? 'default' : 'outline'} className="h-7 px-2 text-xs" onClick={() => setFilter(f.id)}>{f.label}</Button>)}
            {filter === 'custom' && <>
              <label className="flex items-center gap-1">From <Input type="date" className="h-7 w-36 text-xs" value={range.from ?? ''} onChange={e => setRange(r => ({ ...r, from: e.target.value || undefined }))} /></label>
              <label className="flex items-center gap-1">To <Input type="date" className="h-7 w-36 text-xs" value={range.to ?? ''} onChange={e => setRange(r => ({ ...r, to: e.target.value || undefined }))} /></label>
            </>}
            <Select value={segment} onValueChange={value => setSearchParams(prev => {
              const next = new URLSearchParams(prev);
              if (value === 'all') next.delete('segment'); else next.set('segment', value);
              return next;
            }, { replace: true })}>
              <SelectTrigger aria-label="EDGAR issuer segment filter" className="h-7 w-56 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All segments</SelectItem>
                {ISSUER_SEGMENTS.map(s => <SelectItem key={s.id} value={s.id}>{s.label}</SelectItem>)}
              </SelectContent>
            </Select>
            <span className="ml-auto text-muted-foreground">Showing {shown.length} deals ({shown.reduce((n, g) => n + g.filings.length, 0)} filings)</span>
          </div>
          <Table>
            <TableHeader><TableRow>
              <Head k="issuer">Issuer</Head><Head k="form">Form</Head><Head k="stage">Stage</Head><TableHead>Tranches</TableHead>
              <Head k="size">Currency / size</Head><Head k="filed">Filed</Head><TableHead>Ignore</TableHead><Head k="status">Status</Head><TableHead />
            </TableRow></TableHeader>
            <TableBody>
              {groups.map(g => {
                const shut = collapsed.has(g.group);
                return [
                  <TableRow key={`g-${g.group}`} className="bg-muted/40 hover:bg-muted/40">
                    <TableCell colSpan={9} className="py-1">
                      <button type="button" aria-expanded={!shut} className="inline-flex items-center gap-1 text-xs font-semibold" onClick={() => setCollapsed(c => { const n = new Set(c); n.has(g.group) ? n.delete(g.group) : n.add(g.group); return n; })}>
                        {shut ? <ChevronRight className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}{g.group} ({g.rows.length})
                      </button>
                    </TableCell>
                  </TableRow>,
                  ...(shut ? [] : g.rows.flatMap(group => {
                    const r = group.latest;
                    const ignored = group.status === 'ignored';
                    const left = hoursUntilDeletion({ status: group.status, reviewed_at: group.reviewed_at }, now);
                    const isExpanded = expanded.has(group.id);
                    const main = (
                      <TableRow key={group.id} className={`cursor-pointer ${ignored ? 'opacity-50' : ''}`} onClick={() => setOpenId(group.id)}>
                        <TableCell className="font-medium">
                          <div className="flex items-start gap-1">
                            <button type="button" aria-label={`${isExpanded ? 'Hide' : 'Show'} filings for ${r.company ?? r.accession}`} aria-expanded={isExpanded} onClick={e => { e.stopPropagation(); setExpanded(x => { const n = new Set(x); n.has(group.id) ? n.delete(group.id) : n.add(group.id); return n; }); }}>
                              {isExpanded ? <ChevronDown className="mt-0.5 h-3 w-3" /> : <ChevronRight className="mt-0.5 h-3 w-3" />}
                            </button>
                            <div><div>{r.company ?? '—'}</div><div className="mt-1 text-[10px] font-normal text-muted-foreground">{group.trail}</div></div>
                          </div>
                        </TableCell>
                        <TableCell>{r.form}</TableCell>
                        <TableCell>{r.stage}</TableCell>
                        <TableCell>{payloadOf(r).tranches?.length ?? 0}</TableCell>
                        <TableCell>{sizeOf(r)}</TableCell>
                        <TableCell>{r.filing_date}</TableCell>
                        <TableCell onClick={e => e.stopPropagation()}>
                          <Checkbox aria-label={`Ignore ${r.company ?? r.accession}`} checked={ignored} disabled={!canToggleGroupIgnore(group.status)} onCheckedChange={v => onToggle(group, v === true)} />
                        </TableCell>
                        <TableCell>
                          <Badge variant={group.status === 'new' || group.status === 'update_available' ? 'default' : 'secondary'}>{groupStatusLabel(group.status)}</Badge>
                          {left != null && <span className="ml-1 text-[10px] text-muted-foreground">deleted in {left}h</span>}
                        </TableCell>
                        <TableCell>{group.filings.length > 1 && <Badge variant="outline">{group.filings.length} filings</Badge>}</TableCell>
                      </TableRow>
                    );
                    if (!isExpanded) return [main];
                    return [main, (
                      <TableRow key={`${group.id}-filings`} className="bg-muted/20 hover:bg-muted/20">
                        <TableCell colSpan={9} className="py-2 pl-8">
                          <div className="space-y-1 text-xs">
                            {group.filings.map(f => <div key={f.id} className="flex flex-wrap items-center gap-2">
                              <span className="w-16">{filingTrailLabel(f)}</span><span>{f.filing_date}</span><span className="font-mono">{f.accession}</span>
                              {f.document_url && <a className="inline-flex items-center gap-1 text-primary underline" href={f.document_url} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()}>Open EDGAR <ExternalLink className="h-3 w-3" /></a>}
                            </div>)}
                          </div>
                        </TableCell>
                      </TableRow>
                    )];
                  })),
                ];
              })}
            </TableBody>
          </Table>
        </>)}
      </CardContent>
      {open && <RecordDialog group={open} onClose={() => setOpenId(null)} />}
    </Card>
  );
}

function RecordDialog({ group, onClose }: { group: Group; onClose: () => void }) {
  const qc = useQueryClient();
  const nav = useNavigate();
  const { deals, createDeal, updateDealStage } = useApp();
  const row = group.latest;
  const combined = useMemo(() => mapEdgarGroup(group.filings), [group.id, group.filings]);
  const p = combined.payload;
  const m: EdgarMapping = combined.mapping;
  const [dealPick, setDealPick] = useState('');
  const [reason, setReason] = useState('');
  const source = combined.source;
  const tranches = p.tranches ?? [];
  const sections: { title: string; tranche: number | null }[] = [{ title: 'Deal-wide', tranche: null }, ...tranches.map((t, i) => ({ title: `Tranche ${letter(i)}${t.tranche_label ? ` — ${t.tranche_label}` : ''}`, tranche: i }))];

  const update = async (patch: Partial<Row>) => {
    const { data: u } = await supabase.auth.getUser();
    const { error } = await db.from('edgar_intake_records').update({ ...patch, reviewed_by: u.user?.id ?? null, reviewed_at: new Date().toISOString(), crosswalk_version: EDGAR_CROSSWALK_VERSION }).in('id', group.filings.map(r => r.id));
    if (error) { toast.error(error.message); return false; }
    qc.invalidateQueries({ queryKey: ['edgar-intake'] });
    qc.invalidateQueries({ queryKey: ['edgar-records-for-deal'] });
    return true;
  };

  /** Hands the whole filing group to review; accepted values remain unsaved until the user saves the deal. */
  const openInDeal = async (dealId: string) => {
    const { data, error } = await db.from('deals').select('bdt_state').eq('id', dealId).single();
    if (error) { toast.error(error.message); return; }
    const deal = deals.find(d => d.id === dealId);
    const state = (data?.bdt_state as any) ?? (deal ? dealToBdtState(deal) : { f: {} });
    const target = edgarDealStage(m.stage);
    if (deal && bdtStageForDeal(deal.stage) < m.stage) updateDealStage(dealId, target, `From EDGAR ${row.form} ${row.accession}`);
    if (Number((state as any).stage ?? 0) < m.stage) {
      (state as any).stage = m.stage;
      await db.from('deals').update({ bdt_state: state }).eq('id', dealId);
    }
    queueEdgarProposals(dealId, fillProposals(m, source, { f: {}, ...state }));
    queueEdgarTrancheProposals(dealId, laterTrancheGroups(m, p, source));
    if (!(await update({ status: 'linked', deal_id: dealId }))) return;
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
    const ws: DealWorkspace = { version: 1, shared: {}, plannedTotals: {}, fx: {}, tranches: (tranches.length ? tranches : [{}]).map((t: any, i: number) => ({
      id: `tr_edgar_${i}`, label: letter(i), rateType: t.coupon_type === 'floating' ? 'floating' : t.coupon_type === 'zero_coupon' ? 'zero' : 'fixed', currency: '', amount: null, values: {},
      ...(typeof t.cusip === 'string' && t.cusip.trim() ? { cusip: t.cusip.replace(/\s+/g, '').toUpperCase() } : {}),
    })) };
    const created = createDeal({ ...draft, bdtState } as any, undefined, { workspace: ws });
    queueEdgarProposals(created.id, fillProposals(m, source, bdtState as any));
    queueEdgarTrancheProposals(created.id, laterTrancheGroups(m, p, source));
    if (await update({ status: 'linked', deal_id: created.id })) { onClose(); nav(`/deals?dealId=${encodeURIComponent(created.id)}&review=edgar`); }
  };

  const hasLater = m.proposals.some(x => x.tranche != null && x.tranche > 0 && x.path);

  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{row.company ?? 'EDGAR deal'} — {row.form}</DialogTitle></DialogHeader>
        <div className="rounded-md border p-3 text-xs space-y-1">
          <div className="font-medium">Filing trail ({group.filings.length})</div>
          {group.filings.map(f => <div key={f.id} className="flex flex-wrap items-center gap-2">
            <span>{filingTrailLabel(f)} · {f.filing_date}</span><span className="font-mono">{f.accession}</span>
            {f.document_url && <a className="inline-flex items-center gap-1 text-primary underline" href={f.document_url} target="_blank" rel="noreferrer">Open EDGAR <ExternalLink className="h-3 w-3" /></a>}
          </div>)}
          {group.flags.map(flag => <div key={flag} className="text-amber-600">{flag}</div>)}
        </div>
        <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm">
          <div>Latest accession: <span className="font-mono">{row.accession}</span></div>
          <div>Latest filed: {row.filing_date}</div>
          <div>Shelf: {row.registration_no ?? '—'}</div>
          <div>CIKs: {(row.ciks ?? []).join(', ') || '—'}</div>
          <div>EDGAR stage: {row.stage} → DTS stage <b>{stageLabel(m.stage)}</b> ({STAGES[m.stage - 1].t})</div>
          <div>Status: <Badge variant="secondary">{groupStatusLabel(group.status)}</Badge>{group.deal_id && <> · deal {group.deal_id}</>}</div>
        </div>

        {(m.warnings.length > 0 || m.gaps.length > 0) && (
          <div className="rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-sm space-y-1">
            <div className="font-medium">Needs a person</div>
            {m.warnings.map((w, i) => <div key={`w${i}`}>• {w}</div>)}
            {m.gaps.map((g, i) => <div key={`g${i}`}>• {g.tranche != null ? `Tranche ${letter(g.tranche)}: ` : ''}{g.message}</div>)}
          </div>
        )}

        <div className="flex flex-wrap items-end gap-2">
          {group.deal_id && group.status === 'update_available' && <Button onClick={() => openInDeal(group.deal_id!)}>Update linked deal</Button>}
          <Button onClick={createFromRecord} disabled={!!group.deal_id}>Create deal from this record</Button>
          <div className="flex items-end gap-2">
            <Select value={dealPick} onValueChange={setDealPick}>
              <SelectTrigger className="w-64" aria-label="Deal to link"><SelectValue placeholder="Pick a deal" /></SelectTrigger>
              <SelectContent>{deals.map(d => <SelectItem key={d.id} value={d.id}>{d.issuerName} · {d.id}</SelectItem>)}</SelectContent>
            </Select>
            <Button variant="outline" disabled={!dealPick} onClick={() => openInDeal(dealPick)}>Link to existing deal</Button>
          </div>
          <Input className="w-48" placeholder="Reason for ignoring" value={reason} onChange={e => setReason(e.target.value)} />
          <Button variant="ghost" disabled={!reason.trim() || !canToggleGroupIgnore(group.status)} onClick={async () => { if (await update({ status: 'ignored', ignore_reason: reason.trim() })) onClose(); }}>Ignore group</Button>
          <Button variant="ghost" disabled={!canToggleGroupIgnore(group.status)} onClick={async () => { if (await update({ status: 'duplicate' })) onClose(); }}>Mark duplicate</Button>
        </div>
        {hasLater && <p className="text-xs text-muted-foreground">Tranche B+ values open in the deal's Deal term sheets review for Accept / Ignore, matched to the deal's tranches by CUSIP, then maturity year + coupon type; anything unmatched asks you to pick the tranche.</p>}

        {sections.map(section => {
          const list = m.proposals.filter(x => x.tranche === section.tranche);
          const qs = m.openQuestions.filter(x => x.tranche === section.tranche);
          const nh = m.noHome.filter(x => x.tranche === section.tranche);
          if (!list.length && !qs.length && !nh.length) return null;
          return (
            <section key={section.title} className="space-y-1">
              <h3 className="text-sm font-semibold mt-2">{section.title}</h3>
              <Table>
                <TableHeader><TableRow><TableHead>BDT field</TableHead><TableHead>Value</TableHead><TableHead>EDGAR quote / basis</TableHead></TableRow></TableHeader>
                <TableBody>
                  {list.map((x, i) => x.group === 'parties' ? (
                    <TableRow key={i}><TableCell colSpan={3}>
                      <div className="mb-2 text-xs text-muted-foreground">{x.source}</div>
                      {x.flag && <Badge variant="outline" className="mb-2">{x.flag}</Badge>}
                      <PartyProposalReview rows={x.payload as PartyRow[]} quotes={x.quotes ?? (x.quote ? { 'deal.managers': x.quote } : {})} />
                    </TableCell></TableRow>
                  ) : (
                    <TableRow key={i}>
                      <TableCell className="text-xs">{x.label}</TableCell>
                      <TableCell className="text-xs font-medium">{x.group === 'ratings' ? ratingsLabel(x.payload as any[]) : x.value}{x.flag && <Badge variant="outline" className="ml-2">{x.flag}</Badge>}</TableCell>
                      <TableCell className="text-xs text-muted-foreground"><div>{x.source}</div>{x.quote ? `“${x.quote}”` : <Badge variant="secondary">{x.kind}</Badge>}</TableCell>
                    </TableRow>
                  ))}
                  {qs.map((x, i) => (
                    <TableRow key={`q${i}`}><TableCell className="text-xs">{x.label}</TableCell><TableCell className="text-xs">{x.value || '—'}</TableCell><TableCell className="text-xs text-amber-600">Open question: {x.destination}<div className="text-muted-foreground">{x.source}</div></TableCell></TableRow>
                  ))}
                  {nh.map((x, i) => (
                    <TableRow key={`n${i}`}><TableCell className="text-xs">{x.label}</TableCell><TableCell className="text-xs">{x.value}</TableCell><TableCell className="text-xs text-muted-foreground">Not in BDT → {x.destination}<div>{x.source}</div></TableCell></TableRow>
                  ))}
                </TableBody>
              </Table>
            </section>
          );
        })}
        <p className="text-xs text-muted-foreground">Crosswalk {EDGAR_CROSSWALK_VERSION} · extractor {row.extractor_version ?? '—'} · Latest values win; earlier-only values stay as proposals with their own source filing. Nothing is saved until you press Save in the deal.</p>
      </DialogContent>
    </Dialog>
  );
}
