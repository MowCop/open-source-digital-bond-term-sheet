import { useSyncExternalStore } from 'react';
import { useCopilotFocus } from '@/lib/copilot/focus';
import { getCheckerStatus, onCheckerStatus, openDealChecker, type CheckerTally } from '@/lib/copilot/liveChecks';

type Light = 'red' | 'amber' | 'green';
const LIGHTS: Light[] = ['red', 'amber', 'green'];
const LOOK: Record<Light, { dot: string; border: string; background: string }> = {
  red: { dot: '#F05A4F', border: '#6B2B27', background: '#24110F' },
  amber: { dot: '#F2C14E', border: '#5A4718', background: '#1F1A0C' },
  green: { dot: '#3FB26B', border: '#24563A', background: '#0F2119' },
};

export const checkerLight = (t: CheckerTally): Light => (t.fail > 0 ? 'red' : t.warn > 0 ? 'amber' : 'green');
export function checkerLightLabel(t: CheckerTally) {
  const parts = [
    ...(t.fail > 0 ? [`${t.fail} fail${t.fail === 1 ? '' : 's'}`] : []),
    ...(t.warn > 0 ? [`${t.warn} warning${t.warn === 1 ? '' : 's'}`] : []),
  ];
  return `Deal Checker: ${parts.length ? parts.join(', ') : 'all clear'}`;
}

/** Top-bar traffic light. Shows only what the deal's own checker has already counted; it never runs checks. */
export default function DealCheckerIndicator() {
  const focus = useCopilotFocus();
  const dealId = focus?.kind === 'deal' ? focus.dealId : undefined;
  const status = useSyncExternalStore(onCheckerStatus, () => (dealId ? getCheckerStatus(dealId) : undefined));
  if (!dealId || !status) return null;
  const light = checkerLight(status.tally);
  const look = LOOK[light];
  return (
    <>
      <span aria-hidden="true" className="h-6 w-px shrink-0 bg-[#26344F]" />
      <button
        type="button"
        onClick={() => openDealChecker(dealId)}
        aria-label={checkerLightLabel(status.tally)}
        data-light={light}
        className="inline-flex h-11 shrink-0 items-center gap-2 rounded-full border px-3 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E8EDF5]"
        style={{ borderColor: look.border, backgroundColor: look.background }}
      >
        <span aria-hidden="true" className="flex h-[34px] w-[14px] shrink-0 flex-col items-center justify-center gap-[2px] rounded-full border border-[#26344F] bg-[#05080F]">
          {LIGHTS.map((l) => (
            <span key={l} className="h-[7px] w-[7px] rounded-full" style={{ backgroundColor: l === light ? LOOK[l].dot : '#1E2A40' }} />
          ))}
        </span>
        <span className="whitespace-nowrap text-sm font-semibold text-[#E8EDF5]">Deal Checker</span>
      </button>
    </>
  );
}
