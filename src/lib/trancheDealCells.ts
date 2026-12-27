/**
 * Table cells that stand for a list or several term-sheet paths rather than one path:
 * the three agency ratings, the bookrunners and the registration format.
 * Ratings and bookrunners are one value for the deal; registration belongs to one tranche.
 * Pure: edits return a new draft, nothing is stored here.
 */
import { MANAGER_ROLE_RE, type BdtParty, type BdtState } from './bdt-bridge';

export interface CellOption { value: string; label: string }

// ─── Ratings (one list per deal) ─────────────────────────────────────────────

export type TableAgency = 'MOODYS' | 'SNPG' | 'FITCH';
const withNotches = (grades: string[], notches: string[]) => grades.flatMap(g => notches.map(n => g + n));
const SP_SCALE = ['AAA', ...withNotches(['AA', 'A', 'BBB', 'BB', 'B', 'CCC'], ['+', '', '-']), 'CC', 'C'];
export const RATING_SCALE: Record<TableAgency, string[]> = {
  MOODYS: ['Aaa', ...withNotches(['Aa', 'A', 'Baa', 'Ba', 'B', 'Caa'], ['1', '2', '3']), 'Ca', 'C', 'NR'],
  SNPG: [...SP_SCALE, 'SD', 'D', 'NR'],
  FITCH: [...SP_SCALE, 'RD', 'D', 'NR'],
};

export const ratingValue = (state: Pick<BdtState, 'ratings'>, agency: string): string =>
  (state.ratings ?? []).find(r => r.RatingAgency === agency)?.RatingValue ?? '';

/** The list's own status record; the save decides who and when. */
const markGroup = (state: BdtState, group: 'ratings' | 'parties', filled: boolean): BdtState => ({
  ...state, fieldMeta: { ...state.fieldMeta, [`group:${group}`]: { status: filled ? 'set' : 'open', source: 'Manual', by: '', at: new Date().toISOString() } },
});

/** Changes one agency only; its outlook and every other agency are kept. Clearing removes that agency's entry. */
export function setRating(state: BdtState, agency: string, value: string): BdtState {
  const rows = state.ratings ?? [];
  const i = rows.findIndex(r => r.RatingAgency === agency);
  if ((i < 0 && !value) || (i >= 0 && rows[i].RatingValue === value)) return state;
  const ratings = i < 0 ? [...rows, { RatingAgency: agency, RatingValue: value, RatingOutlook: '' }]
    : value ? rows.map((r, n) => (n === i ? { ...r, RatingValue: value } : r)) : rows.filter((_, n) => n !== i);
  return markGroup({ ...state, ratings }, 'ratings', ratings.length > 0);
}

// ─── Bookrunners (one list per deal, held with the parties) ──────────────────

export interface BookrunnerRow { index: number; name: string; role: 'active' | 'passive'; isGlobalCoordinator: boolean }
const PASSIVE = /CO_MANAGER|PLACEMENT/;
const SEAT = ['LEAD_MANAGER', 'JOINT_LEAD_MANAGER', 'JOINT_BOOKRUNNER', 'CO_MANAGER', 'PLACEMENT_AGENT'];
const isManager = (p: BdtParty) => (p.Roles ?? []).some(r => MANAGER_ROLE_RE.test(r));

export const bookrunnerRows = (state: Pick<BdtState, 'parties'>): BookrunnerRow[] =>
  (state.parties ?? []).flatMap((p, index) => isManager(p) ? [{
    index, name: p.PartyName, role: (p.Roles ?? []).some(r => PASSIVE.test(r)) ? 'passive' as const : 'active' as const,
    isGlobalCoordinator: (p.Roles ?? []).includes('GLOBAL_COORDINATOR'),
  }] : []);
export const bookrunnerNames = (state: Pick<BdtState, 'parties'>): string => bookrunnerRows(state).map(b => b.name).filter(Boolean).join(', ');

const withParties = (state: BdtState, parties: BdtParty[]) => markGroup({ ...state, parties }, 'parties', parties.length > 0);

export function addBookrunner(state: BdtState, name: string, role: 'active' | 'passive', gc = false): BdtState {
  const PartyName = name.trim().replace(/\s+/g, ' ');
  if (!PartyName || bookrunnerRows(state).some(b => b.name.trim().toLowerCase() === PartyName.toLowerCase())) return state;
  const Roles = [role === 'active' ? 'JOINT_BOOKRUNNER' : 'CO_MANAGER', ...(gc ? ['GLOBAL_COORDINATOR'] : [])];
  return withParties(state, [...(state.parties ?? []), { PartyName, LEIIdentifier: '', Roles, Ratings: [] }]);
}

