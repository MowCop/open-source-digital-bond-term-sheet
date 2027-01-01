import './DealTermSheets.css';
import { DeferredEntryReview, useDealAutoSave } from '@/hooks/useDealAutoSave';
import SaveModeControl from './SaveModeControl';
import AggregateAmountField from './AggregateAmountField';
import { EntryGuard, useEntryGuard } from './PricingEntryField';
import { checkAggregateAmount } from '@/lib/aggregateAmount';
import { FieldStatusSummary } from './FieldStatusContext';
import { trancheBdtState, guidanceText, editStructureGuidance } from '@/lib/trancheState';
import { bdtToDealCache, dealToBdtState, P, type BdtState } from '@/lib/bdt-bridge';
import { TEMPLATE_LABELS, selectTemplate } from '@/lib/fieldStatus';
import { useEffect, useMemo, useState, useRef, useLayoutEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import { Trash2, Plus, Settings2, ChevronDown, ChevronLeft, ChevronRight, Check, X } from 'lucide-react';
import AddFieldPicker from './AddFieldPicker';
import TrancheColumnCell from './TrancheColumnCell';
import BookrunnersCell from './BookrunnersCell';
import FreezeDivider from './FreezeDivider';
import { addColumn, cellValue, columnApplies, columnFor, editCell, maxFrozen, moveColumn, pinnedColumns, removeColumn, setFrozen, slotColumns, stepSlot, slotIndexAt, tableSettings, togglePin, BASE_WIDTH, BOOKRUNNERS_COLUMN, END_WIDTH, FIELD_WIDTH, type TrancheColumn } from '@/lib/trancheColumns';
import { peekEdgarTrancheProposals, clearEdgarTrancheProposals, EDGAR_TRANCHE_EVENT } from '@/lib/edgarHandoff';
import { useEdgarRecordsForDeal, storedTrancheGroups } from '@/lib/edgarStored';
import { matchTrancheTargets, applyTrancheValue, currentTrancheValue, type EdgarTrancheGroup, type TrancheTarget } from '@/lib/edgarTrancheReview';
import { Fragment } from 'react';
import TrancheStructureEditor, { parseStructureAmount } from './TrancheStructureEditor';
import RateTypeInput from './RateTypeInput';
import { updateTranche, removeTranche, addTranche, needsRemoveConfirm, liveCurrencyTotals, allocatedUsd, syncTrancheDetails } from '@/lib/trancheRows';
import TranchePanel, { type TrancheSave } from './TranchePanel';
import AnalyticsPanel from './AnalyticsPanel';
import { requestDealAnalytics, trancheKey } from '@/hooks/useTrancheAnalytics';
import { ELIGIBLE_LIABILITIES_PATH, FIRST_CALL_PATH, FIRST_INCENTIVE_PATH, REGIME_PATH, TIER_PATH, TRIGGER_CET1_PATH } from '@/lib/analytics';
import { dealBorrowerName } from '@/lib/borrowerName';
import { emitDtsSaved } from '@/lib/dtsSaveEvent';
import { setMsgDraft, talkDraft } from '@/lib/msgDraft';
import type { Deal } from '@/types/bond';
import {
  type DealWorkspace, type Tranche, fromLegacy,
  usdEquivalent,
} from '@/lib/dealWorkspace';

const fmt = (n: number | null | undefined) =>
  n == null ? '—' : n >= 1e9 ? `${+(n / 1e9).toFixed(3)}bn` : n >= 1e6 ? `${+(n / 1e6).toFixed(1)}m` : n.toLocaleString();
const parseAmt = (s: string): number | null => {
  const t = s.replace(/[, ]/g, '').toLowerCase();
  if (!t) return null;
  const m = t.match(/^([\d.]+)(bn|b|m|mm)?$/);
  if (!m) return null;
  const v = parseFloat(m[1]);
  return m[2]?.startsWith('b') ? v * 1e9 : m[2] ? v * 1e6 : v;
};
const letter = (i: number) => String.fromCharCode(65 + i);

function AmountUsdTooltip({ currency, value, children }: { currency: string; value: number | null | undefined; children: React.ReactElement }) {
  const text = value == null ? '—' : currency === 'USD' ? `USD ${fmt(value)}` : `≈ USD ${fmt(value)}`;
  return <Tooltip><TooltipTrigger asChild>{children}</TooltipTrigger><TooltipContent>{text}</TooltipContent></Tooltip>;
}

function initial(deal: Deal): DealWorkspace {
  const raw = (deal as unknown as { dealWorkspace?: DealWorkspace }).dealWorkspace;
  if (raw?.version === 1) return raw;
  const ws = fromLegacy(null, deal.currency || '', parseAmt(deal.size || ''));
  ws.tranches[0].tenor = deal.tenor || '';
  ws.tranches[0].rateType = deal.bdtState?.template??selectTemplate(deal.interestType||'',deal.bdtState?.f??{});
  return ws;
}

export default function DealTermSheets({ deal, canEdit, canEditField, onOpenAllFields, selected, onSelect, onWorkspace }: { deal: Deal; canEdit: boolean; canEditField?: (path: string) => boolean; onOpenAllFields: () => void; selected: number; onSelect: (i: number) => void; onWorkspace?: (ws: DealWorkspace) => void }) {
  const [ws, setWs] = useState<DealWorkspace>(() => initial(deal));
  const setSelected = onSelect;
  useEffect(() => { onWorkspace?.(ws); }, [ws, onWorkspace]);
  const [editing, setEditing] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [popped, setPopped] = useState<string | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const bdt = (deal.bdtState ?? null) as any;
  const main: Record<string, string> = bdt?.f ?? {};

  useEffect(() => {
    if (!expanded || popped) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setExpanded(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [expanded, popped]);

  const saveTranche = async (t: Tranche, isFirst: boolean, s: TrancheSave) => {
    let next = { ...ws, tranches: ws.tranches.map(x => x.id === t.id ? { ...x, ...s.details, seniority: s.seniority, values: isFirst ? x.values : s.own } : x) };
    let state = bdt ? { ...bdt, f: { ...s.main }, fieldMeta: s.fieldMeta } : null;
    if (state) {
      const synced = syncTrancheDetails(state, next, t.id, s.details);
      next = synced.ws; state = synced.state;
    }
    if (state && canEditField && !canEditField('status')) {
      for (const p of Object.keys(state.f)) if (!canEditField(p)) state.f[p] = main[p];
    }
    const { error } = await supabase.from('deals').update({ deal_workspace: next as never, ...(state ? { bdt_state: state } : {}) }).eq('id', deal.id).select('id,bdt_state,deal_workspace').single();
    if (error) { toast.error(error.message); throw error; }
    const {data:saved}=await supabase.from('deals').select('bdt_state,deal_workspace').eq('id',deal.id).single();
    setWs(next); emitDtsSaved({ dealId: deal.id, ws: next, ...(saved?.bdt_state ? { state: saved.bdt_state as unknown as import('@/lib/bdt-bridge').BdtState } : state ? {state} : {}) });
    window.dispatchEvent(new Event('vdr:copilot-approved'));
  };

  useEffect(() => {
    let live = true;
    supabase.from('deals').select('deal_workspace').eq('id', deal.id).maybeSingle().then(({ data }) => {
      const w = data?.deal_workspace as unknown as DealWorkspace | null;
      if (live) {
        const next = w?.version === 1 ? w : initial(deal);
        // An identical post-save refresh must not erase a new aggregate draft.
        setWs(current => JSON.stringify(current) === JSON.stringify(next) ? current : next);
      }
    });
    return () => { live = false; };
  }, [deal.id, deal.bdtState, deal.updatedAt]);

  const savedState = useMemo(() => dealToBdtState(deal), [deal]);
  const [d, setD] = useState<DealWorkspace>(ws);
  const [draftState, setDraftState] = useState<BdtState>(savedState);
  const [resetKey, setResetKey] = useState(0);
  const [aggregateText, setAggregateText] = useState(() => String(ws.aggregateUsd ?? ''));
  const guard = useEntryGuard();
  const aggregateInvalid = checkAggregateAmount(aggregateText).kind === 'invalid' || guard.blocked;
  const discard = () => { setD(ws); setDraftState(savedState); setAggregateText(String(ws.aggregateUsd ?? '')); setResetKey(k => k + 1); };
  useEffect(() => { setD(ws); setAggregateText(String(ws.aggregateUsd ?? '')); setResetKey(k => k + 1); }, [ws]);
  useEffect(() => { setDraftState(savedState); }, [savedState]);
  const dirty = JSON.stringify(d) !== JSON.stringify(ws) || JSON.stringify(draftState) !== JSON.stringify(savedState) || aggregateText !== String(ws.aggregateUsd ?? '') || guard.blocked;
  const canEditGuidance = canEdit && (!canEditField || [P.ipt, P.guidance, P.spreadSet].every(canEditField));
  // Typed IPT / guidance shows in the live Message straight away, each on its own tranche.
  useEffect(() => { setMsgDraft(deal.id, 'structure', dirty ? talkDraft(savedState, ws, draftState, d) : null); }, [deal.id, dirty, savedState, ws, draftState, d]);
  useEffect(() => () => setMsgDraft(deal.id, 'structure', null), [deal.id]);
  // Edits in the tranche table (amount, type, profile) are recalculated as they are typed.
  useEffect(() => { requestDealAnalytics(deal.id, draftState, d); }, [deal.id, draftState, d]);
  const usd = useMemo(() => usdEquivalent(d), [d]);
  const ccyTotals = useMemo(() => liveCurrencyTotals(d), [d]);
  const allocated = useMemo(() => allocatedUsd(d), [d]);
  const manualAggregate = d.aggregateUsd ?? null;
  const sel = d.tranches[Math.min(selected, d.tranches.length - 1)];
  const canEditCapital = canEdit && (!canEditField || [REGIME_PATH, TIER_PATH, TRIGGER_CET1_PATH, ELIGIBLE_LIABILITIES_PATH, FIRST_CALL_PATH, FIRST_INCENTIVE_PATH, P.maturityType].every(canEditField));
  const upd = (i: number, p: Partial<Tranche>) => setD(cur => updateTranche(cur, i, p));
  // Capital controls edit the selected tranche's draft only; Save persists them with the table. Confirmation ticks save themselves.
  const editTerms = (i: number, changes: Record<string, string>) => {
    // A later tranche keeps an explicit blank where clearing would otherwise bring back the deal-level value.
    const merge = (values: Record<string, unknown>, inherited?: Record<string, string>) => {
      const next = { ...values };
      for (const [path, value] of Object.entries(changes)) {
        if (value || inherited?.[path]) next[path] = value; else delete next[path];
      }
      return next;
    };
    if (i === 0) setDraftState(cur => ({ ...cur, f: merge(cur.f) as BdtState['f'] }));
    else setD(cur => cur.tranches[i] ? updateTranche(cur, i, { values: merge(cur.tranches[i].values, draftState.f) }) : cur);
  };
  const removeRow = (i: number) => {
    if (needsRemoveConfirm(d.tranches[i]) && !confirm(`Tranche ${d.tranches[i].label} has recorded terms. Remove it?`)) return;
    if (!confirm(`Delete tranche ${d.tranches[i].label}? It is removed when you save.`)) return;
    setD(cur => removeTranche(cur, i)); if (selected >= i) setSelected(0);
  };
  const stop = (e: React.MouseEvent) => e.stopPropagation();

  // Added columns ("Add field"): layout lives in the draft workspace and saves with the table.
  const table = useMemo(() => tableSettings(d), [d]);
  const [viewport, setViewport] = useState({ width: 0, compact: false });
  // The saved count freezes only as many fields as this screen has room for; the saved count itself is kept.
  const frozenMax = viewport.compact ? 0 : viewport.width ? maxFrozen(viewport.width, table.columns.length) : table.columns.length;
  const [freezePreview, setFreezePreview] = useState<number | null>(null);
  const frozen = Math.min(freezePreview ?? table.frozen, frozenMax);
  const layout = { ...table, frozen };
  const pinned = pinnedColumns(layout).map(columnFor).filter(Boolean);
  const slot = slotColumns(layout);
  const [dealFocus, setDealFocus] = useState<string | null>(null);
  // Which field the scrolling column shows is a viewing position: this browser session only, never saved.
  const slotKey = `dts.tableSlot.${deal.id}`;
  const [slotPath, setSlotPathState] = useState<string | null>(() => { try { return sessionStorage.getItem(slotKey); } catch { return null; } });
  const setSlotPath = (p: string) => { setSlotPathState(p); try { sessionStorage.setItem(slotKey, p); } catch { /* viewing position only */ } };
  const slotIndex = Math.max(0, slot.indexOf(slotPath ?? ''));
  const slotColumn = slot.length ? columnFor(slot[slotIndex]) : undefined;
  const shownColumns = [...pinned, ...slot.map(columnFor).filter(Boolean)];
  const scrollRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<HTMLTableRowElement>(null);
  const [lefts, setLefts] = useState<number[]>([]);
  const [canScroll, setCanScroll] = useState(false);
  const [atEnd, setAtEnd] = useState(false);
  const [tailWidth, setTailWidth] = useState(0);
  const [fieldWidth, setFieldWidth] = useState(FIELD_WIDTH);
  const slotOffsets = useRef<number[]>([]);
  const frozenWidth = useRef(0);
  const restorePosition = useRef(true);
  useLayoutEffect(() => {
    const el = scrollRef.current; const head = headRef.current;
    if (!el || !head) return;
    const measure = () => {
      const cells = Array.from(head.cells);
      let left = 0;
      const offsets = cells.map(c => { const offset = left; left += c.offsetWidth; return offset; });
      setLefts(offsets);
      // Too narrow for Tranche … Tenor plus part of a field: only Tranche stays frozen and everything else scrolls.
      const compact = !window.matchMedia('(min-width: 640px)').matches || el.clientWidth < BASE_WIDTH + END_WIDTH + 108;
      const width = el.clientWidth;
      setViewport(v => v.width === width && v.compact === compact ? v : { width, compact });
      frozenWidth.current = !compact ? (offsets[6 + pinned.length] ?? 0) : (cells[0]?.offsetWidth ?? 0);
      slotOffsets.current = offsets.slice(6 + pinned.length, 6 + shownColumns.length).map(offset => offset - frozenWidth.current);
      const nextFieldWidth = !compact ? FIELD_WIDTH : Math.max(120, Math.min(FIELD_WIDTH, width - frozenWidth.current - END_WIDTH));
      setFieldWidth(nextFieldWidth);
      const baseWidth = BASE_WIDTH + shownColumns.length * nextFieldWidth + (!slot.length ? nextFieldWidth : 0) + END_WIDTH;
      const available = width - frozenWidth.current - END_WIDTH;
      const nextTail = baseWidth > width && slot.length ? Math.max(0, available - nextFieldWidth) : 0;
      setTailWidth(nextTail);
      setCanScroll(baseWidth > width + 1 && slot.length > 0);
      setAtEnd(el.scrollLeft >= el.scrollWidth - el.clientWidth - 1);
      // Once per opening or added field, when the widths above have settled; never during a swipe.
      if (restorePosition.current && slotPath && slot.includes(slotPath) && nextTail === tailWidth && nextFieldWidth === fieldWidth) {
        el.scrollLeft = Math.min(slotOffsets.current[slot.indexOf(slotPath)] ?? 0, el.scrollWidth - el.clientWidth);
        restorePosition.current = false;
      }
    };
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(el); ro?.observe(head);
    window.addEventListener('resize', measure);
    return () => { ro?.disconnect(); window.removeEventListener('resize', measure); };
  }, [slot.join('|'), pinned.length, shownColumns.length, slotPath, fieldWidth, tailWidth]);
  const scrollFrame = useRef<number>();
  useEffect(() => {
    const el = scrollRef.current; if (!el) return;
    const onScroll = () => {
      cancelAnimationFrame(scrollFrame.current);
      scrollFrame.current = requestAnimationFrame(() => {
        restorePosition.current = false;
        const max = el.scrollWidth - el.clientWidth;
        const end = el.scrollLeft >= max - 1;
        setAtEnd(end);
        if (slot.length && max > 1) setSlotPath(slot[end ? slot.length - 1 : slotIndexAt(slotOffsets.current, el.scrollLeft)]);
      });
    };
    // Sideways swipes stay native. Shift+wheel arrives as a vertical delta from some mice; a plain vertical wheel scrolls the page.
    const onWheel = (e: WheelEvent) => {
      if (!e.shiftKey || e.ctrlKey || e.deltaX !== 0 || el.scrollWidth <= el.clientWidth) return;
      e.preventDefault(); el.scrollLeft += e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientWidth : 1);
    };
    el.addEventListener('scroll', onScroll);
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => { cancelAnimationFrame(scrollFrame.current); el.removeEventListener('scroll', onScroll); el.removeEventListener('wheel', onWheel); };
  }, [slot.join('|')]);
  const goField = (dir: -1 | 1) => {
    const index = stepSlot(slotIndex, dir, slot.length);
    setSlotPath(slot[index]);
    const el = scrollRef.current;
    if (el) el.scrollTo?.({ left: Math.min(Math.max(0, slotOffsets.current[index] ?? 0), el.scrollWidth - el.clientWidth), behavior: 'instant' as ScrollBehavior });
  };
  const frozenStyle = (index: number): React.CSSProperties => ({ '--tranche-left': `${lefts[index] ?? 0}px` } as React.CSSProperties);
  const cellEditable = (c: TrancheColumn) => canEdit && (!canEditField || (c.rights ?? [c.p]).every(canEditField));
  const editColumn = (i: number, path: string, value: string) => { const ed = editCell(draftState, d, i, path, value); setD(ed.ws); setDraftState(ed.state); };

  // EDGAR later-tranche proposals: Accept writes to the unsaved table only; Save persists.
  const [edgar, setEdgar] = useState<(EdgarTrancheGroup & TrancheTarget)[]>([]);
  useEffect(() => {
    const pull = () => {
      const got = peekEdgarTrancheProposals<EdgarTrancheGroup>(deal.id);
      if (!got.length) return;
      const targets = matchTrancheTargets(got, ws, savedState.f, savedState.ids ?? []);
      setEdgar(got.map(g => ({ ...g, ...targets[g.edgarIndex] })));
      clearEdgarTrancheProposals(deal.id); // only after they are in state
      toast.success(`${got.reduce((n, g) => n + g.items.length, 0)} EDGAR tranche values to review`);
    };
    pull();
    const on = (e: Event) => { if ((e as CustomEvent).detail?.dealId === deal.id) pull(); };
    window.addEventListener(EDGAR_TRANCHE_EVENT, on);
    return () => window.removeEventListener(EDGAR_TRANCHE_EVENT, on);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deal.id, ws]);
  const { data: edgarRecords = [] } = useEdgarRecordsForDeal(deal.id);
  const storedEdgar = useMemo(() => edgarRecords.length ? storedTrancheGroups(edgarRecords, ws, savedState) : [], [edgarRecords, ws, savedState]);
  const storedCount = storedEdgar.reduce((n, g) => n + g.items.length, 0);
  const dropItem = (gi: number, ii: number) => setEdgar(list => list.map((g, n) => n === gi ? { ...g, items: g.items.filter((_, m) => m !== ii) } : g).filter(g => g.items.length));
  const acceptItem = (gi: number, ii: number) => {
    const g = edgar[gi]; const it = g?.items[ii];
    if (!g?.trancheId || !it) return;
    const applied = applyTrancheValue(draftState, d, g.trancheId, it, g.cusip || undefined);
    setD(applied.ws); setDraftState(applied.state);
    dropItem(gi, ii);
  };

  const save = async (next: DealWorkspace, state: BdtState, quiet = false) => {
    let syncedWs = next;
    let syncedState = state;
    // An aggregate-only edit must not normalize unrelated tranche terms.
    // The same holds for a change to the added columns' layout only.
    const aggregateOnly = JSON.stringify({ ...next, aggregateUsd: null, table: undefined }) === JSON.stringify({ ...ws, aggregateUsd: null, table: undefined })
      && JSON.stringify(state) === JSON.stringify(savedState);
    for (const [i, t] of next.tranches.entries()) {
      if (aggregateOnly) continue;
      // Tranche A's details live in the main term sheet; only push them there when edited in this table,
      // otherwise a stale workspace row would erase amount/currency entered in All fields.
      const before = ws.tranches.find(x => x.id === t.id);
      if (i === 0 && before && before.amount === t.amount && before.currency === t.currency && before.rateType === t.rateType && ws.tranches[0]?.id === t.id) continue;
      const synced = syncTrancheDetails(syncedState, syncedWs, t.id, t);
      syncedWs = synced.ws; syncedState = synced.state;
    }
    // The deal list and board read these from their own columns; refresh only what this save changed, as All fields does.
    const before = bdtToDealCache(savedState), after = bdtToDealCache(syncedState);
    const listed = {
      ...(JSON.stringify(before.bookrunners) !== JSON.stringify(after.bookrunners) ? { bookrunners: after.bookrunners as never } : {}),
      ...(savedState.f[P.governingLaw] !== syncedState.f[P.governingLaw] ? { governing_law: after.governingLaw ?? null } : {}),
      ...(savedState.f[P.listingVenue] !== syncedState.f[P.listingVenue] ? { listing_venue: after.listingVenue ?? null } : {}),
    };
    const { data: saved, error } = await supabase.from('deals').update({ ...listed, deal_workspace: syncedWs as never, bdt_state: syncedState as never, ipt: syncedState.f[P.ipt] || null, guidance: syncedState.f[P.guidance] || null }).eq('id', deal.id).select('bdt_state').single();
    if (error) { toast.error(`Could not save deal structure: ${error.message}`); return false; }
    // The save decides each entry's final status; announce the stored record, not the draft.
    setWs(syncedWs); setD(syncedWs); setDraftState(savedState); setAggregateText(String(syncedWs.aggregateUsd ?? '')); emitDtsSaved({ dealId: deal.id, ws: syncedWs, state: (saved?.bdt_state as unknown as BdtState | null) ?? syncedState }); window.dispatchEvent(new Event('vdr:copilot-approved')); if (!quiet) toast.success('Deal structure saved'); return true;
  };
  const autosave = useDealAutoSave({ dealId: deal.id, dirty, fingerprint: JSON.stringify([d, draftState, aggregateText]),
    canEdit: canEdit && !aggregateInvalid && !editing && !expanded && !popped, save: () => save(d, draftState, autosave.automatic) });

  const tableWidth = BASE_WIDTH + shownColumns.length * fieldWidth + (!slot.length ? fieldWidth : 0) + END_WIDTH + tailWidth;
  // The 2px freeze line sits on the right edge of the last frozen column.
  const edge = (index: number) => index === 5 + pinned.length ? ' tranche-divider' : '';
  const dealTag = <span className="tranche-deal-tag">Deal</span>;

  return (
    <DeferredEntryReview.Provider value={true}>
    <fieldset disabled={autosave.saving} className="min-w-0">
    <div className="space-y-4">
      <div className="tranche-card">
      <div className="tranche-card-header">
        <h3 className="font-semibold text-sm">Tranches</h3>
        <div className="ml-auto flex flex-wrap items-center gap-3">
        {canEdit && <AggregateAmountField compact text={aggregateText} onChange={(text, result) => {
          setAggregateText(text);
          if (result.kind !== 'invalid') setD(cur => cur.aggregateUsd === result.value ? cur : { ...cur, aggregateUsd: result.value });
        }} />}
        <span className="text-muted-foreground text-xs" data-testid="aggregate-total">
          {canEdit ? '' : 'Aggregate Total (USD Equiv.): '}{manualAggregate != null
            ? `USD ${fmt(manualAggregate)} (entered)${allocated != null ? ` · tranches ~USD ${fmt(allocated)}` : ''}`
            : allocated != null ? `~USD ${fmt(allocated)} (indicative)` : '—'}
        </span>
        {canEdit && <Button size="sm" variant="outline" disabled={aggregateInvalid} onClick={() => setEditing(true)}><Settings2 className="h-3.5 w-3.5 mr-1" />Deal structure</Button>}
        </div>
      </div>

      {storedCount > 0 && edgar.length === 0 && canEdit && (
        <Button size="sm" variant="outline" onClick={() => setEdgar(storedEdgar)}>Review EDGAR proposals ({storedCount})</Button>
      )}
      {edgar.length > 0 && (
        <div className="rounded-lg border border-primary/40 bg-primary/5 p-4 space-y-3" data-testid="edgar-tranche-review">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-medium">EDGAR values for later tranches</h3>
            <Button size="sm" variant="ghost" onClick={() => setEdgar([])}>Ignore all</Button>
          </div>
          {edgar.map((g, gi) => {
            const target = d.tranches.find(t => t.id === g.trancheId);
            return (
              <div key={g.edgarIndex} className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-medium">{g.title}</span>
                  <span className="text-muted-foreground">→</span>
                  <Select value={g.trancheId ?? ''} onValueChange={v => setEdgar(list => list.map((x, n) => n === gi ? { ...x, trancheId: v, by: null, note: undefined } : x))}>
                    <SelectTrigger className="h-7 w-40" aria-label={`Target tranche for ${g.title}`}><SelectValue placeholder="Pick target tranche" /></SelectTrigger>
                    <SelectContent>{d.tranches.slice(1).map(t => <SelectItem key={t.id} value={t.id}>Tranche {t.label}</SelectItem>)}</SelectContent>
                  </Select>
                  {g.by && <Badge variant="outline">matched by {g.by === 'cusip' ? 'CUSIP' : 'maturity year + coupon type'}</Badge>}
                  {g.note && <span className="text-amber-600">{g.note}</span>}
                  {d.tranches.length < 2 && <span className="text-amber-600">Add a tranche first.</span>}
                </div>
                {g.items.map((it, ii) => (
                  <div key={`${it.p}-${ii}`} className="flex items-center gap-3 rounded-md border border-border/50 bg-background/60 px-3 py-2">
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-medium truncate">{it.l}</div>
                      <div className="text-[11px] text-muted-foreground truncate">
                        <span className="line-through opacity-60">{(target && currentTrancheValue(target, it.p)) || 'empty'}</span>
                        <span className="mx-1.5">→</span><span className="font-bold text-foreground">{it.val}</span>
                      </div>
                    </div>
                    <span className="text-[10px] text-muted-foreground/60 truncate max-w-[260px]" title={it.src}>{it.src}</span>
                    <Button size="icon" variant="ghost" className="h-7 w-7" disabled={!target || !canEdit} onClick={() => acceptItem(gi, ii)} title="Accept"><Check className="h-4 w-4 text-emerald-500" /></Button>
                    <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => dropItem(gi, ii)} title="Ignore"><X className="h-4 w-4 text-muted-foreground" /></Button>
                  </div>
                ))}
              </div>
            );
          })}
          <p className="text-[11px] text-muted-foreground">Accepted values go into the table below; press Save to keep them.</p>
        </div>
      )}

      <div ref={scrollRef} className={`tranche-scroll ${viewport.compact ? 'tranche-compact' : ''}`} role="region" aria-label="Tranche table fields" tabIndex={0} data-testid="tranche-scroll">
        <div className="tranche-canvas" style={{ width: `${tableWidth}px` }}>
        <table className="tranche-table" style={{ width: `${tableWidth}px` }}>
          <colgroup>{[72, 64, 140, 116, 172, 96, ...shownColumns.map(() => fieldWidth), ...(!slot.length ? [fieldWidth] : []), tailWidth, 48, 84].map((w, i) => <col key={i} style={{ width: w }} />)}</colgroup>
          <thead><tr ref={headRef}>
            {['Tranche', 'Ccy', 'Amount', 'Type', 'IPT/GX/Final', 'Tenor'].map((label, i) => <th key={label} scope="col" style={frozenStyle(i)} className={`tranche-frozen ${i === 0 ? 'tranche-first' : ''}${edge(i)}`}>{label}</th>)}
            {pinned.map((c, i) => <th key={c.p} scope="col" style={frozenStyle(6 + i)} className={`tranche-frozen${edge(6 + i)}`}>{c.label}{c.deal && dealTag}</th>)}
            {slot.map((p, index) => { const c = columnFor(p); return <th key={p} scope="col" data-field-path={p} data-testid={index === slotIndex ? 'scroll-column' : undefined} style={{ '--slot-left': `${frozenWidth.current}px` } as React.CSSProperties} className={index === slotIndex ? "tranche-slot-header tranche-current-header" : "tranche-slot-header"}>
              <div className="flex items-center justify-between">
                {index === slotIndex && <Button type="button" size="icon" variant="ghost" className="h-9 w-9 shrink-0" aria-label="Previous field" disabled={!canScroll || slotIndex === 0} onClick={() => goField(-1)}><ChevronLeft className="h-4 w-4" /></Button>}
                <span className="min-w-0 flex-1 text-center">{c.label}{c.deal && dealTag}</span>
                {index === slotIndex && <Button type="button" size="icon" variant="ghost" className="h-9 w-9 shrink-0" aria-label="Next field" disabled={!canScroll || atEnd || slotIndex >= slot.length - 1} onClick={() => goField(1)}><ChevronRight className="h-4 w-4" /></Button>}
              </div>
            </th>; })}
            {!slot.length && <th scope="col" data-testid="scroll-column"><div className="flex items-center justify-between"><Button size="icon" variant="ghost" disabled aria-label="Previous field"><ChevronLeft className="h-4 w-4" /></Button><span className="sr-only">No unpinned fields</span><Button size="icon" variant="ghost" disabled aria-label="Next field"><ChevronRight className="h-4 w-4" /></Button></div></th>}
            <th aria-hidden="true" />
            <th className="tranche-add-column" scope="col">
              {canEdit && <AddFieldPicker settings={table}
                onAdd={p => { setD(cur => addColumn(cur, p)); restorePosition.current = true; setSlotPath(p); }}
                onRemove={p => setD(cur => removeColumn(cur, p))}
                onMove={(p, dir) => setD(cur => moveColumn(cur, p, dir))}
                onPin={p => setD(cur => togglePin(cur, p))} />}
            </th><th className="tranche-actions" scope="col"><span className="sr-only">Tranche actions</span></th>
          </tr></thead>
          <tbody>
            {d.tranches.map((t, i) => {
              const st = trancheBdtState(draftState, d, i);
              return (
              <Fragment key={t.id}>
              <tr onClick={() => setSelected(i)} onDoubleClick={() => setExpanded(expanded === t.id ? null : t.id)} className={`cursor-pointer select-none border-b border-border/50 ${sel?.id === t.id ? 'bg-accent/40' : 'hover:bg-accent/20'}`}>
                <td style={frozenStyle(0)} className="tranche-frozen tranche-first"><span className="tranche-value">{t.label}</span><FieldStatusSummary state={st}/></td>
                {canEdit ? <>
                <td style={frozenStyle(1)} className="tranche-frozen" onClick={stop} onDoubleClick={stop}><Input aria-label={`Tranche ${t.label} Currency`} className="tranche-value h-8 w-full" value={t.currency} maxLength={3} onChange={e => upd(i, { currency: e.target.value.toUpperCase() })} /></td>
                <td style={frozenStyle(2)} className="tranche-frozen" onClick={stop} onDoubleClick={stop}><AmountUsdTooltip currency={t.currency} value={usd.perTranche[t.id]}><Input key={`${t.id}-${resetKey}`} aria-label={`Tranche ${t.label} Amount`} className="tranche-value h-8 w-full" defaultValue={t.amount ?? ''} onChange={e => upd(i, { amount: parseStructureAmount(e.target.value) })} /></AmountUsdTooltip></td>
                <td style={frozenStyle(3)} className="tranche-frozen" onClick={stop} onDoubleClick={stop}><RateTypeInput className="tranche-value w-full" label={`Tranche ${t.label} Rate type`} value={t.rateType} onChange={rateType => upd(i, { rateType })} /></td>
                <td style={frozenStyle(4)} className="tranche-frozen" onClick={stop} onDoubleClick={stop}><Input aria-label={`Tranche ${t.label} IPT/GX/Final`} className="tranche-value h-8 w-full" value={guidanceText(st.f)} disabled={!canEditGuidance} onChange={e => { const ed = editStructureGuidance(draftState, d, i, e.target.value); setD(ed.ws); setDraftState(ed.state); }} /></td>
                <td style={frozenStyle(5)} className={`tranche-frozen${edge(5)}`} onClick={stop} onDoubleClick={stop}><Input aria-label={`Tranche ${t.label} Tenor`} className="tranche-value h-8 w-full" value={t.tenor ?? ''} onChange={e => upd(i, { tenor: e.target.value })} /></td>
                </> : <>
                <td style={frozenStyle(1)} className="tranche-frozen"><span className="tranche-value">{t.currency || '—'}</span></td>
                <td style={frozenStyle(2)} className="tranche-frozen"><AmountUsdTooltip currency={t.currency} value={usd.perTranche[t.id]}><span className="tranche-value" tabIndex={0} aria-label={`Tranche ${t.label} Amount`}>{fmt(t.amount)}</span></AmountUsdTooltip></td>
                <td style={frozenStyle(3)} className="tranche-frozen"><span className="tranche-value">{TEMPLATE_LABELS[t.rateType]}</span></td>
                <td style={frozenStyle(4)} className="tranche-frozen"><span className="tranche-value" aria-label={`Tranche ${t.label} IPT/GX/Final`}>{guidanceText(st.f) || '—'}</span></td>
                <td style={frozenStyle(5)} className={`tranche-frozen${edge(5)}`}><span className="tranche-value">{t.tenor || '—'}</span></td>
                </>}
                {shownColumns.map((c, index) => {
                  const scrolling = index >= pinned.length;
                  const label = `Tranche ${t.label} ${c.label}${c.deal ? ', whole deal' : ''}`;
                  return (
                    <td key={c.p} onClick={stop} onDoubleClick={stop} style={scrolling ? undefined : frozenStyle(6 + index)}
                      onFocus={c.deal ? () => setDealFocus(c.p) : undefined} onBlur={c.deal ? () => setDealFocus(null) : undefined}
                      className={`${scrolling ? 'tranche-slot' : `tranche-frozen${edge(6 + index)}`}${c.deal && dealFocus === c.p ? ' tranche-deal-focus' : ''}`}>
                      <EntryGuard value={guard.report}>{c.p === BOOKRUNNERS_COLUMN
                        ? <BookrunnersCell label={label} state={draftState} editable={cellEditable(c)} onChange={setDraftState} />
                        : <TrancheColumnCell key={resetKey} column={c} label={label} value={cellValue(st, c.p)} applies={columnApplies(c.p, t.rateType)}
                          editable={cellEditable(c)} onChange={v => editColumn(i, c.p, v)} />}</EntryGuard>
                    </td>
                  );
                })}
                {!slot.length && <td />}
                <td aria-hidden="true" />
                <td className="tranche-add-column" />
                <td className="tranche-actions">
                  {canEdit && <Button size="icon" variant="ghost" className="h-9 w-9" aria-label={`Delete tranche ${t.label}`} disabled={d.tranches.length <= 1} onClick={e => { e.stopPropagation(); removeRow(i); }}><Trash2 className="h-3.5 w-3.5" /></Button>}
                  <Button size="icon" variant="ghost" className="h-9 w-9" aria-label={expanded === t.id ? `Collapse tranche ${t.label}` : `Expand tranche ${t.label}`} onClick={e => { e.stopPropagation(); setExpanded(expanded === t.id ? null : t.id); }}>
                    {expanded === t.id ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                  </Button>
                </td>
              </tr>
              {expanded === t.id && (
                <tr className="border-b border-border"><td colSpan={9 + shownColumns.length + (!slot.length ? 1 : 0)} className="bg-muted/20">
                  <TranchePanel key={t.id + (deal.updatedAt?.toString() ?? '')} tranche={t} isFirst={i === 0} issuer={dealBorrowerName(deal)} main={main} fieldMeta={bdt?.fieldMeta} canEdit={canEdit && !!bdt} canEditField={canEditField}
                    analytics={{ dealId: deal.id, base: trancheBdtState(savedState, ws, ws.tranches.findIndex(x => x.id === t.id)), ws, index: ws.tranches.findIndex(x => x.id === t.id) }}
                    onSave={s => saveTranche(t, i === 0, s)} onPopOut={() => setPopped(t.id)} />
                </td></tr>
              )}
              </Fragment>
              );
            })}
          </tbody>
          <tfoot><tr><th scope="row" style={frozenStyle(0)} className="tranche-frozen tranche-first">Total</th><td style={frozenStyle(1)} className="tranche-frozen" /><td style={frozenStyle(2)} className="tranche-frozen tranche-total" data-testid="currency-total">{Object.entries(ccyTotals).map(([c, v]) => `${c} ${fmt(v)}`).join(' · ')}</td>
            {[3, 4, 5].map(i => <td key={i} style={frozenStyle(i)} className={`tranche-frozen ${edge(i)}`} />)}
            {shownColumns.map((c, i) => <td key={c.p} style={i < pinned.length ? frozenStyle(6 + i) : undefined} className={i < pinned.length ? `tranche-frozen${edge(6 + i)}` : ''} />)}
            {!slot.length && <td />}<td aria-hidden="true" /><td className="tranche-add-column" /><td className="tranche-actions" />
          </tr></tfoot>
        </table>
        {canEdit && !viewport.compact && table.columns.length > 0 && <FreezeDivider left={BASE_WIDTH + pinned.length * fieldWidth} frozen={frozen} max={frozenMax} short={!!expanded}
          lastLabel={pinned[pinned.length - 1]?.label ?? 'Tenor'} getScroller={() => scrollRef.current} onPreview={setFreezePreview}
          onCommit={n => setD(cur => setFrozen(cur, n))} />}
        </div>
      </div>
      </div>
      <span className="sr-only" aria-live="polite" data-testid="current-field">{slotColumn ? `${slotColumn.label}, ${slotIndex + 1} of ${slot.length}` : 'No unpinned fields'}</span>
      {canEdit && (
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" variant="outline" className="border-dashed border-muted-foreground/50 text-[#F2C14E] bg-transparent" disabled={d.tranches.length >= 10} onClick={() => setD(cur => addTranche(cur))}><Plus className="h-3.5 w-3.5 mr-1" />Add tranche</Button>
          <div className="ml-auto flex items-center gap-2">
            {dirty && !autosave.automatic && <Button size="sm" variant="outline" onClick={discard}>Cancel</Button>}
            <SaveModeControl control={autosave} dirty={dirty} />
          </div>
        </div>
      )}

      {sel && <AnalyticsPanel dealId={deal.id} trancheKey={trancheKey(d, d.tranches.indexOf(sel))} label={sel.label} state={trancheBdtState(draftState, d, d.tranches.indexOf(sel))} profile={sel.analyticsProfile} canEdit={canEdit} onProfile={p => upd(d.tranches.indexOf(sel), { analyticsProfile: p })} onTerms={canEditCapital ? changes => editTerms(d.tranches.indexOf(sel), changes) : undefined} />}


      {popped && (() => { const i = ws.tranches.findIndex(x => x.id === popped); const t = ws.tranches[i]; if (!t) return null; return (
        <Dialog open onOpenChange={o => { if (!o) setPopped(null); }}>
          <DialogContent className="max-w-5xl max-h-[90vh] overflow-y-auto">
            <DialogHeader className="relative flex-row flex-wrap items-center gap-x-6 gap-y-2 space-y-0 pr-8 text-left">
              <DialogTitle>Tranche {t.label} term sheet</DialogTitle>
              <div className="pointer-events-none absolute left-1/2 -translate-x-1/2 text-2xl font-bold uppercase tracking-wide text-foreground">{dealBorrowerName(deal)}</div>
            </DialogHeader>
            <TranchePanel hideIssuer tranche={t} isFirst={i === 0} issuer={dealBorrowerName(deal)} main={main} fieldMeta={bdt?.fieldMeta} canEdit={canEdit && !!bdt} canEditField={canEditField} analytics={{ dealId: deal.id, base: trancheBdtState(savedState, ws, i), ws, index: i }} onSave={s => saveTranche(t, i === 0, s)} />
          </DialogContent>
        </Dialog>
      ); })()}

      {editing && <StructureDialog dealId={deal.id} ws={d} state={draftState} canEditGuidance={canEditGuidance} onClose={() => setEditing(false)} onSave={(n, s) => save(n, s, true)} />}
    </div>
    </fieldset>
    </DeferredEntryReview.Provider>
  );
}

function StructureDialog({ dealId, ws, state, canEditGuidance, onClose, onSave }: { dealId: string; ws: DealWorkspace; state: BdtState; canEditGuidance: boolean; onClose: () => void; onSave: (w: DealWorkspace, state: BdtState) => Promise<boolean> }) {
  const [draftState, setDraftState] = useState(state);
  const [d, setD] = useState<DealWorkspace>(() => {
    const draft = structuredClone(ws);
    const currencies = [...new Set(draft.tranches.map(t => t.currency).filter(Boolean))];
    if (draft.aggregateUsd === undefined && currencies.length === 1 && currencies[0] === 'USD') draft.aggregateUsd = draft.plannedTotals.USD ?? null;
    return draft;
  });
  const [aggregateText, setAggregateText] = useState(() => String(d.aggregateUsd ?? ''));
  const aggregateInvalid = checkAggregateAmount(aggregateText).kind === 'invalid';
  useEffect(() => { setMsgDraft(dealId, 'structure-dialog', talkDraft(state, ws, draftState, d)); }, [dealId, state, ws, draftState, d]);
  useEffect(() => () => setMsgDraft(dealId, 'structure-dialog', null), [dealId]);
  const ccys = [...new Set(d.tranches.map(t => t.currency).filter(Boolean))];
  const usd = usdEquivalent(d);
  const fingerprint = JSON.stringify([d, draftState, aggregateText]);
  const [savedFingerprint, setSavedFingerprint] = useState(fingerprint);
  const autosave = useDealAutoSave({ dealId, dirty: fingerprint !== savedFingerprint, fingerprint,
    canEdit: !aggregateInvalid, save: async () => { if (!await onSave(d, draftState)) return false; setSavedFingerprint(fingerprint); if (!autosave.automatic) onClose(); return true; } });

  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent className="max-w-5xl max-h-[85vh] overflow-y-auto">
        <fieldset disabled={autosave.saving} className="min-w-0 space-y-4">
        <DialogHeader className="sm:flex-row sm:items-center sm:justify-between gap-3 sm:space-y-0 pr-6">
          <DialogTitle>Deal structure</DialogTitle>
          <AggregateAmountField text={aggregateText} onChange={(text, result) => {
            setAggregateText(text);
            if (result.kind !== 'invalid') setD(cur => ({ ...cur, aggregateUsd: result.value }));
          }} />
        </DialogHeader>
        <div className="space-y-4 text-sm">
          <TrancheStructureEditor value={d} onChange={setD} guidance={{ value: i => guidanceText(trancheBdtState(draftState, d, i).f), canEdit: canEditGuidance, onChange: (i, value) => { const edited = editStructureGuidance(draftState, d, i, value); setD(edited.ws); setDraftState(edited.state); } }} />

          <div className="space-y-2 border-t border-border pt-3">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <div className="font-medium">Exchange rates (manual)</div>
              <span className="text-xs italic text-muted-foreground">Lock source: To be confirmed</span>
            </div>
            {ccys.every(c => c === 'USD') && <div className="text-xs text-muted-foreground">USD / USD: 1</div>}
            {ccys.map(c => (
              c !== 'USD' && <div key={c} className="flex flex-wrap items-center gap-2">
                {c !== 'USD' && (
                  <>
                    <span className="text-xs ml-2">USD per {c}</span>
                    <Input aria-label={`USD per ${c}`} className="h-8 w-24" defaultValue={d.fx[c]?.usdPerUnit ?? ''} onBlur={e => {
                      const v = parseFloat(e.target.value);
                      const fx = { ...d.fx };
                      if (Number.isFinite(v) && v > 0) fx[c] = { usdPerUnit: v, source: 'Entered by banker', asOf: new Date().toISOString(), locked: fx[c]?.locked };
                      else delete fx[c];
                      setD({ ...d, fx });
                    }} />
                    {d.fx[c] && <Button size="sm" variant="ghost" onClick={() => setD({ ...d, fx: { ...d.fx, [c]: { ...d.fx[c], locked: !d.fx[c].locked } } })}>{d.fx[c].locked ? 'Unlock' : 'Lock'}</Button>}
                    {d.fx[c] && <span className="text-xs text-muted-foreground">{d.fx[c].source} · {new Date(d.fx[c].asOf).toLocaleDateString()}</span>}
                  </>
                )}
              </div>
            ))}
            <div className="text-xs text-muted-foreground">
              Allocated tranches (USD equivalent, indicative): {usd.total != null ? fmt(usd.total) : '—'}
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <SaveModeControl control={autosave} dirty={fingerprint !== savedFingerprint} />
        </DialogFooter>
        </fieldset>
      </DialogContent>
    </Dialog>
  );
}
