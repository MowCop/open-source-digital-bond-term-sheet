import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useAnalyticsResult } from '@/hooks/useTrancheAnalytics';
import { PROFILES, type AnalyticsField, type FieldName } from '@/lib/analytics';
import { issuerSegment, segmentLabel } from '@/lib/issuerSegments';
import type { BdtState } from '@/lib/bdt-bridge';

const AUTO = '__auto__';
const FIGURES: [FieldName, string][] = [['tenor_years', 'Tenor (yrs)'], ['issue_price_rounded', 'Issue price (rounded)'], ['modified_duration', 'Mod. duration'], ['dv01', 'DV01']];
const cell = (v: unknown) => (v == null || v === '' ? '—' : String(v));
const figure = (f?: AnalyticsField) => (!f || f.status === 'not_applicable' ? null : f.status === 'pending' || f.value == null ? 'Pending' : String(f.value));

/** Analytics Service output for one tranche: profile, scenarios and coupon schedule. Read-only; nothing here is saved to the term sheet. */
export default function AnalyticsPanel({ dealId, trancheKey, label, state, profile, canEdit, onProfile }: {
  dealId: string; trancheKey: string; label: string; state: Pick<BdtState, 'f' | 'parties'>; profile?: string; canEdit: boolean; onProfile: (p: string | undefined) => void;
}) {
  const result = useAnalyticsResult(dealId, trancheKey);
  const segment = segmentLabel(issuerSegment(state)?.segment);
  const ok = result.state === 'ok' ? result.response : null;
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
