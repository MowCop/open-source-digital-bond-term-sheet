/**
 * Extra columns of the Deal term sheets table ("Add field").
 *
 * Columns are existing term-sheet fields only, from this allowlist. A tranche column edits
 * one tranche; a whole-deal column shows and edits the deal's one value on every row.
 * Types come from the BDT dictionary (FIELDS). The chosen columns, their order and the freeze
 * point are stored per deal in deal_workspace.table. Pure: no UI, no database.
 */
import { FIELDS } from './termsheet/index.js';
import { scopeOf, trancheFields } from './trancheFields';
import { trancheBdtState } from './trancheState';
import type { BdtState } from './bdt-bridge';
import { FIRST_CALL_PATH, REG_CAP_FIELDS } from './analytics/regulatoryCapital';
import { bookrunnerNames, ratingValue, registrationChanges, registrationValue, setRating, RATING_SCALE, REGISTRATION_OPTIONS, REGISTRATION_PATHS, type CellOption, type TableAgency } from './trancheDealCells';
import { rateFamily, type DealWorkspace, type RateType } from './dealWorkspace';

const I = 'IssuanceDataGroup/Issuance/';
const PR = 'IssuanceDataGroup/Product/';
const FX = PR + 'InterestPayment/FixedRatePayment/';
const FL = PR + 'InterestPayment/FloatingRatePayment/';

const ALLOWED: { group: string; paths: string[] }[] = [
  { group: 'Pricing', paths: [
    I + 'IssuePrice/Value', I + 'ReofferYield/Value', 'x:spreadSet', 'x:priceTalk', 'x:yieldTalk', 'x:sizeIndication',
    I + 'Proceeds/Net/Value', I + 'IndicationOfYield/Value',
    I + 'ReofferPrice/Value',
    I + 'ReofferSpreadToBenchmark/Value', I + 'ReofferSpreadToBenchmark/PriceType',
    I + 'ReofferSpreadtoMidSwapRate/Value', I + 'ReofferSpreadtoMidSwapRate/PriceType',
    I + 'Benchmark/Ticker/Ticker', I + 'Benchmark/Ticker/Source', I + 'Benchmark/Maturity/MaturityDate', I + 'Benchmark/InterestRate',
    I + 'Benchmark/Price/Price/Value', I + 'Benchmark/Price/Yield/Value',
    I + 'MidSwapRate/Rate/Value', I + 'MidSwapRate/Term/TermUnit', I + 'MidSwapRate/Term/TermPeriod', I + 'MidSwapRate/SwapDescription',
  ] },
  { group: 'Coupon and dates', paths: [
    FX + 'InterestRate', FX + 'InterestPayments/InterestPaymentFrequency', FX + 'InterestPayments/FirstPayment/PaymentDate',
    PR + 'Maturity/MaturityDate', FIRST_CALL_PATH, I + 'PricingDate', I + 'SettlementDate', PR + 'DayCountFraction', I + 'Redemption/FinalRedemptionPercentage',
  ] },
  { group: 'Floating rate', paths: [
    FL + 'Benchmark/BenchmarkCode', FL + 'Benchmark/Term/TermUnit', FL + 'Benchmark/Term/TermPeriod', FL + 'Spread/Value', FL + 'Spread/PriceType',
    FL + 'InterestPayments/InterestPaymentFrequency', FL + 'InterestPayments/FirstPayment/PaymentDate', FL + 'ResetDate',
    PR + 'InterestPayment/MinimumRate', PR + 'InterestPayment/MaximumRate',
  ] },
  { group: 'Ranking and registration', paths: [PR + 'StatusOfNote/Seniority', PR + 'StatusOfNote/Subordinated'] },
  { group: 'Other', paths: [
    'IssuanceDataGroup/SeriesTrancheClass/Series/SeriesIdentifier', I + 'SpecifiedDenomination/Value', I + 'IssuanceType',
    I + 'MinimumDenomination/Value', I + 'IntegralMultiples/Value', I + 'SellingRestrictions/REGS/RegSCode', I + 'SellingRestrictions/TEFRA/TefraCode', I + 'Proceeds/UseOfProceeds/UseOfProceedsPrimaryCategory',
  ] },
  { group: 'Whole deal', paths: ['x:settlementBasis', I + 'Listing/ListingVenue/Market', I + 'GoverningLaw/CountryCode', PR + 'InitialFormOfNote/LegalTitleFormOfNote', PR + 'DLTBondIndicator'] },
];

