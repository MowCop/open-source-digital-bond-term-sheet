import { FieldStatusProvider, FieldStatusSummary } from './FieldStatusContext';
import { DeferredEntryReview, useDealAutoSave } from '@/hooks/useDealAutoSave';
import SaveModeControl from './SaveModeControl';
import { useAnalyticsResult } from '@/hooks/useTrancheAnalytics';
import { analyticsOverlay, withCalculated } from '@/lib/analytics';
import { fieldRecord, transitionField, confirmExpected, withExpected, type FieldStatus } from '@/lib/fieldStatus';
import { useAuth } from '@/context/AuthContext';
import PartyProposalReview from '@/components/edgar/PartyProposalReview';
import { mergeParties, partyKey, type PartyRow } from '@/lib/taxonomy/partyReview';
import { ratingsLabel } from '@/lib/taxonomy/labels';
import { FRN_FIELDS } from '@/lib/conventionChecks';
import { EXTENDED_MATURITY_FIELD, SEGMENT_FIELD, showsExtendedMaturity } from '@/lib/issuerSegments';
import { REG_CAP_FIELDS, showsRegCapFields } from '@/lib/analytics/regulatoryCapital';
import { peekEdgarProposals, clearEdgarProposals, EDGAR_PROPOSALS_EVENT } from '@/lib/edgarHandoff';
import { useEdgarRecordsForDeal, storedFillProposals } from '@/lib/edgarStored';
/**
 * Digital Term Sheet — Fill tab.
 *
 * Built directly on the vendored ICMA BDT 2.0 core (src/lib/termsheet/), which
 * is never modified. Rules that hold here:
 *  • `bdtState` is authoritative. The flat deal columns are a derived cache
 *    written on save via `bdtToDealCache` and never edited directly.
 *  • The Priority Execution Layer selects FIELDS entries BY PATH. There is
 *    exactly one definition of every field.
 *  • Validation comes from `unifiedChecks` — one list, core checks first,
 *    VDR calendar/settlement/benchmark rules appended.
 *  • Fixed-rate single tranche only in this iteration.
 */
