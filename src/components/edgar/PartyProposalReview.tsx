import { Check, ExternalLink, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { GLEIF_SEARCH_URL } from '@/lib/gleif';
import { groupParties, partyKey, partyRolesLabel, sectionHeading, type PartyRow } from '@/lib/taxonomy/partyReview';

interface Props {
  rows: PartyRow[];
  quotes?: Record<string, string>;
  /** Omit for a read-only grouped display (EDGAR intake record). */
  onAccept?: (rows: PartyRow[]) => void;
  onIgnore?: (rows: PartyRow[]) => void;
}

/** EDGAR parties proposal grouped by side and role; accepted rows merge into the one @parties list. */
export default function PartyProposalReview({ rows, quotes = {}, onAccept, onIgnore }: Props) {
  const blocks = groupParties(rows, quotes);
  const live = !!onAccept;
  return (
    <div className="space-y-3" data-testid="party-review">
      {live && rows.length > 0 && (
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium">Parties ({rows.length})</span>
          <div className="flex gap-1">
            <Button size="sm" variant="outline" className="h-7" onClick={() => onAccept!(rows)}>Accept all parties</Button>
            <Button size="sm" variant="ghost" className="h-7" onClick={() => onIgnore?.(rows)}>Ignore all parties</Button>
          </div>
        </div>
      )}
      {blocks.map(b => (
        <div key={b.key} className="space-y-2" role="group" aria-label={b.title}>
          {b.key === 'syndicate' && <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Syndicate</div>}
          {b.sections.map(s => (
            <section key={s.key} aria-label={sectionHeading(s)} className="rounded-md border border-border/60">
              <header className="flex items-start justify-between gap-2 border-b border-border/60 bg-muted/40 px-3 py-1.5">
                <div className="min-w-0">
                  <h4 className="text-xs font-semibold">{sectionHeading(s)}</h4>
                  {s.quote && <p className="text-[11px] text-muted-foreground italic">“{s.quote}”</p>}
                </div>
                {live && <Button size="sm" variant="ghost" className="h-6 text-xs shrink-0" onClick={() => onAccept!(s.rows)}>Accept section</Button>}
              </header>
              <ul className="divide-y divide-border/40">
                {s.rows.map(r => (
                  <li key={partyKey(r)} className="flex items-center gap-3 px-3 py-1.5">
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-medium truncate">{r.PartyName}</div>
                      <div className="text-[11px] text-muted-foreground">{partyRolesLabel(r)}</div>
                    </div>
                    <div className="text-[11px] text-muted-foreground shrink-0">
                      LEI {r.LEIIdentifier || <>— <a className="underline inline-flex items-center gap-0.5" href={GLEIF_SEARCH_URL + encodeURIComponent(r.PartyName)} target="_blank" rel="noreferrer">look up in GLEIF<ExternalLink className="h-3 w-3" /></a></>}
                    </div>
                    {live && <>
                      <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => onAccept!([r])} title="Accept" aria-label={`Accept ${r.PartyName}`}><Check className="h-4 w-4 text-emerald-500" /></Button>
                      <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => onIgnore?.([r])} title="Ignore" aria-label={`Ignore ${r.PartyName}`}><X className="h-4 w-4 text-muted-foreground" /></Button>
                    </>}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      ))}
    </div>
  );
}
