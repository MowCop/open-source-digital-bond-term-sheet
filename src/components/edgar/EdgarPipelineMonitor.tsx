import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { edgarPipelineStatus, localPipelineTime, PIPELINE_COUNTS, type EdgarPipelineRun } from '@/lib/edgarPipelineStatus';

const colours = { green: 'bg-success', amber: 'bg-warning', red: 'bg-destructive', grey: 'bg-muted-foreground' };
const countText = (value: number | null) => value ?? '—';

export default function EdgarPipelineMonitor() {
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const timer = window.setInterval(() => setNow(new Date()), 30_000); return () => window.clearInterval(timer); }, []);
  const { data: runs = [], error, isPending } = useQuery({
    queryKey: ['edgar-pipeline-runs'], refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from('edgar_pipeline_runs')
        .select('id,received_at,finished_at,window_from,window_to,filings_listed,opened,passed,review,rejected,deferred,errors,reject_reasons,sent,stored,replaced,already_reviewed,failed')
        .order('received_at', { ascending: false }).limit(20);
      if (error) throw error;
      return data as EdgarPipelineRun[];
    },
  });
  const status = edgarPipelineStatus(runs, now);
  const last = status.lastRun;
  return <>
    <div className="min-w-0 flex-1 space-y-1">
      <Button variant="ghost" className="h-auto max-w-full justify-start gap-2 px-0 py-1 text-left whitespace-normal" onClick={() => setOpen(true)} disabled={isPending}>
        <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${error ? colours.grey : colours[status.colour]}`} aria-hidden="true" />
        <span>{error ? 'Pipeline status unavailable' : isPending ? 'Checking pipeline…' : status.label}</span>
      </Button>
      {!error && status.detail && <p className="text-xs text-muted-foreground">{status.detail}</p>}
      {!error && last && <Button variant="link" className="h-auto max-w-full justify-start p-0 text-left text-xs whitespace-normal text-muted-foreground" onClick={() => setOpen(true)}>
        Last run {localPipelineTime(last.finished_at)} · covered filings since {localPipelineTime(last.window_from)} · {countText(last.filings_listed)} listed, {countText(last.passed)} bond filings, {countText(last.stored)} new
      </Button>}
      {error && <p className="text-xs text-destructive">Could not load pipeline runs. Refresh to retry.</p>}
    </div>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
        <DialogHeader><DialogTitle>EDGAR pipeline — last 20 runs</DialogTitle></DialogHeader>
        {!runs.length && <p className="text-sm text-muted-foreground">No runs yet.</p>}
        {runs.map(run => <section key={run.id} className="border-b pb-4 space-y-2">
          <h3 className="font-medium">{localPipelineTime(run.finished_at)}</h3>
          <p className="text-xs text-muted-foreground">Filings {localPipelineTime(run.window_from)} – {localPipelineTime(run.window_to)} · received {localPipelineTime(run.received_at)}</p>
          <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-1 text-sm">
            {PIPELINE_COUNTS.map(key => <div key={key} className="flex justify-between gap-2"><dt>{key.replace(/_/g, ' ')}</dt><dd className="font-mono">{countText(run[key])}</dd></div>)}
          </dl>
          <div className="text-xs"><h4 className="font-medium">Reject reasons</h4>{Object.entries(run.reject_reasons ?? {}).length ? Object.entries(run.reject_reasons).map(([reason, count]) => <p key={reason} className="break-words">{reason}: {countText(count)}</p>) : <p className="text-muted-foreground">None reported</p>}</div>
        </section>)}
      </DialogContent>
    </Dialog>
  </>;
}