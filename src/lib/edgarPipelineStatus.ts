/** London wall-clock schedule; a run is overdue only once its allowance expires. */
export const EDGAR_PIPELINE_SCHEDULE = { timeZone: 'Europe/London', times: [[14, 0], [22, 30]], allowanceMinutes: 60 } as const;

export const PIPELINE_COUNTS = ['filings_listed', 'opened', 'passed', 'review', 'rejected', 'deferred', 'errors', 'sent', 'stored', 'replaced', 'already_reviewed', 'failed'] as const;
export type PipelineCount = typeof PIPELINE_COUNTS[number];
export type EdgarPipelineRun = Record<PipelineCount, number | null> & {
  id: string; received_at: string; finished_at: string; window_from: string; window_to: string;
  reject_reasons: Record<string, number | null>;
};
export type PipelineStatus = { colour: 'green' | 'amber' | 'red' | 'grey'; label: string; detail: string; lastRun: EdgarPipelineRun | null; scheduledAt: Date };

function londonParts(date: Date) {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: EDGAR_PIPELINE_SCHEDULE.timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date);
  const get = (type: string) => Number(parts.find(p => p.type === type)?.value);
  return { year: get('year'), month: get('month'), day: get('day'), hour: get('hour'), minute: get('minute') };
}

export function latestDueSchedule(now: Date): Date {
  const local = londonParts(now);
  const candidates: number[] = [];
  for (let dayOffset = -2; dayOffset <= 0; dayOffset++) {
    for (const [hour, minute] of EDGAR_PIPELINE_SCHEDULE.times) {
      const wall = Date.UTC(local.year, local.month - 1, local.day + dayOffset, hour, minute);
      const p = londonParts(new Date(wall));
      const offset = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - wall;
      const scheduled = wall - offset;
      if (scheduled + EDGAR_PIPELINE_SCHEDULE.allowanceMinutes * 60_000 <= now.getTime()) candidates.push(scheduled);
    }
  }
  return new Date(Math.max(...candidates));
}

export function localPipelineTime(value: string | Date): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '—';
  return new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(date);
}

export function edgarPipelineStatus(runs: readonly EdgarPipelineRun[], now = new Date()): PipelineStatus {
  const scheduledAt = latestDueSchedule(now);
  const lastRun = [...runs].filter(r => Number.isFinite(Date.parse(r.finished_at)) && Date.parse(r.finished_at) <= now.getTime()).sort((a, b) => Date.parse(b.finished_at) - Date.parse(a.finished_at))[0] ?? null;
  if (!lastRun) return { colour: 'grey', label: 'No runs yet', detail: '', lastRun, scheduledAt };
  if (Date.parse(lastRun.finished_at) < scheduledAt.getTime()) {
    const minutes = Math.floor((now.getTime() - Date.parse(lastRun.finished_at)) / 60_000);
    const age = minutes < 60 ? `${minutes} minutes` : `${Math.floor(minutes / 60)} hours`;
    return { colour: 'red', label: 'Not up to date', detail: `Last run ${localPipelineTime(lastRun.finished_at)}, ${age} ago`, lastRun, scheduledAt };
  }
  if (lastRun.deferred === 0 && lastRun.errors === 0 && lastRun.failed === 0) return { colour: 'green', label: 'Up to date', detail: '', lastRun, scheduledAt };
  const reasons = [
    lastRun.deferred ? `${lastRun.deferred} filings left for the next run` : '',
    lastRun.errors ? `${lastRun.errors} errors` : '',
    lastRun.failed ? `${lastRun.failed} failed` : '',
    [lastRun.deferred, lastRun.errors, lastRun.failed].some(v => v == null) ? 'Completion counts not reported' : '',
  ].filter(Boolean);
  return { colour: 'amber', label: 'Partly up to date', detail: reasons.join(' · '), lastRun, scheduledAt };
}