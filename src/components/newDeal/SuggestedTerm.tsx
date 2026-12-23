import type { ReactNode } from 'react';
import { FileText } from 'lucide-react';
import { HoverCard, HoverCardContent, HoverCardTrigger } from '@/components/ui/hover-card';

export interface TermSource { source: string; snippet: string }

/** Marks a value read from a document; hovering shows where it came from and other ways to write it. */
export default function SuggestedTerm({ label, source, alternatives = [], onPick, children }: {
  label: string; source?: TermSource; alternatives?: string[]; onPick?: (value: string) => void; children: ReactNode;
}) {
  if (!source && !alternatives.length) return <>{children}</>;
  return (
    <HoverCard openDelay={150} closeDelay={150}>
      <HoverCardTrigger asChild>
        <div className="min-w-0 space-y-1">
          {children}
          <p className="flex items-center gap-1 text-[11px] text-primary">
            <FileText className="h-3 w-3 shrink-0" />
            <span className="truncate">{source ? `From ${source.source}` : 'Other readings available'}</span>
          </p>
        </div>
      </HoverCardTrigger>
      <HoverCardContent align="start" className="w-80 space-y-2 text-xs">
        <p className="font-semibold">{label}</p>
        {source && (
          <blockquote className="max-h-32 overflow-y-auto whitespace-pre-wrap border-l border-border pl-2 text-muted-foreground">
            {source.snippet || 'No exact quote was found. Check the document before relying on this value.'}
          </blockquote>
        )}
        {alternatives.length > 0 && onPick && (
          <div className="space-y-1">
            <p className="text-muted-foreground">Use instead</p>
            <div className="flex flex-wrap gap-1">
              {alternatives.map(a => (
                <button key={a} type="button" onClick={() => onPick(a)}
                  className="rounded border border-border px-2 py-0.5 font-medium hover:bg-accent hover:text-accent-foreground">{a}</button>
              ))}
            </div>
          </div>
        )}
      </HoverCardContent>
    </HoverCard>
  );
}
