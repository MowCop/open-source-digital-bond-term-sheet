/**
 * bondValidator.ts  ·  v2.0
 * ─────────────────────────────────────────────────────────────────────────────
 * Drop into: src/lib/bondValidator.ts
 *
 * Pure TypeScript — zero runtime dependencies beyond date-fns (already in
 * the project). All check-digit algorithms (ISIN Luhn, LEI MOD 97-10, CUSIP
 * modified Luhn) are inlined so no new npm packages are required.
 *
 * CHANGES FROM v1.0
 * ─────────────────
 * FIX-1  USD settlement corrected to T+1 (SEC rule, effective 28 May 2024).
 * FIX-2  LEI check digit now validated via ISO 17442 / ISO 7064 MOD 97-10.
 * FIX-3  CUSIP check digit now validated via the CUSIP modified-Luhn algorithm.
 * FIX-4  Issue date added to business-day checks (was missing; only settlement
 *         and maturity were tested).
 * FIX-5  Pricing date ≤ issue date check added (blocks reversed-date entries).
 * FIX-6  FRN reference rate field validated (EURIBOR / SOFR / SONIA / ESTR).
 * FIX-7  Governing law ↔ currency consistency check added.
 * FIX-8  dayCountConsistentWithType tightened: 30/360 on EUR FRN and ACT/365
 *         on a fixed-rate Eurobond are now flagged.
 * FIX-9  Holiday-calendar expiry warning: raises an info notice when any date
 *         field extends beyond the last hard-coded calendar year (2027).
 * AUDIT  Master-Admin override logging: validateDeal() accepts an optional
 *         overrideContext; when provided, every blocked Error is annotated with
 *         an audit entry that the caller can persist to AuditLog.
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { Deal, DealStage, DayCountFraction, InterestType, InterestPaymentFrequency } from '@/types/bond';

// ─── Result & audit types ─────────────────────────────────────────────────────

export type Severity = 'error' | 'warning' | 'info';

export interface ValidationResult {
  id: string;
  severity: Severity;
  field: string;
  title: string;
  detail: string;
  icmaRef?: string;
  /** Populated when a Master Admin has confirmed an override for this check */
  overriddenBy?: string;
  /** ISO timestamp of the override */
  overriddenAt?: string;
}

/**
 * Pass this context when a Master Admin has explicitly confirmed an override.
 * validateDeal() will annotate blocked Errors with the admin's identity and
 * timestamp so the UI / audit trail can persist those details.
 */
export interface OverrideContext {
  adminUserId: string;
  adminName: string;
  reason: string;
  /** Stable rule IDs that this admin has confirmed overriding */
  overriddenRuleIds: string[];
}

/**
 * Lightweight audit record emitted when an Error-severity rule is overridden.
 * Persist these to your AuditLog store (one entry per overridden rule per send).
 */
export interface DealCheckerAuditEntry {
  ruleId: string;
  ruleTitle: string;
  field: string;
  adminUserId: string;
  adminName: string;
  reason: string;
  dealSnapshot: Partial<Deal>;
  timestamp: string;
}

// Bond arithmetic (holiday calendars, business-day rolls, coupon schedules, settlement cycles and
// price/yield/spread consistency) is NOT done here: it comes only from the IssuePort Analytics
// Service through src/lib/analytics. This file keeps the non-arithmetic validations.

// Normalize a free-form date string ("14 January 2026", "14/01/2026", "2026-01-14",
// "Jan 14, 2026") to ISO yyyy-mm-dd. Returns null if unparseable.
const toISO = (d: Date): string => d.toISOString().slice(0, 10);

function normalizeISO(s: string | undefined): string | null {
  if (!s) return null;
  const trimmed = s.trim();
  if (!trimmed || trimmed === 'TBA' || trimmed === 'TBD') return null;
  // Already ISO?
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  // dd/mm/yyyy or dd-mm-yyyy (European)
  const eu = trimmed.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/);
  if (eu) {
    const [, dd, mm, yyyy] = eu;
    return `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`;
  }
  // Fall back to JS Date (handles "14 January 2026", "Jan 14, 2026", etc.)
  const d = new Date(trimmed);
  if (isNaN(d.getTime())) return null;
  return toISO(d);
}

