/**
 * The six issuer segments the DTS splices the market into. One definition for profile selection,
 * Deal Checker rules, filters, EDGAR intake and Co-Pilot. Pure: no React or Cloud imports.
 */
export type IssuerSegment = 'financials' | 'corporates' | 'agency' | 'supranational' | 'sovereign' | 'muni';
/** `id` is the Analytics Service code; `code` is the value stored in the term sheet. */
export const ISSUER_SEGMENTS: { id: IssuerSegment; code: string; label: string; note: string }[] = [
  { id: 'financials', code: 'FINANCIALS', label: 'Financials', note: 'Banks, insurers and finance companies, including covered bonds' },
  { id: 'corporates', code: 'CORPORATES', label: 'Corporates', note: 'Non-bank' },
  { id: 'agency', code: 'AGENCIES', label: 'Agencies', note: 'State-owned or state-backed issuers within one sovereign state, for example KfW' },
  { id: 'supranational', code: 'SUPRANATIONALS', label: 'Supranationals', note: 'Owned by several states, for example EIB, World Bank' },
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
 * ICMA BDT is the default: the issuer's PartyType → segment. ICMA has no agency value, so NATIONAL maps to Agencies;
 * PROVINCE, STATE and COUNTY (e.g. German Länder, Canadian provinces, US states) stay in Munis.
 * A type that is empty or not listed gives no default: the segment is empty until the banker chooses.
 */
export const PARTY_TYPE_SEGMENT: Record<string, IssuerSegment | null> = {
  FINANCIALINSTITUTION: 'financials',
  CORPORATION: 'corporates',
  SUPRANATIONAL: 'supranational',
  SOVEREIGN: 'sovereign',
  MUNICIPAL: 'muni', PROVINCE: 'muni', STATE: 'muni', COUNTY: 'muni',
  NATIONAL: 'agency',
  PARTNERSHIP: 'corporates',
};

type State = { f: Record<string, unknown>; parties?: { Roles?: string[]; PartyType?: string }[] };
const STATUS = 'IssuanceDataGroup/Product/StatusOfNote/AdditionalStatusOfNote';
const MATURITY_TYPE = 'IssuanceDataGroup/Product/Maturity/MaturityType';
export const segmentLabel = (s: IssuerSegment | null | undefined) => ISSUER_SEGMENTS.find(x => x.id === s)?.label ?? '';
export const segmentFromCode = (v: unknown): IssuerSegment | null => {
  const t = String(v ?? '').trim().toUpperCase();
  return ISSUER_SEGMENTS.find(s => s.code === t || s.id.toUpperCase() === t)?.id ?? null;
};
/** The former combined "Agencies and Supranationals" value (field code or service code "ssa"); never offered or sent any more. */
export const isCombinedSegment = (v: unknown) => ['AGENCIES_AND_SUPRANATIONALS', 'SSA'].includes(String(v ?? '').trim().toUpperCase());
/** The deal's segment: the entered field, else the issuer's party type where that is unambiguous, else none. */
export function issuerSegment(state: State): { segment: IssuerSegment; source: 'entered' | 'party type' } | null {
  const entered = segmentFromCode(state.f[SEGMENT_PATH]);
  if (entered) return { segment: entered, source: 'entered' };
  const issuer = (state.parties ?? []).find(p => (p.Roles ?? []).includes('ISSUER'));
  const fromType = PARTY_TYPE_SEGMENT[String(issuer?.PartyType ?? '').toUpperCase()];
  // A deal recorded with the former combined value is split by the issuer's party type, or left for review.
  if (isCombinedSegment(state.f[SEGMENT_PATH])) return fromType === 'agency' || fromType === 'supranational' ? { segment: fromType, source: 'party type' } : null;
  return fromType ? { segment: fromType, source: 'party type' } : null;
}
/** Covered bond, from the existing BDT "Regulatory capital label" (COVERED / STRUCTURED_COVERED). */
export const isCoveredBond = (f: Record<string, unknown>) => /^(STRUCTURED_)?COVERED$/.test(String(f[STATUS] ?? '').trim());
/** Show the extended maturity date for covered bonds and extendible maturities. */
export const showsExtendedMaturity = (f: Record<string, unknown>) => isCoveredBond(f) || String(f[MATURITY_TYPE] ?? '') === 'EXTENDIBLE' || !!String(f[EXTENDED_MATURITY_PATH] ?? '').trim();

/** The ICMA default: the issuer's BDT PartyType and the segment it maps to; null when the type is empty or unknown. */
export function partyTypeDefault(state: State): { partyType: string; segment: IssuerSegment } | null {
  const issuer = (state.parties ?? []).find(p => (p.Roles ?? []).includes('ISSUER'));
  const partyType = String(issuer?.PartyType ?? '').trim().toUpperCase();
  const segment = PARTY_TYPE_SEGMENT[partyType];
  return segment ? { partyType, segment } : null;
}
/** A banker's entered segment that differs from the ICMA default; the key names the exact combination that was dismissed. */
export function segmentOverride(state: State): { entered: IssuerSegment; partyType: string; standard: IssuerSegment; key: string } | null {
  const entered = segmentFromCode(state.f[SEGMENT_PATH]), def = partyTypeDefault(state);
  if (!entered || !def || entered === def.segment) return null;
  return { entered, partyType: def.partyType, standard: def.segment, key: `issuer-segment|${ISSUER_SEGMENTS.find(s => s.id === entered)!.code}|${def.partyType}` };
}

/** Segment rules that need no arithmetic. */
export function segmentChecks(state: State): { l: 'warn'; t: string; d: string; path?: string; dismissKey?: string }[] {
  const seg = issuerSegment(state), override = segmentOverride(state);
  // Never blocks: one amber item the banker can dismiss on the record.
  const differs = override ? [{ l: 'warn' as const, t: `Issuer segment ${segmentLabel(override.entered)} differs from ICMA party type default (${override.partyType} → ${segmentLabel(override.standard)})`, d: 'The entered segment is used.', path: SEGMENT_PATH, dismissKey: override.key }] : [];
  if (!seg && isCombinedSegment(state.f[SEGMENT_PATH]))
    return [{ l: 'warn', t: 'Issuer segment: choose Agencies or Supranationals', d: 'Recorded as Agencies and Supranationals, now two segments; the issuer party type does not say which.', path: SEGMENT_PATH }];
  if (isCoveredBond(state.f) && seg && seg.segment !== 'financials')
    return [...differs, { l: 'warn', t: 'Covered bond with a non-financial issuer segment', d: `Issuer segment is ${segmentLabel(seg.segment)}; covered bonds belong to Financials.` }];
  return differs;
}
/** Deals of one segment (list filters). */
export const inSegment = (state: State, segment: IssuerSegment | 'all') => segment === 'all' || issuerSegment(state)?.segment === segment;
