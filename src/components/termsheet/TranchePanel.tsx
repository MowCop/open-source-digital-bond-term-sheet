import { useAuth } from '@/context/AuthContext';
import { FieldStatusProvider, FieldStatusSummary, FieldStatusMark } from './FieldStatusContext';
import { confirmExpected, fieldRecord, transitionField, withExpected, metadataKey, TEMPLATE_LABELS, type FieldMetadata } from '@/lib/fieldStatus';
import type { BdtState } from '@/lib/bdt-bridge';
import { DeferredEntryReview, useDealAutoSave } from '@/hooks/useDealAutoSave';
import SaveModeControl from './SaveModeControl';
import { useEffect, useMemo, useState } from 'react';
import { useAnalyticsResult, requestTrancheAnalytics, trancheKey } from '@/hooks/useTrancheAnalytics';
import { analyticsOverlay, withCalculated } from '@/lib/analytics';
import { INTEREST_TYPES, type RateType, type DealWorkspace } from '@/lib/dealWorkspace';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Maximize2 } from 'lucide-react';
import TermSheetField from './TermSheetField';
import type { Tranche } from '@/lib/dealWorkspace';
import { EntryGuard, useEntryGuard } from './PricingEntryField';
import { trancheFields, trancheValue, SENIORITY_LABEL, SENIORITY_PRESET, type Seniority, type Scope } from '@/lib/trancheFields';

const SCOPE_TITLE: Record<Scope, string> = {
  deal: 'Same for all tranches',
  copied: 'Copied from Tranche A (editable)',
  own: 'This tranche only',
};

const CURRENCY_PATH = 'IssuanceDataGroup/Issuance/SpecifiedCurrency';
const AMOUNT_PATH = 'IssuanceDataGroup/Product/AggregateNominalAmount/Value';

export interface TrancheSave { main: Record<string, string>; own: Record<string, unknown>; seniority: Seniority; fieldMeta: FieldMetadata; details: Pick<Tranche, 'currency' | 'amount' | 'tenor' | 'rateType'> }