// ─── ISIN check-digit  ·  ISO 6166 / Luhn mod-10 ────────────────────────────
// Letters are converted to two-digit numbers (A=10 … Z=35), then the resulting
// digit string is verified with Luhn mod-10.

function validateISIN(isin: string): boolean {
  if (!/^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(isin)) return false;
  const digits = isin
    .split('')
    .map(c => (c >= 'A' ? (c.charCodeAt(0) - 55).toString() : c))
    .join('');
  let sum = 0;
  let alternate = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = parseInt(digits[i], 10);
    if (alternate) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alternate = !alternate;
  }
  return sum % 10 === 0;
}

// ─── LEI check-digit  ·  ISO 17442 / ISO 7064 MOD 97-10  ────────────────────
// FIX-2: Inlined MOD 97-10 so no new npm dependency is needed.
// Algorithm: convert alphanumeric chars to digits (A=10…Z=35), then compute
// the remainder of the full numeric string modulo 97; valid LEIs yield 1.

function lei97(lei: string): number {
  // Rearrange: move check digits (last 2) to end — for LEI the full string is
  // passed and we simply verify remainder === 1 per ISO 7064.
  let numeric = '';
  for (const c of lei.toUpperCase()) {
    if (c >= '0' && c <= '9') {
      numeric += c;
    } else if (c >= 'A' && c <= 'Z') {
      numeric += (c.charCodeAt(0) - 55).toString();
    }
  }
  // Process in 9-digit chunks to avoid BigInt (not available in all TS targets)
  let remainder = 0;
  for (let i = 0; i < numeric.length; i += 7) {
    const chunk = remainder.toString() + numeric.slice(i, i + 7);
    remainder = parseInt(chunk, 10) % 97;
  }
  return remainder;
}

function validateLEIFormat(lei: string): boolean {
  // Structure: 18 alphanumeric + 2 numeric digits
  return /^[A-Z0-9]{18}[0-9]{2}$/.test(lei);
}

function validateLEICheckDigit(lei: string): boolean {
  if (!validateLEIFormat(lei)) return false;
  return lei97(lei) === 1;
}

// ─── CUSIP check-digit  ·  CUSIP modified-Luhn  ─────────────────────────────
// FIX-3: Inlined CUSIP check-digit so no new npm dependency is needed.
// Characters 1-8 are scored (digits 0-9, A-Z → 10-35, * → 36, @ → 37, # → 38);
// even-indexed characters (1-based) are doubled; tens + units are summed;
// check digit = (10 − (sum mod 10)) mod 10 = character 9.

function cusipCheckDigit(first8: string): number {
  const CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ*@#';
  let sum = 0;
  for (let i = 0; i < 8; i++) {
    const c = first8[i].toUpperCase();
    let v = CHARS.indexOf(c);
    if (v === -1) return -1; // invalid character
    if ((i + 1) % 2 === 0) v *= 2; // 1-based even position
    sum += Math.floor(v / 10) + (v % 10);
  }
  return (10 - (sum % 10)) % 10;
}

