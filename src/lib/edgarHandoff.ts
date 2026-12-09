/** Hands EDGAR proposals to a deal's Fill review panel for this browser tab (fast path; edgarStored.ts re-derives them from the linked record); nothing is saved. */
const KEY = (dealId: string) => `vdr:edgarProposals:${dealId}`;
export const EDGAR_PROPOSALS_EVENT = 'vdr:edgar-proposals';

export function queueEdgarProposals(dealId: string, proposals: unknown[]) {
  sessionStorage.setItem(KEY(dealId), JSON.stringify(proposals));
  window.dispatchEvent(new CustomEvent(EDGAR_PROPOSALS_EVENT, { detail: { dealId } }));
}
/** Reads queued proposals without deleting them; call clearEdgarProposals once they are in state. */
export function peekEdgarProposals<T>(dealId: string): T[] {
  const raw = sessionStorage.getItem(KEY(dealId));
  if (!raw) return [];
  try { const v = JSON.parse(raw); return Array.isArray(v) ? v : []; } catch { return []; }
}

/** Later-tranche (B+) EDGAR proposals for the Deal term sheets table; same session-only handoff. */
const TKEY = (dealId: string) => `vdr:edgarTrancheProposals:${dealId}`;
export const EDGAR_TRANCHE_EVENT = 'vdr:edgar-tranche-proposals';
export function queueEdgarTrancheProposals(dealId: string, groups: unknown[]) {
  if (!groups.length) return;
  sessionStorage.setItem(TKEY(dealId), JSON.stringify(groups));
  window.dispatchEvent(new CustomEvent(EDGAR_TRANCHE_EVENT, { detail: { dealId } }));
}
export function peekEdgarTrancheProposals<T>(dealId: string): T[] {
  const raw = sessionStorage.getItem(TKEY(dealId));
  if (!raw) return [];
  try { const v = JSON.parse(raw); return Array.isArray(v) ? v : []; } catch { return []; }
}
export const clearEdgarProposals = (dealId: string) => sessionStorage.removeItem(KEY(dealId));
export const clearEdgarTrancheProposals = (dealId: string) => sessionStorage.removeItem(TKEY(dealId));