/** At least one bookrunner always remains; a party with other roles (e.g. guarantor) keeps those. */
export function removeBookrunner(state: BdtState, index: number): BdtState {
  const rows = bookrunnerRows(state);
  if (rows.length <= 1 || !rows.some(b => b.index === index)) return state;
  return withParties(state, state.parties.flatMap((p, i) => {
    if (i !== index) return [p];
    const Roles = p.Roles.filter(r => !MANAGER_ROLE_RE.test(r) && r !== 'PLACEMENT_AGENT');
    return Roles.length ? [{ ...p, Roles }] : [];
  }));
}

/** Changes the seat or coordinator role of one party; its name, LEI and other roles are untouched. */
export function editBookrunner(state: BdtState, index: number, patch: { role?: 'active' | 'passive'; isGlobalCoordinator?: boolean }): BdtState {
  const row = bookrunnerRows(state).find(b => b.index === index);
  if (!row) return state;
  let Roles = [...state.parties[index].Roles];
  if (patch.role && patch.role !== row.role) Roles = [patch.role === 'active' ? 'JOINT_BOOKRUNNER' : 'CO_MANAGER', ...Roles.filter(r => !SEAT.includes(r))];
  if (patch.isGlobalCoordinator === true && !row.isGlobalCoordinator) Roles = [...Roles, 'GLOBAL_COORDINATOR'];
  if (patch.isGlobalCoordinator === false && row.isGlobalCoordinator) {
    Roles = Roles.filter(r => r !== 'GLOBAL_COORDINATOR');
    if (!Roles.some(r => SEAT.includes(r))) Roles = ['JOINT_BOOKRUNNER', ...Roles];
  }
  return JSON.stringify(Roles) === JSON.stringify(state.parties[index].Roles) ? state
    : withParties(state, state.parties.map((p, i) => (i === index ? { ...p, Roles } : p)));
}

// ─── Registration (one tranche: Reg S category, 144A, SEC registered) ────────

const SR = 'IssuanceDataGroup/Issuance/SellingRestrictions/';
export const REGS_PATH = SR + 'REGS/RegSCode';
export const RULE144A_PATH = SR + 'RULE144A';
export const SEC_PATH = SR + 'SEC_Registered';
export const REGISTRATION_PATHS = [REGS_PATH, RULE144A_PATH, SEC_PATH];
const CATS = ['1', '2', '3'];
/** BDT needs the Reg S category, so each choice names it rather than guessing one. */
export const REGISTRATION_OPTIONS: CellOption[] = [
  ...CATS.map(c => ({ value: `REGS_CAT${c}`, label: `RegS only Cat ${c}` })),
  ...CATS.map(c => ({ value: `144A_REGS_CAT${c}`, label: `144A/RegS Cat ${c}` })),
  { value: '144A', label: '144A only' },
  { value: 'SEC', label: 'SEC registered' },
];

/** The matching choice, or the recorded parts in words when they do not form one. */
export function registrationValue(f: Record<string, string>): string {
  const regs = f[REGS_PATH] ?? '', rule = f[RULE144A_PATH] ?? '', sec = f[SEC_PATH] ?? '';
  const cat = regs.match(/^REGS_CAT([123])$/)?.[1];
  if (sec === 'true' && rule !== 'true' && !cat) return 'SEC';
  if (sec !== 'true') {
    if (rule === 'true' && cat) return `144A_REGS_CAT${cat}`;
    if (rule === 'true' && regs === 'REGS_NA') return '144A';
    if (rule === 'false' && cat) return `REGS_CAT${cat}`;
  }
  return [rule === 'true' && '144A', cat && `Reg S Cat ${cat}`, sec === 'true' && 'SEC registered', !cat && regs === 'REGS_NA' && 'Reg S not applicable', regs === 'REGS_NoCode' && 'Reg S, no code']
    .filter(Boolean).join(' + ');
}

export function registrationChanges(value: string): Record<string, string> | null {
  if (!value) return { [REGS_PATH]: '', [RULE144A_PATH]: '', [SEC_PATH]: '' };
  if (!REGISTRATION_OPTIONS.some(o => o.value === value)) return null;
  const cat = value.match(/CAT([123])$/)?.[1];
  return { [REGS_PATH]: cat ? `REGS_CAT${cat}` : 'REGS_NA', [RULE144A_PATH]: String(value.startsWith('144A')), [SEC_PATH]: String(value === 'SEC') };
}