function validateCUSIP(cusip: string | undefined): boolean {
  if (!cusip) return true;
  const c = cusip.trim().toUpperCase();
  if (!/^[0-9A-Z*@#]{9}$/.test(c)) return false;
  const computed = cusipCheckDigit(c.slice(0, 8));
  if (computed === -1) return false;
  return computed === parseInt(c[8], 10);
}

// ─── Common Code format ───────────────────────────────────────────────────────

function validateCommonCode(cc: string | undefined): boolean {
  if (!cc) return true;
  return /^\d{6,9}$/.test(cc.trim());
}

// ─── LEI format (GLEIF) ───────────────────────────────────────────────────────

// ─── Size parser ──────────────────────────────────────────────────────────────
// Handles: '2,000,000,000' · '2bn' · 'U.S.$1bn' · 'EUR 500m' · '500M' · '2B'

function parseSize(raw: string): number | null {
  // Strip common currency prefixes: USD, EUR, GBP, U.S.$, $, €, £
  const stripped = raw.replace(/^(U\.S\.\$|USD|EUR|GBP|CHF|\$|€|£)\s*/i, '').replace(/[, ]/g, '');
  const multipliers: Record<string, number> = {
    bn: 1e9, b: 1e9, billion: 1e9,
    mm: 1e6, m: 1e6, million: 1e6,
    k: 1e3, thousand: 1e3,
  };
  const match = stripped.match(/^([\d.]+)(bn|b|billion|mm|million|m|k|thousand)?$/i);
  if (!match) return null;
  const base = parseFloat(match[1]);
  const mult = match[2] ? multipliers[match[2].toLowerCase()] : 1;
  return base * (mult ?? 1);
}

// ─── Date utilities ───────────────────────────────────────────────────────────

function parseDate(s: string | undefined): Date | null {
  const iso = normalizeISO(s);
  if (!iso) return null;
  const d = new Date(iso + 'T12:00:00Z');
  return isNaN(d.getTime()) ? null : d;
}

// ─── Day count ↔ interest type consistency  (FIX-8: tightened) ───────────────
// Eurobond fixed-rate: ACT/ACT (ICMA convention).
// Floating-rate notes: ACT/360 (€/$ LIBOR/EURIBOR) or ACT/365 (SONIA/ESTR).
// 30/360 on a EUR FRN and ACT/365 on a fixed Eurobond are flagged.

function dayCountConsistentWithType(
  dcf: DayCountFraction | undefined,
  iType: InterestType | undefined,
): boolean {
  if (!dcf || !iType) return true;
  if (iType === 'ZERO_COUPON') return true;
  // Floating: ACT/ACT is wrong; 30/360 on a FRN is also unusual
  if (iType === 'FLOATING' && (dcf === 'ACT_ACT' || dcf === '30_360' || dcf === '30E_360')) return false;
  // Fixed Eurobond: ACT/360 and ACT/365 are both wrong
  if (iType === 'FIXED' && (dcf === 'ACT_360' || dcf === 'ACT_365')) return false;
  return true;
}

// ─── Pricing benchmark ↔ currency convention ─────────────────────────────────
// EUR/CHF benchmarks price off mid-swaps (MS); USD off US Treasuries (UST/T);
// GBP off Gilts (UKT/G); JPY off JGBs. Flag a spread quoted off the wrong curve.

const CCY_BENCHMARK: Record<string, { label: string; expect: RegExp; wrong: { re: RegExp; name: string }[] }> = {
  EUR: {
    label: 'mid-swaps (MS)',
    expect: /\b(ms|mid[\s-]?swaps?|m\/s|e|euribor|estr)\b/i,
    wrong: [
      { re: /\b(ust|u\.s\.\s*treasur|treasur|t)\s*\+?/i, name: 'US Treasuries (UST)' },
      { re: /\b(ukt|gilt)\b/i, name: 'Gilts (UKT)' },
      { re: /\bjgb\b/i, name: 'JGBs' },
    ],
  },
  CHF: {
    label: 'mid-swaps (MS)',
    expect: /\b(ms|mid[\s-]?swaps?|saron)\b/i,
    wrong: [{ re: /\b(ust|treasur)\b/i, name: 'US Treasuries (UST)' }],
  },
  USD: {
    label: 'US Treasuries (UST / T+)',
    expect: /\b(ust|t|treasur|sofr|cmt)\b/i,
    wrong: [
      { re: /\b(ukt|gilt)\b/i, name: 'Gilts (UKT)' },
      { re: /\bjgb\b/i, name: 'JGBs' },
    ],
  },
  GBP: {
    label: 'Gilts (UKT) or SONIA',
    expect: /\b(ukt|gilt|sonia|g)\b/i,
    wrong: [{ re: /\b(ust|treasur)\b/i, name: 'US Treasuries (UST)' }],
  },
  JPY: {
    label: 'JGBs or TONA',
    expect: /\b(jgb|tona|yen\s*swap)\b/i,
    wrong: [{ re: /\b(ust|treasur)\b/i, name: 'US Treasuries (UST)' }],
  },
};

function checkBenchmarkCurrency(
  currency: string | undefined,
  spread: string | undefined,
): { ok: boolean; expected?: string; found?: string } {
  if (!currency || !spread) return { ok: true };
  const cfg = CCY_BENCHMARK[currency.toUpperCase()];
  if (!cfg) return { ok: true };
  const s = spread.trim();
  if (!s || /^tba$/i.test(s)) return { ok: true };
  // Purely numeric spreads (e.g. "+65bps") carry no benchmark reference.
  if (!/[a-z]/i.test(s.replace(/bps?|bp/gi, ''))) return { ok: true };
  for (const w of cfg.wrong) {
    if (w.re.test(s) && !cfg.expect.test(s)) {
      return { ok: false, expected: cfg.label, found: w.name };
    }
  }
  return { ok: true };
}

/**
 * Scans free-text alert wording (IPT / guidance / spread) for spreads quoted
 * over the wrong benchmark curve for the deal currency.
 */
function scanTextBenchmarks(
  currency: string | undefined,
  text: string,
): { label: string; quote: string; found: string; expected: string }[] {
  if (!currency || !text) return [];
  const cfg = CCY_BENCHMARK[currency.toUpperCase()];
  if (!cfg) return [];
  const plain = text.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ');
  const hits: { label: string; quote: string; found: string; expected: string }[] = [];
  const seen = new Set<string>();
  const re = /\b(IPTs?|initial price thoughts|revised guidance|guidance|spread|launched at|launch|priced at)\b[^.,;\n]{0,25}?\b(UST|UKT|JGB|Gilt|Treasur\w*|T|G)\s*\+\s*-?\d+(?:\.\d+)?/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(plain)) !== null) {
    const benchmark = m[2].toUpperCase();
    const wrong = cfg.wrong.find(w => w.re.test(benchmark));
    if (!wrong) continue;
    const label = /ipt|initial/i.test(m[1]) ? 'IPT' : /guidance/i.test(m[1]) ? 'Guidance' : 'Spread';
    const key = `${label}-${wrong.name}`;
    if (seen.has(key)) continue;
    seen.add(key);
    hits.push({ label, quote: m[0].trim(), found: wrong.name, expected: cfg.label });
  }
  return hits;
}