/** Whole-deal fields: one value, shown on every row. */
const DEAL_GROUP = 'Whole deal';
const YES_NO: CellOption[] = [{ value: 'true', label: 'Yes' }, { value: 'false', label: 'No' }];
const opts = (o: Record<string, string>): CellOption[] => Object.entries(o).map(([value, label]) => ({ value, label }));
const LAWS = opts({ GB: 'English', US: 'New York (US)', FR: 'French', DE: 'German', CH: 'Swiss', LU: 'Luxembourg', NL: 'Dutch', IE: 'Irish', IT: 'Italian', ES: 'Spanish', SA: 'Saudi', AE: 'UAE', HK: 'Hong Kong', SG: 'Singapore', JP: 'Japanese' });
const VENUES = opts({
  LONDON_STOCK_EXCHANGE: 'London', LUXEMBOURG_STOCK_EXCHANGE: 'Luxembourg', EURONEXT_DUBLIN: 'Euronext Dublin', EURONEXT_AMSTERDAM: 'Euronext Amsterdam', EURONEXT_PARIS: 'Euronext Paris',
  EURONEXT_BRUSSELS: 'Euronext Brussels', FRANKFURT_STOCK_EXCHANGE: 'Frankfurt', BORSA_ITALIANA: 'Borsa Italiana', SIX_SWISS_EXCHANGE: 'SIX Swiss', VIENNA_STOCK_EXCHANGE: 'Vienna',
  SINGAPORE_SGX: 'Singapore (SGX)', HONGKONG_STOCK_EXCHANGE: 'Hong Kong', NASDAQ_DUBAI: 'Nasdaq Dubai', INTERNATIONAL_STOCK_EXCHANGE: 'International (TISE)', NOT_LISTED: 'Not listed',
});
const BEARER = opts({ BEARER: 'Yes', REGISTERED: 'No, registered', DEMATERIALISED: 'No, dematerialised', BOOK_ENTRY: 'No, book entry', COLLECTIVE_DEBT_REGISTERED_CLAIM: 'No, collective debt claim' });
const RATING_COLUMNS: [TableAgency, string][] = [['MOODYS', "Moody's"], ['SNPG', 'S&P'], ['FITCH', 'Fitch']];
const agencyOf = (key: string) => key.startsWith('ratings.') ? key.slice(8) as TableAgency : null;
export const REGISTRATION_COLUMN = 'registration';
export const BOOKRUNNERS_COLUMN = 'bookrunners';

