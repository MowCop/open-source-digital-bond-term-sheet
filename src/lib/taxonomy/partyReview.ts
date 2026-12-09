/**
 * Grouped review of an EDGAR parties proposal (display and review only).
 * Accepted rows merge into the one @parties list (one row per party, roles combined);
 * the stored group and BDT XML keep role codes.
 */
import { roleLabel } from './labels';

export interface PartyRow { PartyName: string; LEIIdentifier?: string; BICIdentifier?: string; CountryOfIncorporation?: string; PartyType?: string; Roles: string[]; Ratings?: unknown[] }
export interface PartySection { key: string; title: string; roles: string[]; rows: PartyRow[]; quote: string | null }
export interface PartyBlock { key: 'borrower' | 'syndicate' | 'agents'; title: string; sections: PartySection[] }

const BORROWER = ['ISSUER', 'GUARANTOR'];
const SYNDICATE: { key: string; title: string; roles: string[]; quote: string[] }[] = [
  { key: 'global_coordinators', title: 'Global coordinators', roles: ['GLOBAL_COORDINATOR'], quote: ['deal.global_coordinators'] },
  { key: 'bookrunners', title: 'Joint bookrunners', roles: ['JOINT_BOOKRUNNER'], quote: ['deal.bookrunners'] },
  { key: 'lead_managers', title: 'Lead / Joint lead managers', roles: ['LEAD_MANAGER', 'JOINT_LEAD_MANAGER'], quote: ['deal.lead_managers', 'deal.joint_lead_managers'] },
  { key: 'co_managers', title: 'Co-managers', roles: ['CO_MANAGER'], quote: ['deal.co_managers'] },
  { key: 'underwriters', title: 'Underwriters', roles: ['UNDERWRITER', 'ARRANGER'], quote: ['deal.underwriters'] },
];
const SYN_ROLES = SYNDICATE.flatMap(s => s.roles);

const sectionOf = (r: PartyRow) => {
  if (r.Roles.some(x => BORROWER.includes(x))) return 'borrower';
  for (const s of SYNDICATE) if (r.Roles.some(x => s.roles.includes(x))) return s.key;
  return 'agents';
};

/** Groups rows into Borrower side / Syndicate sections / Agents and other roles, one row per party. */
export function groupParties(rows: PartyRow[], quotes: Record<string, string> = {}): PartyBlock[] {
  const q = (keys: string[]) => keys.map(k => quotes[k]).find(Boolean) ?? quotes['deal.managers'] ?? null;
  const by = (key: string) => rows.filter(r => sectionOf(r) === key);
  const blocks: PartyBlock[] = [];
  const borrower = by('borrower');
  if (borrower.length) blocks.push({ key: 'borrower', title: 'Borrower side', sections: [{ key: 'borrower', title: 'Borrower side', roles: BORROWER, rows: borrower, quote: quotes['deal.issuer'] ?? quotes['deal.guarantor'] ?? quotes['deal.managers'] ?? null }] });
  const syn = SYNDICATE.map(s => ({ key: s.key, title: s.title, roles: s.roles, rows: by(s.key), quote: q(s.quote) })).filter(s => s.rows.length);
  if (syn.length) blocks.push({ key: 'syndicate', title: 'Syndicate', sections: syn });
  const agents = by('agents');
  if (agents.length) blocks.push({ key: 'agents', title: 'Agents and other roles', sections: [{ key: 'agents', title: 'Agents and other roles', roles: [], rows: agents, quote: q(['deal.trustee', 'deal.agents', 'deal.calculation_agent']) }] });
  return blocks;
}

export const sectionHeading = (s: PartySection) => `${s.title} (${s.rows.length})`;
export const partyRolesLabel = (r: PartyRow) => r.Roles.map(roleLabel).join(', ');
export const isSyndicateRole = (role: string) => SYN_ROLES.includes(role);

/** Merges accepted rows into the current @parties list: one row per party (name, case-insensitive), roles combined. */
export function mergeParties(cur: PartyRow[], add: PartyRow[]): PartyRow[] {
  const out = cur.map(r => ({ ...r, Roles: [...(r.Roles ?? [])] }));
  for (const r of add) {
    const ex = out.find(x => String(x.PartyName).toLowerCase() === String(r.PartyName).toLowerCase());
    if (!ex) out.push({ ...r, Roles: [...r.Roles] });
    else ex.Roles = [...new Set([...(ex.Roles ?? []), ...r.Roles])];
  }
  return out;
}

/** Rows that would change the current list (new party or new role). */
export const pendingParties = (cur: PartyRow[], rows: PartyRow[]) =>
  rows.filter(r => { const ex = cur.find(x => String(x.PartyName).toLowerCase() === String(r.PartyName).toLowerCase()); return !ex || r.Roles.some(x => !(ex.Roles ?? []).includes(x)); });

export const partyKey = (r: PartyRow) => String(r.PartyName).toLowerCase();