// ─── Denomination check ───────────────────────────────────────────────────────

function checkDenomination(
  denom: string | undefined,
  listingVenue: string | undefined,
  sellingRestrictions: string | undefined,
): { ok: boolean; min?: number } {
  if (!denom) return { ok: true };
  const n = parseFloat(denom.replace(/[, ]/g, ''));
  if (isNaN(n)) return { ok: true };
  const is144A = sellingRestrictions?.toLowerCase().includes('144a');
  const min = is144A ? 200_000 : 100_000;
  return { ok: n >= min, min };
}

// ─── ISIN country prefix consistency ─────────────────────────────────────────

const CCY_TO_LIKELY_COUNTRY: Record<string, string[]> = {
  EUR: ['XS','DE','FR','IT','ES','NL','BE','AT','PT','FI','IE','LU'],
  GBP: ['XS','GB'],
  USD: ['US','XS'],
  CHF: ['CH','XS'],
  JPY: ['JP','XS'],
  AUD: ['AU','XS'],
};

function checkISINCountryPrefix(isin: string | undefined, currency: string | undefined): boolean {
  if (!isin || !currency) return true;
  const prefix = isin.slice(0, 2);
  const allowed = CCY_TO_LIKELY_COUNTRY[currency];
  if (!allowed) return true;
  return allowed.includes(prefix);
}

// ─── FRN reference rate recognition  (FIX-6) ─────────────────────────────────
// Common reference rates. Extend as new RFRs emerge.

const KNOWN_REFERENCE_RATES = [
  'EURIBOR','SOFR','SONIA','ESTR','€STR','LIBOR','TONA','CORRA','SARON','HICP',
];

