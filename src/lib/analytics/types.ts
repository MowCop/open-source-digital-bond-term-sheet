/** IssuePort Analytics Service contract 1.4.0 (service v0.5.0). Day counts are sent as the ICMA BDT DayCount codes, unchanged; the canonical name used comes back in conventions.day_count. Pure types: no React, no Cloud imports. */
export type ProfileId = 'USD-SEC-CORP' | 'USD-SSA' | 'USD-MUNI' | 'EUR-EUROBOND' | 'EUR-COVERED' | 'GBP-EUROBOND';
export const PROFILES: { id: ProfileId; label: string }[] = [
  { id: 'USD-SEC-CORP', label: 'USD SEC-registered corporate' },
  { id: 'USD-SSA', label: 'USD SSA' },
  { id: 'USD-MUNI', label: 'USD muni' },
  { id: 'EUR-EUROBOND', label: 'EUR Eurobond' },
  { id: 'EUR-COVERED', label: 'EUR covered bond' },
  { id: 'GBP-EUROBOND', label: 'GBP Eurobond' },
];
export type SpreadBasis = 'government' | 'mid_swaps' | 'floating';
export const SCENARIOS_BP = [-10, -5, 5, 10];

export interface AnalyticsRequest {
  request_id: string;
  /** Only a banker's override. Omitted, the service picks the default from segment + currency. */
  profile_id?: ProfileId;
  issuer_segment?: import('../issuerSegments').IssuerSegment;
  currency?: string;
  /** Financials only. */
  covered_bond?: boolean;
  /** Soft-bullet covered bonds. */
  extended_maturity_date?: string;
  /** Insurer and bank capital / eligible liabilities (financials): only when regime and tier are set. */
  regulatory_capital?: import('./regulatoryCapital').RegulatoryCapitalInput;
  /** Perpetuals omit maturity_date; regulatory_capital.first_call_date is required by the service. */
  perpetual?: boolean;
  coupon_type: 'fixed' | 'floating';
  spread_basis?: SpreadBasis;
  pricing_date?: string; settlement_date?: string; maturity_date?: string; first_coupon_date?: string;
  face_amount?: number; fees_pct?: number;
  reference_rate?: number; spread_bp?: number; reoffer_yield?: number; coupon?: number; issue_price?: number;
  overrides?: { day_count?: string; frequency?: number; settlement_days?: number; calendars?: string[] };
  scenarios_bp: number[];
}
export type FieldName = 'settlement_date' | 'first_coupon_date' | 'tenor_years' | 'reference_rate' | 'spread_bp' | 'reoffer_yield'
  | 'coupon' | 'issue_price' | 'issue_price_rounded' | 'modified_duration' | 'dv01' | 'gross_proceeds' | 'net_proceeds';
export interface AnalyticsField {
  value: number | string | null;
  source: 'entered' | 'calculated';
  status: 'ok' | 'disagree' | 'pending' | 'not_applicable';
  calculated_value?: number | string | null;
  note?: string;
}
export interface ScheduleRow { accrual_start: string; accrual_end: string; unadjusted_payment: string; payment_date: string; adjusted: boolean; reason?: string | null }
export interface ServiceCheck { id: string; level: 'red' | 'amber' | 'info'; message: string }
export interface Scenario { spread_move_bp: number; reoffer_yield: number | null; price: number | null }
export interface AnalyticsStamp {
  contract_version?: string; service_version?: string; engine?: string; engine_version?: string; image_digest?: string;
  profile_id?: string; profiles_version?: string; calendar_version?: string; input_hash?: string; request_id?: string;
}
export interface AnalyticsResponse {
  fields: Partial<Record<FieldName, AnalyticsField>>;
  schedule: ScheduleRow[];
  checks: ServiceCheck[];
  scenarios: Scenario[];
  conventions: Record<string, unknown>;
  regulatory_capital?: import('./regulatoryCapital').RegulatoryCapitalResult | null;
  stamp: AnalyticsStamp;
}
export type UnavailableReason = 'not_configured' | 'timeout' | 'unreachable' | 'upstream_error' | 'unauthorized';
/** What the DTS knows about one tranche. `idle` = nothing to calculate (no profile or no inputs). */
export type AnalyticsResult =
  | { state: 'idle' }
  | { state: 'loading' }
  | { state: 'ok'; response: AnalyticsResponse; at: string }
  | { state: 'unavailable'; reason: UnavailableReason }
  | { state: 'invalid'; detail: string }
  /** The service has no default profile for this segment and currency: the banker picks one. */
  | { state: 'no_profile'; detail: string };
export const IDLE: AnalyticsResult = { state: 'idle' };
export const LOADING: AnalyticsResult = { state: 'loading' };
/** What the adapter returns to the browser. */
export type AdapterReply =
  | { ok: true; response: AnalyticsResponse; edge_ms: number; recorded?: boolean }
  | { unavailable: true; reason: UnavailableReason; edge_ms?: number; recorded?: boolean }
  | { invalid: true; detail: string; edge_ms?: number; recorded?: boolean };
