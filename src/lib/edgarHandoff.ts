/** Hands EDGAR proposals to a deal's Fill review panel for this browser tab only; nothing is saved. */
const KEY = (dealId: string) => `vdr:edgarProposals:${dealId}`;
export const EDGAR_PROPOSALS_EVENT = 'vdr:edgar-proposals';

export function queueEdgarProposals(dealId: string, proposals: unknown[]) {
  sessionStorage.setItem(KEY(dealId), JSON.stringify(proposals));
  window.dispatchEvent(new CustomEvent(EDGAR_PROPOSALS_EVENT, { detail: { dealId } }));
}
export function takeEdgarProposals<T>(dealId: string): T[] {
  const raw = sessionStorage.getItem(KEY(dealId));
  if (!raw) return [];
  sessionStorage.removeItem(KEY(dealId));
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
export function takeEdgarTrancheProposals<T>(dealId: string): T[] {
  const raw = sessionStorage.getItem(TKEY(dealId));
  if (!raw) return [];
  sessionStorage.removeItem(TKEY(dealId));
  try { const v = JSON.parse(raw); return Array.isArray(v) ? v : []; } catch { return []; }
}