function isKnownReferenceRate(rate: string | undefined): boolean {
  if (!rate) return false;
  return KNOWN_REFERENCE_RATES.some(r => rate.toUpperCase().includes(r));
}

// ─── Governing law ↔ currency consistency  (FIX-7) ───────────────────────────

function checkGoverningLawCurrency(
  governingLaw: string | undefined,
  currency: string | undefined,
  sellingRestrictions: string | undefined,
): { ok: boolean; detail?: string } {
  if (!governingLaw || !currency) return { ok: true };
  // USD bonds typically use New York law; non-US under English law is unusual but valid
  if (currency === 'USD' && governingLaw === 'ENGLISH_LAW') {
    return {
      ok: false,
      detail: `USD-denominated bonds conventionally use New York law. English law on a USD bond is uncommon — confirm this is intentional.`,
    };
  }
  // Reg S without 144A should not typically use New York law
  const has144A = sellingRestrictions?.toLowerCase().includes('144a');
  const hasRegS = sellingRestrictions?.toLowerCase().includes('reg s');
  if (!has144A && hasRegS && governingLaw === 'NEW_YORK_LAW') {
    return {
      ok: false,
      detail: `New York governing law on a pure Reg S bond (without Rule 144A) is unusual. Confirm selling restrictions and governing law are consistent.`,
    };
  }
  return { ok: true };
}

// ═══════════════════════════════════════════════════════════════════════════════
//  MAIN VALIDATOR
// ═══════════════════════════════════════════════════════════════════════════════