export default function TranchePanel({ tranche, isFirst, issuer, main, fieldMeta = {}, canEdit, canEditField = () => true, onSave, onPopOut, hideIssuer, analytics }: {
  tranche: Tranche; isFirst: boolean; issuer: string; main: Record<string, string>; fieldMeta?: FieldMetadata; canEdit: boolean;
  onSave: (s: TrancheSave) => Promise<void> | void; onPopOut?: () => void; hideIssuer?: boolean;
  canEditField?: (path: string) => boolean;
  /** Live recalculation for this tranche: its saved projected state, the workspace and its position. */
  analytics?: { dealId: string; base: BdtState; ws: DealWorkspace; index: number };
}) {
  const {authUser}=useAuth();
  const [metadata,setMetadata]=useState<FieldMetadata>({});
  const [seniority, setSeniority] = useState<Seniority>(tranche.seniority ?? 'senior_unsecured');
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const guard = useEntryGuard();
  const [details, setDetails] = useState(() => ({ currency: tranche.currency, amount: tranche.amount, tenor: tranche.tenor ?? '', rateType: tranche.rateType }));
  const [detailsDirty, setDetailsDirty] = useState(false);
  const fields = useMemo(() => trancheFields(details.rateType, seniority), [details.rateType, seniority]);
  const value = (p: string) => (p in edits ? edits[p] : trancheValue(p, isFirst, main, tranche.values));
  const localMeta={...fieldMeta};
  for(const r of fields) {const own=fieldMeta[metadataKey(r.p,tranche.id)];if(!isFirst&&r.scope!=='deal'&&own)localMeta[r.p]=own;}
  const result=useAnalyticsResult(analytics?.dealId??'',analytics?trancheKey(analytics.ws,analytics.index):'');
  const liveF:Record<string,string>={...Object.fromEntries(fields.map(r=>[r.p,value(r.p)])),'IssuanceDataGroup/Product/InterestPayment/InterestType':INTEREST_TYPES[details.rateType]};
  const liveSig=JSON.stringify(liveF);
  // Each field change asks the Analytics Service again; closing the panel restores the saved tranche.
  useEffect(()=>{if(!analytics)return;requestTrancheAnalytics(analytics.dealId,{...analytics.base,f:{...analytics.base.f,...liveF}},analytics.ws,analytics.index);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[liveSig,analytics?.dealId,analytics?.index]);
  useEffect(()=>()=>{if(analytics)requestTrancheAnalytics(analytics.dealId,analytics.base,analytics.ws,analytics.index);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[]);
  const contextState=withCalculated(withExpected({f:{...(analytics?.base.f??{}),...liveF},fieldMeta:{...localMeta,...metadata},stage:1} as BdtState,details.tenor),result);
  const update=(p:string,v:string)=>{setEdits(e=>({...e,[p]:v}));const next=transitionField(contextState,p,v,authUser?.id??'');setMetadata(m=>({...m,[p]:next.fieldMeta?.[p] as NonNullable<typeof next.fieldMeta>[string]}));};
  const dirty = detailsDirty || Object.keys(edits).length > 0 || Object.keys(metadata).length > 0 || seniority !== (tranche.seniority ?? 'senior_unsecured');
  const changeDetails = (patch: Partial<typeof details>) => { setDetails(d => ({ ...d, ...patch })); setDetailsDirty(true); };

  const changeSeniority = (s: Seniority) => { setSeniority(s); setEdits(e => ({ ...e, ...SENIORITY_PRESET[s] })); };

  const save = async () => {
    if (!canEdit || guard.blocked) return false;
    const nextMain = { ...main }; const nextOwn = { ...tranche.values };
    for (const r of fields) {
      const v = value(r.p);
      if (isFirst || r.scope === 'deal') { if (r.p in edits) nextMain[r.p] = v; }
      else if (r.p in edits || r.scope === 'copied') nextOwn[r.p] = v;
    }
    setSaving(true);
    try { const output={...fieldMeta};for(const [p,r] of Object.entries({...contextState.fieldMeta,...metadata})) {const row=fields.find(f=>f.p===p);if(!row)continue;output[!isFirst&&row.scope!=='deal'?metadataKey(p,tranche.id):p]=r;}
      await onSave({ main: nextMain, own: nextOwn, seniority, details, fieldMeta:output }); setMetadata({}); setEdits({}); setDetailsDirty(false); } finally { setSaving(false); }
  };
  const autosave = useDealAutoSave({ dealId: analytics?.dealId ?? tranche.id, dirty,
    fingerprint: JSON.stringify([edits, metadata, seniority, details]), canEdit: canEdit && !guard.blocked, save });

  return (
    <DeferredEntryReview.Provider value={true}>
    <FieldStatusProvider state={contextState} analytics={analytics?analyticsOverlay(contextState,result):undefined} confirm={p=>{if(!canEdit||!canEditField(p))return;const next=confirmExpected(contextState,p,authUser?.id??'');update(p,next.f[p]);}}>
    <EntryGuard value={guard.report}>
    <fieldset disabled={saving || autosave.saving} className="min-w-0">
    <div className="space-y-4 p-3 text-sm">
      <FieldStatusSummary state={contextState} paths={fields.filter(r=>!r.ref).map(r=>r.p)}/>
      {issuer && !hideIssuer && <div className="text-2xl font-bold uppercase tracking-wide text-foreground">{issuer}</div>}
      <div className="flex flex-wrap items-end gap-2">
        <div className="flex flex-col items-start gap-1">
        <span className="text-xs text-muted-foreground">Status</span>
        <Select value={seniority} disabled={!canEdit || !canEditField('status')} onValueChange={v => changeSeniority(v as Seniority)}>
          <SelectTrigger className="h-8 w-52" aria-label="Status of the Notes"><SelectValue /></SelectTrigger>
          <SelectContent>{Object.entries(SENIORITY_LABEL).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
        </Select>
        </div>
        <div className="ml-auto flex gap-2">
          {onPopOut && <Button size="sm" variant="ghost" onClick={onPopOut}><Maximize2 className="h-3.5 w-3.5 mr-1" />Pop out</Button>}
          {canEdit && <SaveModeControl control={autosave} dirty={dirty} />}
        </div>
      </div>
      {(['own', 'deal', 'copied'] as Scope[]).map(scope => {
        const rows = fields.filter(r => r.scope === scope && r.p !== CURRENCY_PATH && r.p !== AMOUNT_PATH);
        if (!rows.length) return null;
        return (
          <section key={scope} className="space-y-2">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {isFirst && scope === 'copied' ? 'Shared starting values for other tranches' : SCOPE_TITLE[scope]}
            </h4>
            {scope === 'own' && <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className="space-y-1 text-xs text-muted-foreground">Ccy <FieldStatusMark path={CURRENCY_PATH} disabled={!canEdit}/>
                <Input aria-label="Tranche currency" className="h-9 text-foreground" value={details.currency} maxLength={3} disabled={!canEdit} onChange={e => {
                  const currency = e.target.value.toUpperCase(); changeDetails({ currency }); update(CURRENCY_PATH,currency);
                }} />
              </label>
              <label className="space-y-1 text-xs text-muted-foreground">Amount <FieldStatusMark path={AMOUNT_PATH} disabled={!canEdit}/>
                <Input aria-label="Tranche amount" type="number" min="0" className="h-9 text-foreground" value={details.amount ?? ''} disabled={!canEdit} onChange={e => {
                  const raw = e.target.value; const amount = raw === '' ? null : Number(raw);
                  changeDetails({ amount }); update(AMOUNT_PATH,amount==null?'':String(amount));
                }} />
              </label>
              <label className="space-y-1 text-xs text-muted-foreground">Tenor <FieldStatusMark path="tenor" disabled={!canEdit}/>
                <Input aria-label="Tranche tenor" className="h-9 text-foreground" value={details.tenor} disabled={!canEdit} onChange={e => changeDetails({ tenor: e.target.value })} />
              </label>
              <div className="space-y-1 text-xs text-muted-foreground">
                <span>Rate type</span>
                <Select value={details.rateType} disabled={!canEdit} onValueChange={rateType => { if (rateType in TEMPLATE_LABELS) changeDetails({ rateType: rateType as RateType }); }}>
                  <SelectTrigger aria-label="Tranche rate type" className="h-9 text-foreground"><SelectValue /></SelectTrigger>
                  <SelectContent>{Object.entries(TEMPLATE_LABELS).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {rows.map(r => (
                <TermSheetField key={r.p} fd={r.fd} value={value(r.p)} disabled={!canEdit || !canEditField(r.p)}
                  onChange={v => update(r.p,v)} />
              ))}
            </div>
          </section>
        );
      })}
    </div>
    </fieldset>
    </EntryGuard>
    </FieldStatusProvider>
    </DeferredEntryReview.Provider>
  );
}