export interface TrancheColumn {
  /** Field path, or the key of a cell that stands for a list or several paths (trancheDealCells.ts). */
  p: string; label: string; group: string; rate?: RateType;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  fd?: any;
  /** One value for the deal: the same on every row, edited once. */
  deal?: true;
  options?: CellOption[];
  /** Other words the picker finds this field by. */
  search?: string;
  /** Edit rights this cell needs; absent = the path itself. */
  rights?: string[];
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const dictionary = new Map<string, any>([...(FIELDS as any[]), ...REG_CAP_FIELDS].map(f => [f.p, f]));
const rateOf = new Map<string, RateType | undefined>();
for (const rate of ['fixed', 'floating', 'zero'] as RateType[]) {
  for (const r of trancheFields(rate)) if (!rateOf.has(r.p) || !r.rate) rateOf.set(r.p, r.rate);
}

/** Wording and choices on top of the dictionary entry; the path and its stored values never change. */
const DISPLAY: Record<string, Partial<TrancheColumn>> = {
  [PR + 'Maturity/MaturityDate']: { search: 'Final maturity' },
  [I + 'SpecifiedDenomination/Value']: { search: 'Denoms' },
  [I + 'MinimumDenomination/Value']: { search: 'Denoms' },
  [I + 'IntegralMultiples/Value']: { search: 'Denoms' },
  [I + 'Benchmark/Price/Yield/Value']: { search: 'Benchmark rate' },
  [PR + 'StatusOfNote/Seniority']: { search: 'Rank Senior', options: opts({ SENIOR: 'Senior', SUPER_SENIOR: 'Super senior', MEZZANINE: 'Mezzanine', JUNIOR: 'Junior' }) },
  [PR + 'StatusOfNote/Subordinated']: { label: 'Subordinated', search: 'Rank', options: opts({ SUBORDINATED: 'Yes', UNSUBORDINATED: 'No' }) },
  'x:settlementBasis': { label: 'Settle', search: 'Settlement basis' },
  [I + 'Listing/ListingVenue/Market']: { label: 'Listing', search: 'Listing venue', options: VENUES },
  [I + 'GoverningLaw/CountryCode']: { options: LAWS },
  [PR + 'InitialFormOfNote/LegalTitleFormOfNote']: { label: 'Bearer', search: 'Legal title form', options: BEARER },
  [PR + 'DLTBondIndicator']: { label: 'DLT', search: 'Digital', options: YES_NO },
};

const COLUMNS: TrancheColumn[] = [
  ...ALLOWED.flatMap(g => g.paths.filter(p => dictionary.has(p)).map((p): TrancheColumn => ({
    p, label: String(dictionary.get(p).l), group: g.group, rate: rateOf.get(p), fd: dictionary.get(p),
    ...(g.group === DEAL_GROUP ? { deal: true as const } : {}), ...DISPLAY[p],
  }))),
  { p: REGISTRATION_COLUMN, label: 'Registration', group: 'Ranking and registration', options: REGISTRATION_OPTIONS, rights: REGISTRATION_PATHS, search: 'Selling restrictions RegS 144A SEC registered' },
  ...RATING_COLUMNS.map(([agency, label]): TrancheColumn => ({
    p: `ratings.${agency}`, label, group: DEAL_GROUP, deal: true, rights: ['group:ratings'], search: 'Rating',
    options: RATING_SCALE[agency].map(value => ({ value, label: value })),
  })),
  { p: BOOKRUNNERS_COLUMN, label: 'Bookrunners', group: DEAL_GROUP, deal: true, rights: ['group:parties'] },
];
const byPath = new Map(COLUMNS.map(c => [c.p, c]));

/** Every field that may be added as a column, in picker order. */
export const eligibleColumns = (): TrancheColumn[] => COLUMNS;
export const columnFor = (path: string): TrancheColumn | undefined => byPath.get(path);
/** A fixed-only or floating-only field has no cell on a tranche of another rate type. */
export const columnApplies = (path: string, rate: RateType): boolean => { const c = byPath.get(path); return !!c && (!c.rate || c.rate === rateFamily(rate)); };

export interface TableSettings { columns: string[]; frozen: number }

/** Display-only defaults; never materialize these into a workspace until its layout changes. */
export const DEFAULT_TABLE_COLUMNS = [I + 'IssuePrice/Value', I + 'ReofferYield/Value'];
export const hasSavedLayout = (ws: Pick<DealWorkspace, 'table'> | null | undefined): boolean => ws?.table != null;
/** Stored layouts win (including empty); unknown or repeated paths are dropped. */
export function tableSettings(ws: Pick<DealWorkspace, 'table'> | null | undefined): TableSettings {
  const raw = hasSavedLayout(ws) ? ws!.table! : { columns: DEFAULT_TABLE_COLUMNS };
  const columns = [...new Set(Array.isArray(raw?.columns) ? raw.columns.filter(p => typeof p === 'string' && byPath.has(p)) : [])];
  const n = Number(raw?.frozen);
  return { columns, frozen: Number.isInteger(n) ? Math.min(Math.max(n, 0), columns.length) : 0 };
}

function withSettings(ws: DealWorkspace, s: TableSettings): DealWorkspace {
  const { table: _old, ...rest } = ws;
  const frozen = Math.min(Math.max(s.frozen, 0), s.columns.length);
  return { ...rest, table: frozen ? { columns: s.columns, frozen } : { columns: s.columns } };
}

export function addColumn(ws: DealWorkspace, path: string): DealWorkspace {
  const s = tableSettings(ws);
  return !byPath.has(path) || s.columns.includes(path) ? ws : withSettings(ws, { ...s, columns: [...s.columns, path] });
}
export function removeColumn(ws: DealWorkspace, path: string): DealWorkspace {
  const s = tableSettings(ws); const i = s.columns.indexOf(path);
  return i < 0 ? ws : withSettings(ws, { columns: s.columns.filter(p => p !== path), frozen: i < s.frozen ? s.frozen - 1 : s.frozen });
}
/** Move within the added columns; the freeze point stays at the same position. */
export function moveColumn(ws: DealWorkspace, path: string, dir: -1 | 1): DealWorkspace {
  const s = tableSettings(ws); const i = s.columns.indexOf(path); const j = i + dir;
  if (i < 0 || j < 0 || j >= s.columns.length) return ws;
  const columns = [...s.columns]; [columns[i], columns[j]] = [columns[j], columns[i]];
  return withSettings(ws, { ...s, columns });
}
/** Number of added columns kept beside Tranche … Tenor; 0 = freeze all but the last (the default). */
export const setFrozen = (ws: DealWorkspace, frozen: number): DealWorkspace => withSettings(ws, { ...tableSettings(ws), frozen });
/** Pin a column and those before it, or release it and those after it. */
export function togglePin(ws: DealWorkspace, path: string): DealWorkspace {
  const s = tableSettings(ws); const i = s.columns.indexOf(path);
  return i < 0 ? ws : setFrozen(ws, i < s.frozen ? i : i + 1);
}

export const pinnedColumns = (s: TableSettings) => s.columns.slice(0, s.frozen);
/** The fields that take turns in the scrolling last column. */
export const slotColumns = (s: TableSettings) => s.columns.slice(s.frozen);
/** Step the scrolling column one field; it stops at either end. */
export const stepSlot = (index: number, dir: -1 | 1, count: number) => Math.min(Math.max(index + dir, 0), Math.max(count - 1, 0));

/** First field shown whole beside the freeze line (a sliver up to 24px may be hidden), so its heading and arrows are never cut off. */
export function slotIndexAt(offsets: number[], scrollLeft: number): number {
  const i = offsets.findIndex(x => x >= scrollLeft - 24);
  return i < 0 ? Math.max(offsets.length - 1, 0) : i;
}

// ─── Freeze line geometry (pixels) ───────────────────────────────────────────
/** Tranche … Tenor, one added field, and Add field + row icons. */
export const BASE_WIDTH = 660;
export const FIELD_WIDTH = 176;
export const END_WIDTH = 132;

/** Fields that may be frozen at this width: all when everything fits, else leaving one full field to scroll. */
export function maxFrozen(viewport: number, count: number): number {
  const room = viewport - BASE_WIDTH - END_WIDTH;
  if (count * FIELD_WIDTH <= room) return count;
  return Math.min(count, Math.max(0, Math.floor(room / FIELD_WIDTH) - 1));
}
/** Column edge nearest the pointer (x from the table's left edge); never left of Tenor. */
export const frozenFromPosition = (x: number, max: number): number => Math.min(Math.max(Math.round((x - BASE_WIDTH) / FIELD_WIDTH), 0), max);

/** The value All fields and the tranche panel show for this tranche. */
export function readCell(state: BdtState, ws: DealWorkspace, index: number, path: string): string {
  return cellValue(trancheBdtState(state, ws, index), path);
}
/** Same, from a tranche state already projected by trancheBdtState. */
export function cellValue(tranche: BdtState, path: string): string {
  const agency = agencyOf(path);
  if (agency) return ratingValue(tranche, agency);
  if (path === BOOKRUNNERS_COLUMN) return bookrunnerNames(tranche);
  if (path === REGISTRATION_COLUMN) return registrationValue(tranche.f);
  return tranche.f[path] ?? '';
}

const editMain = (state: BdtState, path: string, value: string): BdtState => {
  const f = { ...state.f };
  if (value) f[path] = value; else delete f[path];
  return { ...state, f };
};

/**
 * Edit one cell in the table's unsaved draft: a whole-deal value and Tranche A in the main
 * term sheet, a later tranche in its own values. Other tranches are never filled.
 */
export function editCell(state: BdtState, ws: DealWorkspace, index: number, path: string, value: string): { state: BdtState; ws: DealWorkspace } {
  const t = ws.tranches[index]; const column = byPath.get(path);
  if (!t || !column || !columnApplies(path, t.rateType) || path === BOOKRUNNERS_COLUMN) return { state, ws };
  const agency = agencyOf(path);
  if (agency) return { state: setRating(state, agency, value), ws };
  if (path === REGISTRATION_COLUMN) {
    const changes = registrationChanges(value);
    return changes ? Object.entries(changes).reduce((d, [p, v]) => editPath(d.state, d.ws, index, p, v), { state, ws }) : { state, ws };
  }
  return column.deal ? { state: editMain(state, path, value), ws } : editPath(state, ws, index, path, value);
}

function editPath(state: BdtState, ws: DealWorkspace, index: number, path: string, value: string): { state: BdtState; ws: DealWorkspace } {
  if (index === 0) return { state: editMain(state, path, value), ws };
  const values = { ...ws.tranches[index].values };
  // Where a term still starts from Tranche A, a cleared cell keeps an explicit blank so A's value does not come back.
  if (value || (scopeOf(path) !== 'own' && state.f[path])) values[path] = value; else delete values[path];
  return { state, ws: { ...ws, tranches: ws.tranches.map((x, i) => (i === index ? { ...x, values } : x)) } };
}
