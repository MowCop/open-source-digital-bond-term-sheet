import type { Deal } from '@/types/bond';
import { useSyncExternalStore } from 'react';
import { useDealChecker, type DealCheckSummary } from '@/hooks/useDealChecker';
import { getCheckerStatus, onCheckerStatus } from '@/lib/copilot/liveChecks';

const DOT_CLASS: Record<string, string> = {
  red: 'bg-red-500 ring-red-500/30',
  amber: 'bg-amber-400 ring-amber-400/30',
  green: 'bg-green-500 ring-green-500/30',
};

/**
 * Traffic-light indicator for the AI Deal Checker on a live deal.
 * Red = blocking errors, orange = warnings, green = all checks passed.
 */
export default function DealCheckFlag({ deal, className = '', listRow = false }: { deal: Deal | undefined | null; className?: string; listRow?: boolean }) {
  const basic = useDealChecker(deal);
  if (!deal) return null;
  if (listRow) return <DealListCheckFlag dealId={deal.id} basic={basic} className={className} />;
  return <FlagDot flag={basic.flag} label={basic.label} className={className} />;
}

function DealListCheckFlag({ dealId, basic, className }: { dealId: string; basic: DealCheckSummary; className: string }) {
  const status = useSyncExternalStore(onCheckerStatus, () => getCheckerStatus(dealId));
  const counts = status?.tally ?? { fail: basic.counts.error, warn: basic.counts.warning };
  const flag = status ? (counts.fail > 0 ? 'red' : counts.warn > 0 ? 'amber' : 'green') : basic.flag;
  const parts = [
    ...(counts.fail > 0 ? [`${counts.fail} fail${counts.fail === 1 ? '' : 's'}`] : []),
    ...(counts.warn > 0 ? [`${counts.warn} warning${counts.warn === 1 ? '' : 's'}`] : []),
  ];
  const label = status
    ? `Deal Checker: ${parts.length ? parts.join(', ') : 'all checks passed'}`
    : `Deal Checker (basic checks): ${parts.length ? parts.join(', ') : 'no issues found'}`;
  return <FlagDot flag={flag} label={label} className={className} />;
}

function FlagDot({ flag, label, className }: { flag: string; label: string; className: string }) {
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={`inline-block h-2.5 w-2.5 rounded-full ring-2 shrink-0 ${DOT_CLASS[flag]} ${className}`}
    />
  );
}
