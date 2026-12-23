import type { CheckItem } from '@/lib/bdt-bridge';

/** Latest Deal Checker results per deal, published by UnifiedDealChecker and sent with Co-Pilot chat turns. */
export type LiveCheck = { l: CheckItem['l']; t: string; d?: string; src?: string; ignored?: boolean };
const store = new Map<string, LiveCheck[]>();

export function toLiveChecks(checks: CheckItem[], isIgnored: (c: CheckItem) => boolean): LiveCheck[] {
  return checks.slice(0, 120).map((c) => ({
    l: c.l,
    t: c.t.slice(0, 300),
    ...(c.d ? { d: c.d.slice(0, 600) } : {}),
    src: c.src ?? 'bdt',
    ...(c.l === 'warn' && isIgnored(c) ? { ignored: true } : {}),
  }));
}
const versions = new Map<string, number>();
const listeners = new Set<(dealId: string) => void>();
export const publishLiveChecks = (dealId: string, checks: LiveCheck[]) => {
  store.set(dealId, checks);
  versions.set(dealId, (versions.get(dealId) ?? 0) + 1);
  listeners.forEach((f) => f(dealId));
};
export const liveChecksVersion = (dealId: string) => versions.get(dealId) ?? 0;
export function onLiveChecks(f: (dealId: string) => void) { listeners.add(f); return () => { listeners.delete(f); }; }
/** Resolve with checker results published after `since` (post-save recalculation); falls back to the latest after `ms`. */
export function waitForFreshChecks(dealId: string, since: number, ms = 1500): Promise<{ checks?: LiveCheck[]; fresh: boolean }> {
  if (liveChecksVersion(dealId) > since) return Promise.resolve({ checks: store.get(dealId), fresh: true });
  return new Promise((resolve) => {
    const off = onLiveChecks((id) => { if (id === dealId && liveChecksVersion(id) > since) { off(); clearTimeout(t); resolve({ checks: store.get(id), fresh: true }); } });
    const t = setTimeout(() => { off(); resolve({ checks: store.get(dealId), fresh: false }); }, ms);
  });
}
export function tally(checks: LiveCheck[] = []) {
  const open = checks.filter((c) => !c.ignored);
  return { pass: open.filter((c) => c.l === 'pass').length, warn: open.filter((c) => c.l === 'warn').length, fail: open.filter((c) => c.l === 'fail').length };
}
export const getLiveChecks = (dealId: string): LiveCheck[] | undefined => store.get(dealId);

/** Ask Deal Co-Pilot about one check; DealCopilot listens, opens and sends it as a chat turn. */
export const COPILOT_ASK = 'vdr:copilot-ask';
export type CopilotAsk = { dealId: string; text: string };
export function askText(c: Pick<CheckItem, 'l' | 't' | 'd' | 'src'>): string {
  const level = c.l === 'fail' ? 'fail' : 'warning';
  return `Explain this Deal Checker ${level} and how to resolve it: "${c.t}"${c.d ? ` (${c.d.slice(0, 600)})` : ''} [source: ${c.src ?? 'bdt'}]. Use the Deal Checker tools and deal documents; if the evidence supports a specific value, propose it as a correction for term-editor approval, otherwise say what evidence is missing.`;
}
export function askCopilot(dealId: string, c: Pick<CheckItem, 'l' | 't' | 'd' | 'src'>) {
  window.dispatchEvent(new CustomEvent<CopilotAsk>(COPILOT_ASK, { detail: { dealId, text: askText(c) } }));
}

/** Top-bar Deal Checker light: the DEAL TERMS checker publishes its own complete tallies and open action here.
 *  Read-only for everyone else — nothing outside UnifiedDealChecker computes checks or counts. */
export type CheckerTally = { pass: number; warn: number; fail: number };
export type CheckerStatus = { tally: CheckerTally; open: () => void };
/** A mounted checker panel for a deal: how to expand it and whether it is on screen right now. */
export type CheckerPanel = { open: () => void; onScreen: () => boolean };
const statuses = new Map<string, CheckerStatus>();
const statusListeners = new Set<() => void>();
const panels = new Map<string, Set<CheckerPanel>>();
const stepListeners = new Set<(dealId: string) => void>();
export function publishCheckerStatus(dealId: string, status: CheckerStatus | null) {
  if (status) statuses.set(dealId, status); else statuses.delete(dealId);
  statusListeners.forEach((f) => f());
}
export const getCheckerStatus = (dealId: string): CheckerStatus | undefined => statuses.get(dealId);
export function onCheckerStatus(f: () => void) { statusListeners.add(f); return () => { statusListeners.delete(f); }; }
export function registerCheckerPanel(dealId: string, panel: CheckerPanel) {
  const set = panels.get(dealId) ?? new Set<CheckerPanel>();
  panels.set(dealId, set.add(panel));
  return () => { set.delete(panel); if (!set.size) panels.delete(dealId); };
}
/** Sent when no checker panel is on screen; the deal workspace answers by switching to the Bookbuilding step. */
export const requestCheckerStep = (dealId: string) => stepListeners.forEach((f) => f(dealId));
export function onCheckerStepRequest(f: (dealId: string) => void) { stepListeners.add(f); return () => { stepListeners.delete(f); }; }
/** Expand the deal's checker: the panel on screen, else the DEAL TERMS one after asking for its step. */
export function openDealChecker(dealId: string) {
  const status = statuses.get(dealId);
  const shown = [...(panels.get(dealId) ?? [])].filter((p) => p.onScreen());
  const target = shown.find((p) => p.open === status?.open) ?? shown[0];
  if (target) { target.open(); return; }
  if (!status) return;
  requestCheckerStep(dealId);
  status.open();
}