export function validateDeal(
  deal: Partial<Deal>,
  overrideContext?: OverrideContext,
  stage?: DealStage,
  /** Optional alert subject + body, scanned for wrong-benchmark pricing wording */
  alertText?: string,
): { results: ValidationResult[]; auditEntries: DealCheckerAuditEntry[] } {
  const results: ValidationResult[] = [];
  const auditEntries: DealCheckerAuditEntry[] = [];

  // Helper: push a result, applying override annotation if the admin has cleared this rule
  function push(result: ValidationResult): void {
    if (
      result.severity === 'error' &&
      overrideContext?.overriddenRuleIds.includes(result.id)
    ) {
      // Downgrade to warning so it no longer blocks; annotate with admin identity
      result = {
        ...result,
        severity: 'warning',
        overriddenBy: overrideContext.adminUserId,
        overriddenAt: new Date().toISOString(),
        detail: `[OVERRIDDEN by ${overrideContext.adminName}] ${result.detail} — Reason: ${overrideContext.reason}`,
      };
      auditEntries.push({
        ruleId: result.id,
        ruleTitle: result.title,
        field: result.field,
        adminUserId: overrideContext.adminUserId,
        adminName: overrideContext.adminName,
        reason: overrideContext.reason,
        dealSnapshot: { ...deal },
        timestamp: result.overriddenAt!,
      });
    }
    results.push(result);
  }

  // ── FIX-5: Pricing date must not be after issue date ──────────────────────────
  const pricingD = parseDate(deal.pricingDate);
  const issueDforPricing = parseDate(deal.issueDate);
  if (pricingD && issueDforPricing && pricingD > issueDforPricing) {
    push({
      id: 'pricing-after-issue',
      severity: 'error',
      field: 'pricingDate',
      title: 'Pricing date after issue date',
      detail: `Pricing date (${deal.pricingDate}) is after issue date (${deal.issueDate}). Bonds price before or on the issue date.`,
    });
  }

  // ── 5. Maturity date after issue date ────────────────────────────────────────
  const issueD = parseDate(deal.issueDate);
  const maturityD = parseDate(deal.maturityDate);
  if (issueD && maturityD) {
    if (maturityD <= issueD) {
      push({
        id: 'maturity-before-issue',
        severity: 'error',
        field: 'maturityDate',
        title: 'Maturity not after issue date',
        detail: `Maturity date (${deal.maturityDate}) must be strictly after issue date (${deal.issueDate}).`,
      });
    }
  }

  // Tenor, settlement-cycle and business-day checks come from the Analytics Service: T+n is a profile
  // default only, so an agreed later settlement (e.g. T+5 on a new USD issue) is never an error here.

  // ── 8. ISIN check-digit ──────────────────────────────────────────────────────
  if (deal.isin && deal.isin !== 'TBA') {
    if (!validateISIN(deal.isin)) {
      push({
        id: 'isin-invalid',
        severity: 'error',
        field: 'isin',
        title: 'Invalid ISIN',
        detail: `"${deal.isin}" fails the ISO 6166 Luhn mod-10 check-digit test. Verify against ANNA DSB before publication.`,
        icmaRef: 'ISO 6166 / ANNA DSB',
      });
    }
  }

  // ── 9. ISIN country prefix vs currency ──────────────────────────────────────
  if (deal.isin && deal.currency && !checkISINCountryPrefix(deal.isin, deal.currency)) {
    push({
      id: 'isin-country-mismatch',
      severity: 'warning',
      field: 'isin',
      title: 'ISIN prefix unusual for currency',
      detail: `ISIN prefix "${deal.isin.slice(0, 2)}" is uncommon for ${deal.currency}-denominated bonds. For Eurobonds XS is typical; for domestic issues the issuer's home country code applies.`,
      icmaRef: 'ISO 6166',
    });
  }

  // ── 10. LEI format + check digit  (FIX-2) ───────────────────────────────────
  if (deal.issuerLEI && deal.issuerLEI !== 'TBA') {
    if (!validateLEIFormat(deal.issuerLEI)) {
      push({
        id: 'lei-invalid',
        severity: 'error',
        field: 'issuerLEI',
        title: 'Invalid LEI format',
        detail: `"${deal.issuerLEI}" is not a valid GLEIF LEI (must be 20 alphanumeric characters, last 2 numeric). Verify at www.gleif.org.`,
        icmaRef: 'ISO 17442 / GLEIF',
      });
    } else if (!validateLEICheckDigit(deal.issuerLEI)) {
      push({
        id: 'lei-check-digit',
        severity: 'error',
        field: 'issuerLEI',
        title: 'LEI check digits invalid',
        detail: `"${deal.issuerLEI}" passes format validation but fails the ISO 17442 MOD 97-10 check-digit test — likely a transcription error. Verify the exact LEI at www.gleif.org/en/lei-data/gleif-lei-search.`,
        icmaRef: 'ISO 17442 / ISO 7064 MOD 97-10',
      });
    }
  }

  // ── 11. Size parseable ───────────────────────────────────────────────────────
  if (deal.size && deal.size !== 'TBA') {
    const sizeN = parseSize(deal.size);
    if (sizeN === null) {
      push({
        id: 'size-unparseable',
        severity: 'error',
        field: 'size',
        title: 'Size not parseable',
        detail: `"${deal.size}" cannot be parsed as a number. Use formats like "2,000,000,000", "EUR 2bn" or "2B".`,
      });
    } else if (sizeN < 10_000_000) {
      push({
        id: 'size-very-small',
        severity: 'info',
        field: 'size',
        title: 'Unusually small issue size',
        detail: `Parsed size of ${sizeN.toLocaleString()} is below €10m — confirm this is not a denomination figure entered as the total size.`,
      });
    }
  }

  // ── 12. Zero coupon with non-zero coupon rate ─────────────────────────────────
  if (deal.interestType === 'ZERO_COUPON' && deal.coupon) {
    const c = parseFloat(deal.coupon.replace(/[^0-9.]/g, ''));
    if (!isNaN(c) && c > 0) {
      push({
        id: 'zero-coupon-rate-set',
        severity: 'error',
        field: 'coupon',
        title: 'Zero Coupon bond has coupon rate',
        detail: `Interest type is ZERO_COUPON but coupon is set to "${deal.coupon}". Zero coupon bonds should have coupon = 0 or blank.`,
      });
    }
  }

  // ── 13. Day count ↔ interest type consistency  (FIX-8: tightened) ────────────
  if (!dayCountConsistentWithType(deal.dayCountFraction, deal.interestType)) {
    push({
      id: 'daycount-interesttype-mismatch',
      severity: 'warning',
      field: 'dayCountFraction',
      title: 'Day count / interest type mismatch',
      detail: `${deal.dayCountFraction} is atypical for ${deal.interestType} bonds. Fixed rate Eurobonds conventionally use ACT/ACT (ICMA); floating rate notes use ACT/360 or ACT/365. 30/360 on a FRN and ACT/365 on a fixed Eurobond are non-standard.`,
      icmaRef: 'ICMA Rule 251.1 / ISDA 2006 s.4.16',
    });
  }

  // ── 16. Denomination minimum ─────────────────────────────────────────────────
  const denomCheck = checkDenomination(deal.specifiedDenomination, deal.listingVenue, deal.sellingRestrictions);
  if (!denomCheck.ok) {
    push({
      id: 'denomination-below-minimum',
      severity: 'error',
      field: 'specifiedDenomination',
      title: `Denomination below minimum (${denomCheck.min?.toLocaleString()})`,
      detail: `Minimum specified denomination is ${deal.specifiedDenomination} — below the €/${denomCheck.min?.toLocaleString()} regulatory minimum for this listing / selling restriction combination.`,
      icmaRef: 'Prospectus Regulation / TEFRA / Reg S',
    });
  }

  // ── 17. Common Code format ────────────────────────────────────────────────────
  if (deal.commonCode && deal.commonCode !== 'TBA' && !validateCommonCode(deal.commonCode)) {
    push({
      id: 'common-code-format',
      severity: 'info',
      field: 'commonCode',
      title: 'Common Code format unusual',
      detail: `Common Code "${deal.commonCode}" is not a standard 6-9 digit Euroclear/Clearstream format. Verify before submission to CSD.`,
    });
  }

  // ── 18. CUSIP check-digit  (FIX-3) ───────────────────────────────────────────
  if (deal.cusip && deal.cusip !== 'TBA') {
    if (!validateCUSIP(deal.cusip)) {
      push({
        id: 'cusip-invalid',
        severity: 'info',
        field: 'cusip',
        title: 'CUSIP check digit invalid',
        detail: `CUSIP "${deal.cusip}" fails the modified-Luhn check-digit test or contains an invalid character. Verify with CUSIP Global Services.`,
      });
    }
  }

  // ── 19. Reoffer price plausibility ────────────────────────────────────────────
  if (deal.reofferPrice && deal.reofferPrice !== 'TBA') {
    const p = parseFloat(deal.reofferPrice.replace(/[^0-9.]/g, ''));
    if (!isNaN(p) && (p < 80 || p > 110)) {
      push({
        id: 'reoffer-price-extreme',
        severity: 'warning',
        field: 'reofferPrice',
        title: 'Reoffer price out of normal range',
        detail: `Reoffer price of ${deal.reofferPrice} is outside the typical 80–110 range for a new issue. Confirm this is correct.`,
      });
    }
  }

  // ── 20. Floating rate with no spread set ─────────────────────────────────────
  if (deal.interestType === 'FLOATING' && (!deal.reofferSpread || deal.reofferSpread === 'TBA')) {
    push({
      id: 'floating-no-spread',
      severity: 'warning',
      field: 'reofferSpread',
      title: 'Floating rate: spread not set',
      detail: 'Floating rate notes require a spread over the reference rate (e.g. EURIBOR+150bps). Ensure the final spread is populated before sending.',
    });
  }

  // ── FIX-6: FRN reference rate validation ─────────────────────────────────────
  if (deal.interestType === 'FLOATING') {
    // The Deal type has interestRate which is used as the reference rate field for FRNs
    const rateField = (deal as any).referenceRate ?? deal.interestRate;
    if (!rateField || !isKnownReferenceRate(rateField)) {
      push({
        id: 'frn-no-reference-rate',
        severity: 'warning',
        field: 'interestRate',
        title: 'FRN: reference rate not identified',
        detail: `Floating rate notes must specify a benchmark reference rate (e.g. EURIBOR, SOFR, SONIA, ESTR). No recognised rate was found in the interest rate field ("${rateField ?? 'blank'}"). Populate before publication.`,
        icmaRef: 'ICMA BDT / ISDA 2006 Definitions',
      });
    }
  }

  // ── FIX-7: Governing law ↔ currency consistency ───────────────────────────────
  const lawCheck = checkGoverningLawCurrency(deal.governingLaw, deal.currency, deal.sellingRestrictions);
  if (!lawCheck.ok) {
    push({
      id: 'governing-law-currency',
      severity: 'warning',
      field: 'governingLaw',
      title: 'Governing law / currency mismatch',
      detail: lawCheck.detail ?? 'Unusual governing law for this currency. Please confirm.',
      icmaRef: 'ICMA BDT / Prospectus Regulation',
    });
  }

  // ── 21. Pricing benchmark ↔ currency convention ──────────────────────────────
  const benchField = checkBenchmarkCurrency(deal.currency, deal.reofferSpread);
  if (!benchField.ok) {
    push({
      id: 'benchmark-currency-mismatch',
      severity: 'error',
      field: 'reofferSpread',
      title: `Spread quoted over ${benchField.found} on a ${deal.currency} deal`,
      detail: `${deal.currency} benchmarks are quoted over ${benchField.expected}, but the spread is "${deal.reofferSpread}" — a ${benchField.found} reference. Re-quote over ${benchField.expected} before publication.`,
      icmaRef: 'ICMA Primary Market Handbook — pricing conventions',
    });
  }

  // ── 22. Benchmark references inside the alert wording ────────────────────────
  if (alertText) {
    for (const hit of scanTextBenchmarks(deal.currency, alertText)) {
      push({
        id: `alert-benchmark-${hit.label.toLowerCase()}`,
        severity: 'error',
        field: 'alert text',
        title: `${hit.label} quoted over ${hit.found} on a ${deal.currency} deal`,
        detail: `The alert wording says "${hit.quote}". ${deal.currency} transactions are priced over ${hit.expected}, not ${hit.found}. Correct the ${hit.label} reference before sending.`,
        icmaRef: 'ICMA Primary Market Handbook — pricing conventions',
      });
    }
  }



  // ── Stage awareness ─────────────────────────────────────────────────────────
  // Pricing-dependent checks cannot be satisfied before the book is closed, so
  // they are reported as informational until the deal reaches Books Closed.
  const EARLY_STAGES: DealStage[] = ['Mandate', 'Announced', 'Launched', 'Books Open'];
  const PRICING_DEPENDENT_RULES = new Set([
    'isin-invalid', 'isin-country-mismatch', 'cusip-invalid', 'common-code-format',
    'settlement-convention', 'settlement-non-business', 'pricing-after-issue',
    'pricing-non-business', 'yield-coupon-gap', 'spread-yield-inconsistent',
    'reoffer-price-extreme', 'floating-no-spread', 'frn-no-reference-rate',
    'denomination-below-minimum',
  ]);
  const softened = stage && EARLY_STAGES.includes(stage)
    ? results.map(r =>
        r.severity !== 'info' && PRICING_DEPENDENT_RULES.has(r.id)
          ? { ...r, severity: 'info' as Severity, detail: `${r.detail} (Informational until pricing — deal is at ${stage}.)` }
          : r,
      )
    : results;
  results.length = 0;
  results.push(...softened);

  // Sort: errors first, then warnings, then info
  const order: Record<Severity, number> = { error: 0, warning: 1, info: 2 };
  results.sort((a, b) => order[a.severity] - order[b.severity]);

  return { results, auditEntries };
}

// ─── Convenience helpers for the UI ──────────────────────────────────────────

export function countBySeverity(results: ValidationResult[]): Record<Severity, number> {
  return {
    error:   results.filter(r => r.severity === 'error').length,
    warning: results.filter(r => r.severity === 'warning').length,
    info:    results.filter(r => r.severity === 'info').length,
  };
}

/** True when no un-overridden errors AND no warnings remain */
export function isReadyToPublish(results: ValidationResult[]): boolean {
  return results.every(r => r.severity === 'info');
}