import { uploadDealDocument } from '@/lib/dealDocuments';
import { readDocumentTerms, documentProposals } from '@/lib/documentIntake';
import { useContext, useEffect, useImperativeHandle, useMemo, useRef, useState, type RefObject } from 'react';
import {
  Check, ChevronDown, ChevronRight,
  Plus, Save, Search, Trash2, X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import type { Deal } from '@/types/bond';
import { setMsgDraft, talkDraft } from '@/lib/msgDraft';
import { docxFileToHtml } from '@/lib/docxToHtml';
import { pdfFileToHtml } from '@/lib/pdfToHtml';
import { stripHtml } from '@/lib/htmlText';
import {
  FIELDS, SECTIONS, GROUPS, STAGES, filled, fieldError, refreshAuto,
  ingestBDT, ingestText,
} from '@/lib/termsheet/index.js';
import {
  bdtStageForDeal, bdtToDealCache, dealToBdtState, priorityFields, stageLabel,
  unifiedChecks, tallyChecks, type BdtState, type CheckItem,
} from '@/lib/bdt-bridge';
import LeiSuggest from './LeiSuggest';
import FigiSuggest from './FigiSuggest';
import { docTopics, proposalMatches, checkTarget, type CheckTarget } from '@/lib/checkActions';
import { EntryGuard, useEntryGuard } from './PricingEntryField';
import TermSheetField, { optionsFor, prettyEnum, type FieldDef } from './TermSheetField';

interface Props {
  deal: Deal;
  canEdit: boolean;
  canEditField?: (path: string) => boolean;
  onSave: (patch: Partial<Deal>) => void | Promise<void>;
  onStateChange?: (state: BdtState) => void;
  onDisplayedStage?: (stage: number) => void;
  onDirtyChange?: (dirty: boolean) => void;
  requestedStage?: number;
  requestedAt?: string;
}

interface Proposal {
  kind: 'field' | 'group';
  p?: string;
  g?: string;
  l: string;
  val: string;
  cur: string;
  src: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  payload?: any;
  rows?: PartyRow[];
  quotes?: Record<string, string>;
}

const clone = (s: BdtState): BdtState => JSON.parse(JSON.stringify(s));

interface StageSnap { version: number; stage: number; released_at: string; released_by_name: string | null; bdt_state_snapshot: BdtState }

export interface TermSheetFillHandle {
  /** Parse dropped/picked documents into proposed values; resolves with the count found. */
  ingestFiles: (files: FileList | File[] | null) => Promise<number>;
  /** Open the section holding a checker target and scroll/flash it. */
  focusTarget: (t: CheckTarget) => void;
  /** Apply a Deal Checker fix to the live (unsaved) state. */
  applyFix: (fn: (s: BdtState) => BdtState) => boolean;
  /** Accept pending proposals from the last dropped file that match the check; returns accepted labels. */
  fixFromDocument: (c: CheckItem) => string[];
}

export default function TermSheetFill({
  deal, canEdit: canEditProp, canEditField = () => true, onSave, onStateChange, onDisplayedStage, onDirtyChange, ingestRef, requestedStage, requestedAt,
}: Props & { ingestRef?: RefObject<TermSheetFillHandle> }) {
  const { authUser } = useAuth();
  const actor = authUser?.id ?? '';
  const [statusFilter,setStatusFilter] = useState<FieldStatus|'all'>('all');
  const [snaps, setSnaps] = useState<StageSnap[]>([]);
  const [viewStage, setViewStage] = useState<number | null>(null);
  const [snapsLoaded, setSnapsLoaded] = useState(false);
  const loadSnaps = async () => {
    const { data } = await supabase.from('deal_term_sheet_releases')
      .select('version,stage,released_at,released_by_name,bdt_state_snapshot')
      .eq('deal_id', deal.id).order('version', { ascending: false });
    setSnaps((data ?? []) as unknown as StageSnap[]);
    setSnapsLoaded(true);
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setViewStage(null); loadSnaps(); }, [deal.id]);
  useEffect(() => {
    if (!requestedStage || !snapsLoaded) return;
    setViewStage(requestedStage === dealToBdtState(deal).stage ? null : requestedStage);
    setOpen(o => ({ ...o, priority: true }));
  }, [requestedStage, requestedAt, snapsLoaded, deal.id]);
  // Latest snapshot saved while the deal was at (or before) the chosen stage.
  const viewSnap = viewStage == null ? null
    : snaps.find(s => s.stage === viewStage && (!requestedAt || new Date(s.released_at).getTime() <= new Date(requestedAt).getTime()))
      ?? snaps.find(s => s.stage === viewStage) ?? null;
  const canEdit = canEditProp && viewStage == null;
  // Analytics Service values sit beside empty fields (never in `f`); stage snapshots are shown as recorded.
  const analytics = useAnalyticsResult(deal.id);
  const wx = (s: BdtState) => withCalculated(withExpected(s, deal.tenor), analytics);
  const displayed = (s: BdtState) => (viewSnap ? withExpected(s, deal.tenor) : wx(s));
  const [liveState, setState] = useState<BdtState>(() => wx(dealToBdtState(deal)));
  const [dirty, setDirty] = useState(false);
  const [query, setQuery] = useState('');
  const [showOptional, setShowOptional] = useState(false);
  // Every section — Parties included — starts closed; a search opens what it matches.
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const prevDealId = useRef(deal.id);
  const reviewRef = useRef<HTMLDivElement>(null);
  const [scrollReview, setScrollReview] = useState(false);
  const loadEdgar = (got: Proposal[]) => {
    setProposals(list => [...list.filter(x => !got.some(g => (g.p ?? g.g) === (x.p ?? x.g))), ...got]);
    setOpen(o => ({ ...o, priority: true }));
    setScrollReview(true);
  };
  useEffect(() => {
    if (!scrollReview || !proposals.length) return;
    setScrollReview(false);
    reviewRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  }, [scrollReview, proposals.length]);

  // Term sheet steps with no matching deal stage (IPT, Allocated) can be chosen as the save step.
  const BETWEEN_STAGES = [2, 6];

  // Re-seed when the deal identity changes (never mid-edit). A stage saved as an
  // in-between step (IPT/Allocated) is kept; any other stale stored stage snaps back.
  useEffect(() => {
    setState(s => {
      const seeded = dealToBdtState(deal);
      const base = bdtStageForDeal(deal.stage);
      const ok = seeded.stage === base
        || (BETWEEN_STAGES.includes(seeded.stage) && seeded.stage === base + 1);
      return wx(ok ? seeded : { ...seeded, stage: base });
    });
    setDirty(false);
    // Clear proposals only when the deal actually changes, never on first mount (EDGAR handoff runs after this).
    if (prevDealId.current !== deal.id) setProposals([]);
    prevDealId.current = deal.id;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deal.id]);

  // EDGAR intake hands its proposals over through the tab session; they still need Accept and Save.
  useEffect(() => {
    const pull = () => {
      const got = peekEdgarProposals<Proposal>(deal.id);
      if (!got.length) return;
      loadEdgar(got);
      clearEdgarProposals(deal.id); // only after they are in state
      toast.success(`${got.length} EDGAR proposals to review`);
    };
    pull();
    const on = (e: Event) => { if ((e as CustomEvent).detail?.dealId === deal.id) pull(); };
    window.addEventListener(EDGAR_PROPOSALS_EVENT, on);
    return () => window.removeEventListener(EDGAR_PROPOSALS_EVENT, on);
  }, [deal.id]);

  // Durable path: re-derive proposals from the EDGAR record(s) linked to this deal.
  const { data: edgarRecords = [] } = useEdgarRecordsForDeal(deal.id);
  const storedEdgar = useMemo(() => edgarRecords.length ? storedFillProposals(edgarRecords, dealToBdtState(deal)) as Proposal[] : [], [edgarRecords, deal]);

  // The BDT stage follows the deal's lifecycle stage — but only when the deal's
  // stage actually changes. Without the ref guard this effect also runs on mount
  // and wipes a saved in-between step (IPT/Allocated) on every tab remount.
  const prevDealStage = useRef(deal.stage);
  useEffect(() => {
    if (prevDealStage.current === deal.stage) return;
    prevDealStage.current = deal.stage;
    setState(s => (s.stage === bdtStageForDeal(deal.stage) ? s : { ...s, stage: bdtStageForDeal(deal.stage) }));
  }, [deal.stage]);

  const state: BdtState = viewSnap ? { ...viewSnap.bdt_state_snapshot, stage: viewStage as number } : liveState;
  const liveStage = liveState.stage;
  const baseStage = bdtStageForDeal(deal.stage);
  const canPickStep = (n: number) => canEditProp && canEditField('stage') && n === baseStage + 1 && BETWEEN_STAGES.includes(n);
  const pickStep = (n: number) => { setViewStage(null); setState(st => ({ ...st, stage: n })); setDirty(true); };
  const stageIdx = state.stage;
  const checkItems: CheckItem[] = useMemo(() => {
    try { return unifiedChecks(state); } catch { return []; }
  }, [state]);
  const tally = useMemo(() => tallyChecks(checkItems), [checkItems]);

  useEffect(() => {
    onStateChange?.(liveState);
  }, [liveState, onStateChange]);
  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);
  // Typed IPT / guidance shows in the live Message straight away; nothing is saved here.
  useEffect(() => { setMsgDraft(deal.id, 'fill', dirty && viewStage == null ? talkDraft(dealToBdtState(deal), null, liveState, null) : null); }, [deal, dirty, viewStage, liveState]);
  useEffect(() => () => setMsgDraft(deal.id, 'fill', null), [deal.id]);
  // External human approvals update the saved BDT record. Never replace an unsaved draft.
  useEffect(() => {
    if (!dirty) setState(wx(dealToBdtState(deal)));
  }, [deal.bdtState]);
  useEffect(() => { onDisplayedStage?.(state.stage); }, [state.stage, onDisplayedStage]);

  const requiredNow = useMemo(
    () => FIELDS.filter((f: FieldDef) => f.req && f.req <= stageIdx),
    [stageIdx],
  );
  const requiredDone = requiredNow.filter((f: FieldDef) => filled(state, f)).length;
  const pct = requiredNow.length ? Math.round((requiredDone / requiredNow.length) * 100) : 100;

  // ── mutation helpers ────────────────────────────────────────────────────────

  const guard = useEntryGuard();
  const setField = (p: string, v: string) => {
    if (!canEdit || !canEditField(p)) return;
    setState(s => {
      const next = clone(s);
      const changed = transitionField(next,p,v,actor);
      next.f = changed.f; next.fieldMeta = changed.fieldMeta;
      refreshAuto(next);
      return next;
    });
    setDirty(true);
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const mutateGroup = (g: string, fn: (rows: any[]) => any[]) => {
    if (!canEdit || !canEditField(`group:${g}`)) return;
    setState(s => {
      const next = clone(s);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (next as any)[g] = fn(((next as any)[g] ?? []) as any[]);
      next.fieldMeta={...next.fieldMeta,[`group:${g}`]:{status:(next as any)[g].length?'set':'open',source:'Manual',by:actor,at:new Date().toISOString()}};
      refreshAuto(next);
      return next;
    });
    setDirty(true);
  };

  const valueOf = (p: string) => state.f?.[p] ?? '';
  const inlineIssue = (p: string) => checkItems.filter(c => c.l !== 'pass' && checkTarget(c)?.kind === 'field' && (checkTarget(c) as { path?: string }).path === p).map(c => c.d || c.t).join(' · ') || null;
  const isRequired = (fd: FieldDef) => !!fd.req && fd.req <= stageIdx;
  const proposedPaths = useMemo(() => new Set(proposals.filter(p => p.p).map(p => p.p as string)), [proposals]);

  // ── assisted fill ───────────────────────────────────────────────────────────

  async function handleFiles(files: FileList | File[] | null): Promise<number> {
    if (!files?.length) return 0;
    if (!canEdit) {
      toast.info('Return to the current stage before adding documents');
      return 0;
    }
    const list = Array.from(files);
    // Demo replay texts (marked by DemoDealPanel) are parsed for proposals but never stored.
    const storable = list.filter(f => !(f as File & { skipStore?: boolean }).skipStore);
    // Store every file first, so a document that cannot be read is still kept with the deal.
    const links = await Promise.all(storable.map(file => uploadDealDocument(deal.id, file).catch(e => {
      toast.error(`${file.name} could not be saved: ${(e as Error).message}`);
      return null;
    })));
    const stored = links.filter(Boolean).length;
    if (stored) toast.success(`${stored} document${stored > 1 ? 's' : ''} saved to this deal`);

    const found: Proposal[] = [];
    for (const file of list) {
      try {
        const name = file.name.toLowerCase();
        if (name.endsWith('.xml')) {
          const out = ingestBDT(state, await file.text(), file.name);
          if (Array.isArray(out)) found.push(...(out as Proposal[]));
          continue;
        }
        let text = '';
        let terms: Record<string, unknown> = {};
        if ((file as File & { skipStore?: boolean }).skipStore) text = await file.text();
        else {
          try {
            const extracted = await readDocumentTerms(file);
            text = extracted.text; terms = extracted.keyTerms;
          } catch {
            // AI failure must not stop the existing offline document parser.
            if (name.endsWith('.pdf')) text = (await pdfFileToHtml(file)).text;
            else if (name.endsWith('.docx')) text = (await docxFileToHtml(file)).text;
            else if (/\.html?$/.test(name)) text = stripHtml(await file.text());
            else text = await file.text();
            toast.info(`AI terms unavailable for ${file.name}; using the document reader`);
          }
        }
        const out = documentProposals(state, text.slice(0, 150000), terms, file.name);
        if (Array.isArray(out)) found.push(...(out as Proposal[]));
      } catch (err) {
        toast.error(`Could not read ${file.name}: ${(err as Error).message}`);
      }
    }
    // Stored files are cited in the Documentation list straight away (user still presses Save).
    const added = storable
      .map((file, i) => ({ file, link: links[i] }))
      .filter(({ link }) => link)
      .map(({ file, link }) => ({ DocumentName: file.name, DocumentDate: new Date().toISOString().slice(0, 10), DocumentLink: link as string, DocumentVersion: '' }));
    if (added.length) {
      setState(s => {
        const cur = ((s as unknown as { docs?: Record<string, string>[] }).docs ?? []);
        const fresh = added.filter(a => !cur.some(d => d.DocumentName === a.DocumentName));
        if (!fresh.length) return s;
        const next = clone(s) as BdtState;
        (next as unknown as { docs: Record<string, string>[] }).docs = [...cur, ...fresh];
        refreshAuto(next);
        return next;
      });
      setDirty(true);
    }
    setProposals(found);
    if (found.length) setOpen(o => ({ ...o, priority: true }));
    if (found.length) toast.success(`${found.length} proposals to review`);
    else toast.info('Nothing recognisable found in that document');
    return found.length;
  }

  // The drop panel sits in the deal header above the tabs, so ingest is exposed from here.
  // A plain prop (not forwardRef) keeps this a function component, so hot reloads reuse the
  // same fiber type instead of blanking the screen with "Component is not a function".
  const ownRef = useRef<TermSheetFillHandle>(null);
  const focusTarget = (t: CheckTarget) => {
    setViewStage(null);
    setQuery('');
    setShowOptional(true);
    setOpen(o => ({ ...o, priority: false, [t.sec]: true }));
    const elId = t.kind === 'field' ? `f-${t.path}` : `g-${t.g}`;
    let tries = 0;
    const go = () => {
      const el = document.getElementById(elId);
      if (!el) { if (tries++ < 10) setTimeout(go, 80); return; }
      const box = (t.kind === 'field' ? el.parentElement : el) as HTMLElement;
      box.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (t.kind === 'field') (el as HTMLElement).focus({ preventScroll: true });
      box.classList.add('ring-2', 'ring-amber-500', 'rounded-md');
      setTimeout(() => box.classList.remove('ring-2', 'ring-amber-500', 'rounded-md'), 2200);
    };
    setTimeout(go, 50);
  };
  const applyFix = (fn: (s: BdtState) => BdtState) => {
    if (!canEdit || viewStage != null) return false;
    const fixed = clone(fn(clone(state)));
    if (Object.keys(fixed.f).some(p => fixed.f[p] !== state.f[p] && !canEditField(p))) return false;
    setState(s => { const next = clone(fn(clone(s))); refreshAuto(next); return next; });
    setDirty(true);
    return true;
  };
  const fixFromDocument = (c: CheckItem): string[] => {
    if (!canEdit || viewStage != null) return [];
    const topics = docTopics(c);
    const picked = proposals.filter(pr => canEditField(pr.p ?? `group:${pr.g}`) && topics.some(t => proposalMatches(t, pr)));
    if (!picked.length) return [];
    setState(s => {
      const next = clone(s);
      for (const pr of picked) {
        if (pr.kind === 'group' && pr.g) (next as unknown as Record<string, unknown>)[pr.g] = pr.rows ? mergeParties(((next as unknown as Record<string, unknown>)[pr.g] ?? []) as PartyRow[], pr.rows) : pr.payload ?? [];
        else if (pr.p) { const changed=transitionField(next,pr.p,pr.val,actor,`Document: ${pr.src}`); next.f=changed.f;next.fieldMeta=changed.fieldMeta; }
      }
      refreshAuto(next);
      return next;
    });
    setDirty(true);
    setProposals(list => list.filter(pr => !picked.includes(pr)));
    return picked.map(pr => `${pr.l}: ${pr.val}`);
  };
  useImperativeHandle(ingestRef || ownRef, () => ({ ingestFiles: handleFiles, focusTarget, applyFix, fixFromDocument }));

  const acceptProposal = (i: number) => {
    const pr = proposals[i];
    if (!pr) return;
    if (pr.kind === 'group' && pr.g) mutateGroup(pr.g, cur => pr.rows ? mergeParties(cur, pr.rows) : pr.payload ?? []);
    else if (pr.p) { setState(s=>transitionField(s,pr.p as string,pr.val,actor,`Document: ${pr.src}`)); setDirty(true); }
    setProposals(list => list.filter((_, n) => n !== i));
  };
  /** Party rows: accept merges only those rows into @parties (one row per party, roles combined); nothing is saved until Save. */
  const resolvePartyRows = (i: number, picked: PartyRow[], accept: boolean) => {
    const pr = proposals[i];
    if (!pr?.rows) return;
    if (accept) mutateGroup('parties', cur => mergeParties(cur, picked));
    const keys = new Set(picked.map(partyKey));
    const rest = pr.rows.filter(r => !keys.has(partyKey(r)));
    setProposals(list => rest.length ? list.map((x, n) => n === i ? { ...x, rows: rest } : x) : list.filter((_, n) => n !== i));
  };
  const ignoreProposal = (i: number) => setProposals(list => list.filter((_, n) => n !== i));
  const acceptAll = () => {
    setState(s => {
      const next = clone(s);
      for (const pr of proposals) {
        if (!canEditField(pr.p ?? `group:${pr.g}`)) continue;
        if (pr.kind === 'group' && pr.g) (next as unknown as Record<string, unknown>)[pr.g] = pr.rows ? mergeParties(((next as unknown as Record<string, unknown>)[pr.g] ?? []) as PartyRow[], pr.rows) : pr.payload ?? [];
        else if (pr.p) { const changed=transitionField(next,pr.p,pr.val,actor,`Document: ${pr.src}`); next.f=changed.f;next.fieldMeta=changed.fieldMeta; }
      }
      refreshAuto(next);
      return next;
    });
    setDirty(true);
    setProposals([]);
  };

  // ── save ────────────────────────────────────────────────────────────────────

  const save = async () => {
    if (guard.blocked || !canEdit) return false;
    const next = clone(wx(state));
    refreshAuto(next);
    try { await onSave({ ...bdtToDealCache(next), bdtState: next }); }
    catch(e) { toast.error(`Could not save DTS: ${(e as Error).message}`); return false; }
    setState(next);
    // Immutable per-stage history row, so earlier stages can be revisited.
    (async () => {
      const { data: u } = await supabase.auth.getUser();
      const version = (snaps[0]?.version ?? 0) + 1;
      const { error } = await supabase.from('deal_term_sheet_releases').insert({
        deal_id: deal.id, version, stage: next.stage,
        stage_label: stageLabel(next.stage),
        bdt_state_snapshot: next as never, diff_summary: {} as never,
        checks_summary: tally as never, released_by: u.user?.id ?? null,
        released_by_name: u.user?.email ?? null,
      });
      if (!error) loadSnaps();
    })();
    setDirty(false);
    if (!autosave.automatic) toast.success('Digital Term Sheet saved');
    return true;
  };
  const autosave = useDealAutoSave({ dealId: deal.id, dirty, fingerprint: JSON.stringify(liveState),
    canEdit: canEdit && !guard.blocked, save });

  // ── field filtering ─────────────────────────────────────────────────────────

  const q = query.trim().toLowerCase();
  const matches = (fd: FieldDef) => (statusFilter === 'all' || fieldRecord(state,fd.p).status === statusFilter) && (!q || fd.l.toLowerCase().includes(q) || fd.p.toLowerCase().includes(q));

  const sectionFields = (secId: string) => {
    const all = FIELDS.filter((f: FieldDef) => f.sec === secId && f.t !== 'group' && matches(f));
    if (showOptional || q || statusFilter !== 'all') return { shown: all, hidden: 0 };
    const shown = all.filter((f: FieldDef) => isRequired(f) || filled(state, f) || proposedPaths.has(f.p));
    return { shown, hidden: all.length - shown.length };
  };
  const sectionGroups = (secId: string) =>
    FIELDS.filter((f: FieldDef) => f.sec === secId && f.t === 'group' && matches(f));

  const priority = useMemo(() => priorityFields().filter(matches), [q,statusFilter,state]);
  // Collapsed unless the user opened it, or a search is narrowing the form.
  const priOpen = open.priority ?? (!!q || statusFilter!=='all');
  const priMissing = priority.filter((f: FieldDef) => isRequired(f) && !filled(state, f)).length;


  // ── render ──────────────────────────────────────────────────────────────────

  return (
    <FieldStatusProvider state={displayed(state)} analytics={viewSnap ? undefined : analyticsOverlay(state, analytics)} confirm={p => { if (!canEdit || !canEditField(p)) return; setState(s=>confirmExpected(wx(s),p,actor)); setDirty(true); }}>
    <DeferredEntryReview.Provider value={true}>
    <EntryGuard value={guard.report}>
    <fieldset disabled={autosave.saving} className="min-w-0">
    <div className="space-y-5">
      {requestedStage && snapsLoaded && viewStage !== null && !viewSnap && (
        <p role="status" className="text-xs text-primary">No saved record for {stageLabel(requestedStage)}. Showing current terms; no historical values have been created.</p>
      )}
      {/* Sticky: masthead and search stay locked while fields scroll */}
      <div className="sticky top-0 z-20 -mx-1 space-y-3 bg-background/95 px-1 pb-2 pt-1 backdrop-blur supports-[backdrop-filter]:bg-background/80">
      {/* Masthead: stage rail, readiness, checks */}
      <div className="rounded-lg border border-border/70 bg-card/60 p-4 space-y-4">
        <div className="flex flex-wrap items-center gap-1.5">
          {STAGES.map((s: { k: string; t: string }, i: number) => {
            const n = i + 1;
            const active = n === stageIdx;
            const done = n < liveStage;
            const hasSnap = snaps.some(x => x.stage === n);
            const clickable = n === liveStage || (n < liveStage && hasSnap) || canPickStep(n) || (n === baseStage && liveStage !== baseStage);
            return (
              <div key={s.k} className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={!clickable}
                  onClick={() => { if (canPickStep(n) && liveStage !== n) pickStep(n); else if (n === baseStage && liveStage !== baseStage && viewStage == null) pickStep(n); else setViewStage(n === liveStage ? null : n); }}
                  title={canPickStep(n) && liveStage !== n ? `Save this update as ${stageLabel(n)}` : clickable ? (n === liveStage ? 'Current stage' : `View what was entered at ${stageLabel(n)}`) : n < liveStage ? 'No saved record for this stage' : undefined}
                  className={[
                    'text-[11px] px-2 py-1 rounded-md border whitespace-nowrap transition-colors',
                    active
                      ? 'border-primary text-primary bg-primary/10 font-medium'
                      : done
                        ? 'border-border/60 text-muted-foreground'
                        : 'border-border/40 text-muted-foreground/50',
                    clickable && !active ? 'hover:border-primary/60 hover:text-foreground cursor-pointer' : '',
                    n === liveStage && !active ? 'ring-1 ring-primary/40' : '',
                    !clickable ? 'cursor-default' : '',
                  ].join(' ')}
                >
                  {n}. {stageLabel(n)}
                </button>
                {i < STAGES.length - 1 && <ChevronRight className="h-3 w-3 text-muted-foreground/30" />}
              </div>
            );
          })}
        </div>

        {!viewSnap && liveStage !== baseStage && (
          <div className="rounded-md border border-primary/40 px-3 py-1.5 text-xs text-primary">
            Saving as: {stageLabel(liveStage)}. The deal's own stage stays the same.
          </div>
        )}
        {viewSnap && (
          <div className="flex flex-wrap items-center gap-2 rounded-md border border-primary/40 bg-primary/10 px-3 py-2 text-xs">
            <span className="font-medium text-primary">Viewing {stageLabel(viewStage as number)} (read-only)</span>
            <span className="text-muted-foreground">saved {new Date(viewSnap.released_at).toUTCString().slice(5, 22)} UTC{viewSnap.released_by_name ? ` by ${viewSnap.released_by_name}` : ''}</span>
            <Button size="sm" variant="outline" className="ml-auto h-7" onClick={() => setViewStage(null)}>Back to current</Button>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-end gap-4">
          {canEdit && (
            <SaveModeControl control={autosave} dirty={dirty} />
          )}
        </div>

      </div>


      <FieldStatusSummary state={displayed(state)} paths={FIELDS.filter((fd:FieldDef)=>fd.t!=='group').map((fd:FieldDef)=>fd.p)} filter={statusFilter} onFilter={setStatusFilter} />
      {/* Search + optional toggle */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search all term sheet fields..."
            aria-label="Search term sheet fields"
            className="h-9 pl-8 text-sm"
          />
        </div>
        <Button size="sm" variant={showOptional ? 'secondary' : 'outline'} onClick={() => setShowOptional(v => !v)}>
          {showOptional ? 'Required at this stage only' : 'Show every field'}
        </Button>
      </div>

      </div>

      {/* Proposal review — nothing is applied without acceptance */}
      {storedEdgar.length > 0 && proposals.length === 0 && canEdit && (
        <Button size="sm" variant="outline" onClick={() => loadEdgar(storedEdgar)}>Review EDGAR proposals ({storedEdgar.length})</Button>
      )}
      {proposals.length > 0 && (
        <div ref={reviewRef} data-testid="proposal-review" className="rounded-lg border border-primary/40 bg-primary/5 p-4 space-y-3 scroll-mt-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-medium">{proposals.length} proposed values</h3>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={acceptAll}>Accept all</Button>
              <Button size="sm" variant="ghost" onClick={() => setProposals([])}>Ignore all</Button>
            </div>
          </div>
          <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
            {proposals.map((pr, i) => pr.g === 'parties' && pr.rows ? (
              <div key={`parties-${i}`} className="rounded-md border border-border/50 bg-background/60 px-3 py-2 space-y-1">
                <div className="text-[10px] text-muted-foreground/70 truncate">{pr.src}</div>
                <PartyProposalReview rows={pr.rows} quotes={pr.quotes} onAccept={rows => resolvePartyRows(i, rows, true)} onIgnore={rows => resolvePartyRows(i, rows, false)} />
              </div>
            ) : (
              <div key={`${pr.p ?? pr.g}-${i}`} className="flex items-center gap-3 rounded-md border border-border/50 bg-background/60 px-3 py-2">
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-medium truncate">{pr.l}</div>
                  <div className="text-[11px] text-muted-foreground truncate">
                    <span className="line-through opacity-60">{pr.cur || 'empty'}</span>
                    <span className="mx-1.5">→</span>
                    <span className="font-bold text-foreground">{pr.g === 'ratings' && Array.isArray(pr.payload) ? ratingsLabel(pr.payload) : pr.val}</span>
                  </div>
                </div>
                <span className="text-[10px] text-muted-foreground/60 truncate max-w-[120px]">{pr.src}</span>
                <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => acceptProposal(i)} title="Accept">
                  <Check className="h-4 w-4 text-emerald-500" />
                </Button>
                <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => ignoreProposal(i)} title="Ignore">
                  <X className="h-4 w-4 text-muted-foreground" />
                </Button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Priority Execution Layer — FIELDS entries selected by path. Collapsed by
          default, like every other section; a search opens it automatically. */}
      {priority.length > 0 && (
        <section className="rounded-lg border border-border/60 bg-card/40">
          <button
            type="button"
            onClick={() => setOpen(o => ({ ...o, priority: !priOpen }))}
            className="w-full flex items-center gap-2 px-4 py-3 text-left"
          >
            {priOpen ? <ChevronDown className="h-4 w-4 text-muted-foreground" /> : <ChevronRight className="h-4 w-4 text-muted-foreground" />}
            <span className="text-sm font-medium flex-1">Execution essentials</span>
            {priMissing > 0 && (
              <Badge variant="outline" className="border-destructive/50 text-destructive text-[10px]">
                {priMissing} missing
              </Badge>
            )}
            <span className="text-[11px] text-muted-foreground/60">{priority.length + 1}</span>
          </button>
          {priOpen && (
            <div className="px-4 pb-4 space-y-4">
              <p className="text-[11px] leading-snug text-muted-foreground/70">
                The fields a syndicate desk touches on almost every deal. Each one is the same entry as in its full section below.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-3">
                {priority.map((fd: FieldDef) => (
                  <TermSheetField
                    key={`pri-${fd.p}`}
                    fd={fd}
                    value={valueOf(fd.p)}
                    required={isRequired(fd)}
                    proposed={proposedPaths.has(fd.p)}
                    invalid={fieldError(state, fd) || inlineIssue(fd.p)}
                    disabled={!canEdit || !canEditField(fd.p)}
                    onChange={v => setField(fd.p, v)}
                  />
                ))}
              </div>
              <div className="pt-3 border-t border-border/50">
                <GroupEditor
                  g="parties"
                  rows={state.parties ?? []}
                  canEdit={canEdit && canEditField('group:parties')}
                  onChange={fn => mutateGroup('parties', fn)}
                />
              </div>
            </div>
          )}
        </section>
      )}

      {/* Full BDT sections */}
      <div className="space-y-2">
        {SECTIONS.map((sec: { id: string; t: string; n: string }) => {
          const { shown, hidden } = sectionFields(sec.id);
          const groups = sectionGroups(sec.id);
          if (!shown.length && !groups.length) return null;
          const isOpen = open[sec.id] ?? (!!q || statusFilter !== 'all');
          const missing = shown.filter((f: FieldDef) => isRequired(f) && !filled(state, f)).length;
          return (
            <section key={sec.id} className="rounded-lg border border-border/60 bg-card/40">
              <button
                type="button"
                onClick={() => setOpen(o => ({ ...o, [sec.id]: !isOpen }))}
                className="w-full flex items-center gap-2 px-4 py-3 text-left"
              >
                {isOpen ? <ChevronDown className="h-4 w-4 text-muted-foreground" /> : <ChevronRight className="h-4 w-4 text-muted-foreground" />}
                <span className="text-sm font-medium flex-1">{sec.t}</span>
                {missing > 0 && (
                  <Badge variant="outline" className="border-destructive/50 text-destructive text-[10px]">
                    {missing} missing
                  </Badge>
                )}
                <span className="text-[11px] text-muted-foreground/60">{shown.length + groups.length}</span>
              </button>
              {isOpen && (
                <div className="px-4 pb-4 space-y-4">
                  <p className="text-[11px] leading-snug text-muted-foreground/70">{sec.n}</p>
                  {(shown.length > 0 || sec.id === SEGMENT_FIELD.sec) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-3">
                      {shown.map((fd: FieldDef) => (
                        <TermSheetField
                          key={fd.p}
                          fd={fd}
                          value={valueOf(fd.p)}
                          required={isRequired(fd)}
                          proposed={proposedPaths.has(fd.p)}
                          invalid={fieldError(state, fd) || inlineIssue(fd.p)}
                          disabled={!canEdit || !canEditField(fd.p)}
                          onChange={v => setField(fd.p, v)}
                        />
                      ))}
                      {[...(sec.id === SEGMENT_FIELD.sec ? [SEGMENT_FIELD] : []), ...(sec.id === EXTENDED_MATURITY_FIELD.sec && showsExtendedMaturity(state.f ?? {}) ? [EXTENDED_MATURITY_FIELD] : []), ...(showsRegCapFields(state) ? REG_CAP_FIELDS.filter(fd => fd.sec === sec.id) : [])].map(fd => (
                        <TermSheetField
                          key={fd.p}
                          fd={fd as unknown as FieldDef}
                          value={valueOf(fd.p)}
                          required={false}
                          proposed={proposedPaths.has(fd.p)}
                          invalid={null}
                          disabled={!canEdit || !canEditField(fd.p)}
                          onChange={v => setField(fd.p, v)}
                        />
                      ))}
                      {sec.id === 'interest' && state.f?.['IssuanceDataGroup/Product/InterestPayment/InterestType'] === 'FLOATING' && FRN_FIELDS.map(fd => (
                        <TermSheetField
                          key={fd.p}
                          fd={fd as unknown as FieldDef}
                          value={valueOf(fd.p)}
                          required={false}
                          proposed={false}
                          invalid={null}
                          disabled={!canEdit || !canEditField(fd.p)}
                          onChange={v => setField(fd.p, v)}
                        />
                      ))}
                    </div>
                  )}
                  {groups.map((fd: FieldDef) => (
                    <div key={fd.p} id={`g-${fd.g}`} className="scroll-mt-24 transition-shadow">
                    <GroupEditor
                      g={fd.g}
                      // eslint-disable-next-line @typescript-eslint/no-explicit-any
                      rows={((state as any)[fd.g] ?? []) as any[]}
                      canEdit={canEdit && canEditField(`group:${fd.g}`)}
                      onChange={fn => mutateGroup(fd.g, fn)}
                    />
                    </div>
                  ))}
                  {hidden > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowOptional(true)}
                      className="text-[11px] text-primary hover:underline"
                    >
                      Show {hidden} optional field{hidden === 1 ? '' : 's'}
                    </button>
                  )}
                </div>
              )}
            </section>
          );
        })}
      </div>

    </div>
    </fieldset>
    </EntryGuard>
    </DeferredEntryReview.Provider>
    </FieldStatusProvider>
  );
}

// ─── Repeating group editor (parties, identifiers, ratings, documents, contacts) ──

interface GroupProps {
  g: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  rows: any[];
  canEdit: boolean;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onChange: (fn: (rows: any[]) => any[]) => void;
}

function GroupEditor({ g, rows, canEdit, onChange }: GroupProps) {
  const deferred = useContext(DeferredEntryReview);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const def = (GROUPS as any)[g];
  if (!def) return null;

  const setCell = (i: number, key: string, v: unknown) => {
    if(!deferred && rows[i]?.[key] && rows[i][key] !== v && !window.confirm(`Change confirmed ${key}? This change will be logged when saved.`))return;
    onChange(list => list.map((r, n) => (n === i ? { ...r, [key]: v } : r)));
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <h4 className="text-xs font-medium text-muted-foreground">{def.t} list</h4>
        {canEdit && (
          <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => onChange(list => [...list, def.init()])}>
            <Plus className="h-3 w-3 mr-1" /> Add {def.t.toLowerCase()}
          </Button>
        )}
      </div>
      {rows.length === 0 && <p className="text-[11px] text-muted-foreground/60">None recorded.</p>}
      <div className="space-y-2">
        {rows.map((row, i) => (
          <div key={i} className="rounded-md border border-border/50 bg-background/40 p-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-3 gap-y-2">
              {def.fields.map(([key, label, type, enumKey]: [string, string, string, string?]) => {
                if (type === 'roles') {
                  return (
                    <div key={key} className="space-y-1.5 sm:col-span-2 lg:col-span-3">
                      <span className="text-xs font-medium text-muted-foreground">{label}</span>
                      <div className="flex flex-wrap gap-1.5">
                        {(row.Roles ?? []).map((r: string, ri: number) => (
                          <Badge key={ri} variant="secondary" className="text-[10px] gap-1">
                            {prettyEnum(r)}
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => setCell(i, 'Roles', (row.Roles ?? []).filter((_: string, n: number) => n !== ri))}
                              >
                                <X className="h-3 w-3" />
                              </button>
                            )}
                          </Badge>
                        ))}
                        {canEdit && (
                          <Select
                            value=""
                            onValueChange={v => setCell(i, 'Roles', Array.from(new Set([...(row.Roles ?? []), v])))}
                          >
                            <SelectTrigger className="h-6 w-[150px] text-[11px]">
                              <SelectValue placeholder="Add role" />
                            </SelectTrigger>
                            <SelectContent className="max-h-72">
                              {optionsFor({ e: 'PartyRoleType' }).map(o => (
                                <SelectItem key={o} value={o}>{prettyEnum(o)}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        )}
                      </div>
                    </div>
                  );
                }
                if (type === 'ratings') {
                  const ratings = row.Ratings ?? [];
                  return (
                    <div key={key} className="space-y-1.5 sm:col-span-2 lg:col-span-3">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-medium text-muted-foreground">{label}</span>
                        {canEdit && (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-6 text-[11px]"
                            onClick={() => setCell(i, 'Ratings', [...ratings, { RatingAgency: '', RatingValue: '', RatingOutlook: '' }])}
                          >
                            <Plus className="h-3 w-3 mr-1" /> Add
                          </Button>
                        )}
                      </div>
                      {ratings.map((rt: Record<string, string>, rj: number) => (
                        <div key={rj} className="flex gap-2">
                          <Select
                            value={rt.RatingAgency || undefined}
                            disabled={!canEdit}
                            onValueChange={v => setCell(i, 'Ratings', ratings.map((x: Record<string, string>, n: number) => (n === rj ? { ...x, RatingAgency: v } : x)))}
                          >
                            <SelectTrigger className="h-8 w-32 text-xs"><SelectValue placeholder="Agency" /></SelectTrigger>
                            <SelectContent>
                              {optionsFor({ e: 'RatingAgency' }).map(o => <SelectItem key={o} value={o}>{prettyEnum(o)}</SelectItem>)}
                            </SelectContent>
                          </Select>
                          <Input
                            className="h-8 w-24 text-xs"
                            placeholder="Rating"
                            value={rt.RatingValue ?? ''}
                            disabled={!canEdit}
                            onChange={e => setCell(i, 'Ratings', ratings.map((x: Record<string, string>, n: number) => (n === rj ? { ...x, RatingValue: e.target.value } : x)))}
                          />
                          <Select
                            value={rt.RatingOutlook || undefined}
                            disabled={!canEdit}
                            onValueChange={v => setCell(i, 'Ratings', ratings.map((x: Record<string, string>, n: number) => (n === rj ? { ...x, RatingOutlook: v } : x)))}
                          >
                            <SelectTrigger className="h-8 w-32 text-xs"><SelectValue placeholder="Outlook" /></SelectTrigger>
                            <SelectContent>
                              {optionsFor({ e: 'RatingOutlook' }).map(o => <SelectItem key={o} value={o}>{prettyEnum(o)}</SelectItem>)}
                            </SelectContent>
                          </Select>
                          {canEdit && (
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-8 w-8"
                              onClick={() => setCell(i, 'Ratings', ratings.filter((_: unknown, n: number) => n !== rj))}
                            >
                              <Trash2 className="h-3.5 w-3.5 text-muted-foreground" />
                            </Button>
                          )}
                        </div>
                      ))}
                    </div>
                  );
                }
                const field = (
                  <TermSheetField
                    key={key}
                    fd={{ p: `${g}.${i}.${key}`, l: label, t: type === 'sel' ? 'sel' : type, e: enumKey }}
                    value={row[key] ?? ''}
                    disabled={!canEdit}
                    invalid={null}
                    onChange={v => setCell(i, key, v)}
                  />
                );
                if (g === 'parties' && key === 'LEIIdentifier') {
                  return [
                    field,
                    <LeiSuggest
                      key={`${key}-suggest`}
                      name={row.PartyName ?? ''}
                      lei={row.LEIIdentifier ?? ''}
                      canEdit={canEdit}
                      onUse={v => setCell(i, 'LEIIdentifier', v)}
                    />,
                  ];
                }
                return field;
              })}
            </div>
            {canEdit && (
              <div className="flex justify-end mt-2">
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 text-xs text-muted-foreground"
                  onClick={() => onChange(list => list.filter((_, n) => n !== i))}
                >
                  <Trash2 className="h-3.5 w-3.5 mr-1" /> Remove
                </Button>
              </div>
            )}
          </div>
        ))}
      </div>
      {g === 'ids' && (
        <FigiSuggest rows={rows} canEdit={canEdit} onAdd={v => onChange(list => [...list, { Type: 'FIGI', Value: v }])} />
      )}
    </div>
  );
}

