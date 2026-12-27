/**
 * Extra columns of the Deal term sheets table ("Add field").
 *
 * Columns are existing per-tranche term-sheet fields only: this allowlist picks
 * paths that trancheFields already holds per tranche, and labels/types come from
 * the BDT dictionary (FIELDS). The chosen columns, their order and the freeze
 * point are stored per deal in deal_workspace.table. Pure: no UI, no database.
 */
import { FIELDS } from './termsheet/index.js';
import { trancheFields } from './trancheFields';
import { trancheBdtState } from './trancheState';
import type { BdtState } from './bdt-bridge';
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
    PR + 'Maturity/MaturityDate', I + 'PricingDate', I + 'SettlementDate', PR + 'DayCountFraction', I + 'Redemption/FinalRedemptionPercentage',
  ] },
  { group: 'Floating rate', paths: [
    FL + 'Benchmark/BenchmarkCode', FL + 'Benchmark/Term/TermUnit', FL + 'Benchmark/Term/TermPeriod', FL + 'Spread/Value', FL + 'Spread/PriceType',
    FL + 'InterestPayments/InterestPaymentFrequency', FL + 'InterestPayments/FirstPayment/PaymentDate', FL + 'ResetDate',
    PR + 'InterestPayment/MinimumRate', PR + 'InterestPayment/MaximumRate',
  ] },
  { group: 'Other', paths: [
    'IssuanceDataGroup/SeriesTrancheClass/Series/SeriesIdentifier', I + 'SpecifiedDenomination/Value', I + 'IssuanceType',
    I + 'SellingRestrictions/REGS/RegSCode', I + 'SellingRestrictions/TEFRA/TefraCode', I + 'Proceeds/UseOfProceeds/UseOfProceedsPrimaryCategory',
  ] },
];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export interface TrancheColumn { p: string; label: string; group: string; rate?: RateType; fd: any }

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const dictionary = new Map<string, any>((FIELDS as any[]).map(f => [f.p, f]));
const rateOf = new Map<string, RateType | undefined>();
for (const rate of ['fixed', 'floating', 'zero'] as RateType[]) {
  for (const r of trancheFields(rate)) if (!rateOf.has(r.p) || !r.rate) rateOf.set(r.p, r.rate);
}

const COLUMNS: TrancheColumn[] = ALLOWED.flatMap(g => g.paths
  .filter(p => dictionary.has(p))
  .map(p => ({ p, label: String(dictionary.get(p).l), group: g.group, rate: rateOf.get(p), fd: dictionary.get(p) })));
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

/** First field at or beyond the leading viewport edge, with pixel-rounding tolerance. */
export function slotIndexAt(offsets: number[], scrollLeft: number): number {
  if (!offsets.length) return 0;
  const i = offsets.findIndex(x => x >= scrollLeft - 1);
  return i < 0 ? offsets.length - 1 : i;
}

/** The value All fields and the tranche panel show for this tranche. */
export const readCell = (state: BdtState, ws: DealWorkspace, index: number, path: string): string =>
  trancheBdtState(state, ws, index).f[path] ?? '';

/**
 * Edit one cell in the table's unsaved draft: Tranche A in the main term sheet,
 * a later tranche in its own values. Other tranches are never filled.
 */
export function editCell(state: BdtState, ws: DealWorkspace, index: number, path: string, value: string): { state: BdtState; ws: DealWorkspace } {
  const t = ws.tranches[index];
  if (!t || !byPath.has(path) || !columnApplies(path, t.rateType)) return { state, ws };
  if (index === 0) {
    const f = { ...state.f };
    if (value) f[path] = value; else delete f[path];
    return { state: { ...state, f }, ws };
  }
  const values = { ...t.values };
  // A later tranche keeps an explicit blank where clearing would otherwise bring back Tranche A's value.
  if (value || state.f[path]) values[path] = value; else delete values[path];
  return { state, ws: { ...ws, tranches: ws.tranches.map((x, i) => (i === index ? { ...x, values } : x)) } };
}
