import type { BdtState, CheckItem } from '../bdt-bridge';
import { FIELDS } from '../termsheet/index.js';
import { analyticsOverlay } from './merge';
import type { AnalyticsResult } from './types';

const DAY_COUNT_PATH = 'IssuanceDataGroup/Product/DayCountFraction';
/** The service's 422 for a BDT day count it does not price (BUS/252, ACT/365L, 30E+/360, 30/360M, 30/365). */
export const isUnsupportedDayCount = (detail: string | null | undefined) => /day count .*is not supported/i.test(String(detail ?? ''));

export const UNAVAILABLE = 'Analytics unavailable';
const LEVEL = { red: 'fail', amber: 'warn', info: 'pass' } as const;
const label = (p: string) => (FIELDS as { p: string; l: string }[]).find(f => f.p === p)?.l ?? p;

/** The service's checks as Deal Checker items; fallback is one amber item. `tranche` prefixes later tranches. */
export function analyticsChecks(state: Pick<BdtState, 'f' | 'fieldMeta'>, result: AnalyticsResult, tranche = ''): CheckItem[] {
  const pre = tranche ? `Tranche ${tranche}: ` : '';
  if (result.state === 'unavailable') return [{ l: 'warn', src: 'analytics', t: UNAVAILABLE }];
  if (result.state === 'invalid' && isUnsupportedDayCount(result.detail)) {
    const code = String(state.f[DAY_COUNT_PATH] ?? '').trim();
    return [{ l: 'warn', src: 'analytics', path: DAY_COUNT_PATH, t: `${pre}Day count ${code ? `${code} ` : ''}is not supported by analytics`, d: result.detail }];
  }
  if (result.state === 'invalid') return [{ l: 'warn', src: 'analytics', t: `${pre}Analytics input rejected`, d: result.detail }];
  if (result.state === 'no_profile') return [{ l: 'warn', src: 'analytics', t: `${pre}Analytics profile not chosen`, d: result.detail }];
  if (result.state !== 'ok') return [];
  const out: CheckItem[] = result.response.checks.map(c => ({
    l: LEVEL[c.level] ?? 'warn', src: 'analytics' as const, t: `${pre}${c.message}`, d: c.id, ...(c.level === 'info' ? { info: true } : {}),
  }));
  for (const [p, o] of Object.entries(analyticsOverlay(state, result))) {
    if (o.kind !== 'disagree') continue;
    out.push({ l: 'warn', src: 'analytics', path: p, t: `${pre}${label(p)} differs from the calculated value`, d: `Entered ${String(state.f[p]).trim()} · Calculated ${o.value}${o.note ? ` · ${o.note}` : ''}` });
  }
  return out;
}
/** One "Analytics unavailable" item for the deal, however many tranches are waiting. */
export function dedupeUnavailable(items: CheckItem[]): CheckItem[] {
  let seen = false;
  return items.filter(c => c.t !== UNAVAILABLE || (seen ? false : (seen = true)));
}
