/**
 * The five issuer segments the DTS splices the market into. One definition for profile selection,
 * Deal Checker rules, filters, EDGAR intake and Co-Pilot. Pure: no React or Cloud imports.
 */
export type IssuerSegment = 'financials' | 'corporates' | 'ssa' | 'sovereign' | 'muni';
/** `id` is the Analytics Service code; `code` is the value stored in the term sheet. */
export const ISSUER_SEGMENTS: { id: IssuerSegment; code: string; label: string; note: string }[] = [
  { id: 'financials', code: 'FINANCIALS', label: 'Financials', note: 'Banks, insurers and finance companies, including covered bonds' },
  { id: 'corporates', code: 'CORPORATES', label: 'Corporates', note: 'Non-bank' },
  { id: 'ssa', code: 'AGENCIES_AND_SUPRANATIONALS', label: 'Agencies and Supranationals', note: 'For example EIB, World Bank, KfW' },
  { id: 'sovereign', code: 'SOVEREIGNS', label: 'Sovereigns', note: '' },
  { id: 'muni', code: 'MUNIS', label: 'Munis', note: 'Including local and regional government' },
];
/** Deal-level segment field (app envelope; BDT 2.0 has no segment element). The banker's entry wins over the issuer's party type. */
export const SEGMENT_PATH = 'x:issuerSegment';
/** Scheduled extension date of a soft-bullet covered bond (app envelope; BDT 2.0 has only MaturityType EXTENDIBLE). */
export const EXTENDED_MATURITY_PATH = 'x:extendedMaturityDate';
export const SEGMENT_FIELD = { sec: 'parties', p: SEGMENT_PATH, l: 'Issuer segment', t: 'sel', e: ISSUER_SEGMENTS.map(s => s.code), ext: 1, from: 1, req: 0 };
export const EXTENDED_MATURITY_FIELD = { sec: 'interest', p: EXTENDED_MATURITY_PATH, l: 'Extended maturity date', t: 'date', ext: 1, from: 1, req: 0 };

/**
 * BDT PartyType of the issuer → segment. `null` = ambiguous: no segment is assumed, the banker chooses.
 * Agencies have no BDT party type, so they are always chosen in the segment field.
 */
export const PARTY_TYPE_SEGMENT: Record<string, IssuerSegment | null> = {
  FINANCIALINSTITUTION: 'financials',
  CORPORATION: 'corporates',
  SUPRANATIONAL: 'ssa',
  SOVEREIGN: 'sovereign',
  MUNICIPAL: 'muni', PROVINCE: 'muni', STATE: 'muni', COUNTY: 'muni',
  NATIONAL: null,     // national government (Sovereigns) or national agency (Agencies and Supranationals): not decided
  PARTNERSHIP: null,  // Corporates or Financials: not decided
};

type State = { f: Record<string, unknown>; parties?: { Roles?: string[]; PartyType?: string }[] };
const STATUS = 'IssuanceDataGroup/Product/StatusOfNote/AdditionalStatusOfNote';
const MATURITY_TYPE = 'IssuanceDataGroup/Product/Maturity/MaturityType';
export const segmentLabel = (s: IssuerSegment | null | undefined) => ISSUER_SEGMENTS.find(x => x.id === s)?.label ?? '';
export const segmentFromCode = (v: unknown): IssuerSegment | null => {
  const t = String(v ?? '').trim().toUpperCase();
  return ISSUER_SEGMENTS.find(s => s.code === t || s.id.toUpperCase() === t)?.id ?? null;
};
/** The deal's segment: the entered field, else the issuer's party type where that is unambiguous, else none. */
export function issuerSegment(state: State): { segment: IssuerSegment; source: 'entered' | 'party type' } | null {
  const entered = segmentFromCode(state.f[SEGMENT_PATH]);
  if (entered) return { segment: entered, source: 'entered' };
  const issuer = (state.parties ?? []).find(p => (p.Roles ?? []).includes('ISSUER'));
  const fromType = PARTY_TYPE_SEGMENT[String(issuer?.PartyType ?? '').toUpperCase()];
  return fromType ? { segment: fromType, source: 'party type' } : null;
}
/** Covered bond, from the existing BDT "Regulatory capital label" (COVERED / STRUCTURED_COVERED). */
export const isCoveredBond = (f: Record<string, unknown>) => /^(STRUCTURED_)?COVERED$/.test(String(f[STATUS] ?? '').trim());
/** Show the extended maturity date for covered bonds and extendible maturities. */
export const showsExtendedMaturity = (f: Record<string, unknown>) => isCoveredBond(f) || String(f[MATURITY_TYPE] ?? '') === 'EXTENDIBLE' || !!String(f[EXTENDED_MATURITY_PATH] ?? '').trim();

/** Segment rules that need no arithmetic. */
export function segmentChecks(state: State): { l: 'warn'; t: string; d: string }[] {
  const seg = issuerSegment(state);
  if (isCoveredBond(state.f) && seg && seg.segment !== 'financials')
    return [{ l: 'warn', t: 'Covered bond with a non-financial issuer segment', d: `Issuer segment is ${segmentLabel(seg.segment)}; covered bonds belong to Financials.` }];
  return [];
}
/** Deals of one segment (list filters). */
export const inSegment = (state: State, segment: IssuerSegment | 'all') => segment === 'all' || issuerSegment(state)?.segment === segment;
