import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useAnalyticsResult } from '@/hooks/useTrancheAnalytics';
import { PROFILES, REG_CAP_GROUPS, TRIGGER_CET1_PATH, isPerpetual, regCapView, regulatoryCapitalChanges, regulatoryCapitalSelection, toggleConfirmation, type AnalyticsField, type FieldName, type RegCapConfirmations } from '@/lib/analytics';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/context/AuthContext';
import { issuerSegment, segmentLabel } from '@/lib/issuerSegments';
import { P, type BdtState } from '@/lib/bdt-bridge';

const AUTO = '__auto__';
const NONE = '__none__';
const FIGURES: [FieldName, string][] = [['tenor_years', 'Tenor (yrs)'], ['issue_price_rounded', 'Issue price (rounded)'], ['modified_duration', 'Mod. duration'], ['dv01', 'DV01']];
const cell = (v: unknown) => (v == null || v === '' ? '—' : String(v));
const figure = (f?: AnalyticsField) => (!f || f.status === 'not_applicable' ? null : f.status === 'pending' || f.value == null ? 'Pending' : String(f.value));

/** One tranche's Analytics Service output and capital inputs; scenarios and schedules stay out of the term sheet. */
export default function AnalyticsPanel({ dealId, trancheKey, label, state, profile, canEdit, onProfile, onTerms, confirmed, onConfirmed }: {
  dealId: string; trancheKey: string; label: string; state: Pick<BdtState, 'f' | 'parties'>; profile?: string; canEdit: boolean; onProfile: (p: string | undefined) => void; onTerms?: (changes: Record<string, string>) => void; confirmed?: RegCapConfirmations; onConfirmed?: (c: RegCapConfirmations) => void;
}) {
  const result = useAnalyticsResult(dealId, trancheKey);
  const segmentId = issuerSegment(state)?.segment;
  const segment = segmentLabel(segmentId);
  const capitalSelection = regulatoryCapitalSelection(state);
  const ok = result.state === 'ok' ? result.response : null;
  const { authUser } = useAuth();
  const who = (authUser as { name?: string; email?: string; id?: string } | null)?.name || (authUser as { email?: string } | null)?.email || authUser?.id || '';
  const regCap = regCapView(ok?.regulatory_capital);
  const down = result.state === 'unavailable' || result.state === 'loading';
  return (
    <section aria-label={`Tranche ${label} analytics`} className="space-y-3 border-t border-border pt-3 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-xs font-semibold uppercase tracking-wider">Analytics · Tranche {label}</span>
        <Select value={profile || AUTO} disabled={!canEdit} onValueChange={v => onProfile(v === AUTO ? undefined : v)}>
          <SelectTrigger className="h-8 w-64" aria-label={`Tranche ${label} analytics profile`}><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={AUTO}>Auto</SelectItem>
            {PROFILES.map(p => <SelectItem key={p.id} value={p.id}>{p.label}</SelectItem>)}
          </SelectContent>
        </Select>
        {segment && <span className="text-xs text-muted-foreground">{segment}</span>}
        {!profile && ok?.stamp?.profile_id && <span className="text-xs text-muted-foreground">{PROFILES.find(p => p.id === ok.stamp.profile_id)?.label ?? ok.stamp.profile_id}</span>}
        {result.state === 'no_profile' && <span className="text-xs text-warning" role="status">Choose a profile</span>}
        {result.state === 'unavailable' && <span className="text-xs text-warning" role="status">Analytics unavailable</span>}
        {result.state === 'invalid' && <span className="text-xs text-warning" role="status">{result.detail}</span>}
        {typeof ok?.conventions?.day_count === 'string' && <span className="text-xs text-muted-foreground">{ok.conventions.day_count}</span>}
        {ok?.stamp?.engine && <span className="ml-auto text-[10px] text-muted-foreground">{[ok.stamp.engine, ok.stamp.engine_version, ok.stamp.calendar_version && `calendar ${ok.stamp.calendar_version}`].filter(Boolean).join(' · ')}</span>}
      </div>
      {segmentId === 'financials' && onTerms && (
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <label htmlFor={`capital-${trancheKey || 'A'}`} className="block text-xs text-muted-foreground">Regime / tier</label>
            <Select value={capitalSelection || NONE} disabled={!canEdit} onValueChange={v => onTerms(regulatoryCapitalChanges(v === NONE ? '' : v))}>
              <SelectTrigger id={`capital-${trancheKey || 'A'}`} className="h-8 w-64" aria-label={`Tranche ${label} regime and tier`}><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>Not set</SelectItem>
                {REG_CAP_GROUPS.map(g => <SelectGroup key={g.label}><SelectLabel>{g.label}</SelectLabel>{g.options.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectGroup>)}
              </SelectContent>
            </Select>
          </div>
          {capitalSelection.endsWith(':at1') && (
            <div className="space-y-1">
              <label htmlFor={`cet1-${trancheKey || 'A'}`} className="block text-xs text-muted-foreground">CET1 trigger (%)</label>
              <Input id={`cet1-${trancheKey || 'A'}`} type="number" step="0.001" className="h-8 w-32" value={String(state.f[TRIGGER_CET1_PATH] ?? '')} disabled={!canEdit} onChange={e => onTerms({ [TRIGGER_CET1_PATH]: e.target.value })} />
            </div>
          )}
          <div className="flex h-8 items-center gap-2">
            <Checkbox id={`perpetual-${trancheKey || 'A'}`} checked={isPerpetual(state)} disabled={!canEdit} onCheckedChange={checked => onTerms({ [P.maturityType]: checked ? 'PERPETUAL' : 'FIXED' })} />
            <label htmlFor={`perpetual-${trancheKey || 'A'}`} className="text-xs">Perpetual</label>
          </div>
        </div>
      )}
      {(ok || down) && (
        <dl className="flex flex-wrap gap-x-6 gap-y-1 text-xs">
          {FIGURES.map(([name, l]) => { const v = ok ? figure(ok.fields[name]) : 'Pending'; return v == null ? null : <div key={name} className="flex gap-1.5"><dt className="text-muted-foreground">{l}</dt><dd className="font-medium">{v}</dd></div>; })}
        </dl>
      )}
      {ok && ok.scenarios.length > 0 && (
        <div>
          <div className="mb-1 text-xs font-semibold">Scenarios</div>
          <table className="text-xs" aria-label={`Tranche ${label} scenarios`}>
            <thead className="text-muted-foreground"><tr><th className="pr-6 text-left font-normal">Spread move (bp)</th><th className="pr-6 text-left font-normal">Yield</th><th className="text-left font-normal">Price</th></tr></thead>
            <tbody>{ok.scenarios.map(s => <tr key={s.spread_move_bp}><td className="pr-6">{s.spread_move_bp > 0 ? `+${s.spread_move_bp}` : s.spread_move_bp}</td><td className="pr-6">{cell(s.reoffer_yield)}</td><td>{cell(s.price)}</td></tr>)}</tbody>
          </table>
        </div>
      )}
      {regCap && (
        <div aria-label={`Tranche ${label} regulatory capital`} role="group" className="space-y-1.5">
          <div className="text-xs font-semibold">Regulatory capital</div>
          {regCap.reference && <div className="text-xs text-muted-foreground">{regCap.reference}</div>}
          {regCap.automatic.length > 0 && (
            <ul className="space-y-0.5 text-xs">
              {regCap.automatic.map(a => <li key={a.key} className="flex gap-2"><span className={`w-16 shrink-0 font-medium uppercase ${a.status === 'fail' || a.status === 'confirm' ? 'text-warning' : a.status === 'pass' ? 'text-emerald-500' : 'text-muted-foreground'}`}>{a.status || '—'}</span><span>{a.label}</span></li>)}
            </ul>
          )}
          {regCap.confirm.length > 0 && (
            <ul className="space-y-1 text-xs">
              {regCap.confirm.map(c => { const tick = confirmed?.[c.key]; const id = `regcap-${trancheKey || 'A'}-${c.key}`; return (
                <li key={c.key} className="flex items-center gap-2">
                  <Checkbox id={id} checked={!!tick} disabled={!canEdit || !onConfirmed} onCheckedChange={() => onConfirmed?.(toggleConfirmation(confirmed, c.key, who))} />
                  <label htmlFor={id}>{c.label}</label>
                  {tick && <span className="text-[10px] text-muted-foreground">{tick.by} · {new Date(tick.at).toLocaleString()}</span>}
                </li>); })}
            </ul>
          )}
          {regCap.note && <div className="text-xs text-muted-foreground">{regCap.note}</div>}
        </div>
      )}
      {ok && ok.schedule.length > 0 && (
        <div>
          <div className="mb-1 text-xs font-semibold">Coupon schedule</div>
          <div className="max-h-64 overflow-y-auto">
            <table className="text-xs" aria-label={`Tranche ${label} coupon schedule`}>
              <thead className="text-muted-foreground"><tr><th className="pr-6 text-left font-normal">Accrual start</th><th className="pr-6 text-left font-normal">Accrual end</th><th className="pr-6 text-left font-normal">Payment date</th><th className="text-left font-normal">Moved</th></tr></thead>
              <tbody>{ok.schedule.map((r, i) => <tr key={i} className={r.adjusted ? 'text-warning' : ''}><td className="pr-6">{r.accrual_start}</td><td className="pr-6">{r.accrual_end}</td><td className="pr-6">{r.payment_date}</td><td>{r.adjusted ? `from ${r.unadjusted_payment}${r.reason ? ` · ${r.reason}` : ''}` : ''}</td></tr>)}</tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
