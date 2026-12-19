import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { P, unifiedChecks, type BdtState } from '@/lib/bdt-bridge';
import { externalState, confirmExpected, fieldRecord } from '@/lib/fieldStatus';
import {
  A, analyticsChecks, analyticsOverlay, analyticsRequest, chooseProfile, dedupeUnavailable, getAnalytics, requestAnalytics,
  resetAnalytics, setAnalyticsTransport, withCalculated, type AdapterReply, type AnalyticsRequest, type AnalyticsResponse, type AnalyticsResult,
} from '@/lib/analytics';
import { FIRST_CALL_PATH, FIRST_INCENTIVE_PATH, PERPETUAL_PATH, REGIME_PATH, TIER_PATH, TRIGGER_CET1_PATH, regCapView, regulatoryCapitalChanges, regulatoryCapitalSelection, confirmationsFor, isAmberStatus } from '@/lib/analytics';
import { trancheBdtState } from '@/lib/trancheState';
import { EXTENDED_MATURITY_PATH, ISSUER_SEGMENTS, SEGMENT_PATH, inSegment, issuerSegment, segmentChecks } from '@/lib/issuerSegments';
import { ANALYTICS_RETIRED_RULE_IDS, validateDeal } from '@/lib/bondValidator';
import { ANALYTICS_AUTHORITATIVE, setAnalyticsAuthoritative } from '../../../supabase/functions/_shared/analytics-switch';

const STAMP = { contract_version: '1', service_version: '1.0.0', engine: 'QuantLib', engine_version: '1.36', profile_id: 'USD-SEC-CORP', profiles_version: '3', calendar_version: '2026.2', input_hash: 'h-1', request_id: 'deal-A-1' };
const state = (f: Record<string, string>, extra: Partial<BdtState> = {}) => ({
  stage: 5, f: { [P.currency]: 'USD', [P.interestType]: 'FIXED', 'IssuanceDataGroup/Issuance/SellingRestrictions/SEC_Registered': 'true', 'x:spreadConvention': 'UST', ...f },
  parties: [{ PartyName: 'Acme Inc', Roles: ['ISSUER'], PartyType: 'CORPORATION' }], ids: [], ratings: [], docs: [], contacts: [], ...extra,
} as unknown as BdtState);
const response = (fields: AnalyticsResponse['fields'], over: Partial<AnalyticsResponse> = {}): AnalyticsResponse => ({ fields, schedule: [], checks: [], scenarios: [], conventions: {}, stamp: STAMP, ...over });
const ok = (r: AnalyticsResponse): AnalyticsResult => ({ state: 'ok', response: r, at: '2026-12-19T10:00:00.000Z' });
const PRICED = { [P.pricingDate]: '2026-12-08', [P.maturityDate]: '2036-12-15', [A.benchmarkYield]: '4.10', [P.spreadToBenchmark]: '120', [P.nominalAmount]: '750000000' };

describe('request mapping', () => {
  it('maps a USD SEC-registered fixed tranche and sends only what is recorded', () => {
    const r = analyticsRequest(state(PRICED), { dealId: 'deal', tranche: 'A', uuid: 'u' })!;
    expect(r).toEqual({ request_id: 'deal-A-u', issuer_segment: 'corporates', currency: 'USD', coupon_type: 'fixed', spread_basis: 'government', pricing_date: '2026-12-08', maturity_date: '2036-12-15', face_amount: 750000000, reference_rate: 4.1, spread_bp: 120, scenarios_bp: [-10, -5, 5, 10] });
    expect(r).not.toHaveProperty('coupon'); expect(r).not.toHaveProperty('reoffer_yield');
  });
  it('sends segment and currency and leaves the profile to the service; only a banker override is sent', () => {
    const bank = { parties: [{ PartyName: 'Bank AG', Roles: ['ISSUER'], PartyType: 'FINANCIALINSTITUTION' }] as never };
    const req = (st: BdtState, profile?: string) => analyticsRequest(st, { dealId: 'd', tranche: 'A', profile })!;
    expect(req(state(PRICED))).not.toHaveProperty('profile_id');
    expect(req(state(PRICED))).not.toHaveProperty('covered_bond');                       // financials only
    expect(req(state({ ...PRICED, [P.currency]: 'EUR' }, bank))).toMatchObject({ issuer_segment: 'financials', currency: 'EUR', covered_bond: false });
    const covered = req(state({ ...PRICED, [P.currency]: 'EUR', 'IssuanceDataGroup/Product/StatusOfNote/AdditionalStatusOfNote': 'COVERED', [EXTENDED_MATURITY_PATH]: '2037-12-15' }, bank));
    expect(covered).toMatchObject({ covered_bond: true, extended_maturity_date: '2037-12-15', maturity_date: '2036-12-15' });
    expect(req(state(PRICED), 'USD-MUNI').profile_id).toBe('USD-MUNI');                   // override wins
    expect(chooseProfile('made-up')).toBeNull();
    expect(req(state({ ...PRICED, [P.currency]: 'AUD' }))).toMatchObject({ currency: 'AUD' }); // the service decides; nothing guessed here
    expect(analyticsRequest(state({ ...PRICED, [P.currency]: '' }), { dealId: 'd', tranche: 'A' })).toBeNull();
  });
  it('takes the segment from the entered field first, then an unambiguous issuer type, and never guesses', () => {
    const typed = (t: string, f: Record<string, string> = {}) => issuerSegment(state(f, { parties: [{ PartyName: 'X', Roles: ['ISSUER'], PartyType: t }] as never }));
    expect([['FINANCIALINSTITUTION', 'financials'], ['CORPORATION', 'corporates'], ['SUPRANATIONAL', 'supranational'], ['NATIONAL', 'agency'], ['SOVEREIGN', 'sovereign'], ['MUNICIPAL', 'muni'], ['PROVINCE', 'muni'], ['STATE', 'muni'], ['COUNTY', 'muni']]
      .every(([t, seg]) => typed(t)?.segment === seg)).toBe(true);
    expect(typed('PARTNERSHIP')).toEqual({ segment: 'corporates', source: 'party type' });
    expect(typed('')).toBeNull();
    expect(typed('CORPORATION', { [SEGMENT_PATH]: 'AGENCIES' })).toEqual({ segment: 'agency', source: 'entered' }); // e.g. KfW, entered segment wins
    expect(typed('NATIONAL', { [SEGMENT_PATH]: 'SUPRANATIONALS' })).toEqual({ segment: 'supranational', source: 'entered' });
    expect(ISSUER_SEGMENTS.map(x => x.id)).toEqual(['financials', 'corporates', 'agency', 'supranational', 'sovereign', 'muni']);
    const partnership = state({}, { parties: [{ PartyName: 'X', Roles: ['ISSUER'], PartyType: 'PARTNERSHIP' }] as never });
    expect(inSegment(partnership, 'corporates')).toBe(true);
    expect(inSegment(partnership, 'financials')).toBe(false);
    expect(inSegment(partnership, 'all')).toBe(true);
    expect(inSegment(state({ [SEGMENT_PATH]: 'FINANCIALS' }, { parties: partnership.parties }), 'financials')).toBe(true); // entered segment wins
    const sent = (t: string, f: Record<string, string> = {}) => analyticsRequest(state({ ...PRICED, ...f }, { parties: [{ PartyName: 'X', Roles: ['ISSUER'], PartyType: t }] as never }), { dealId: 'd', tranche: 'A' })!;
    expect(sent('NATIONAL').issuer_segment).toBe('agency');                 // contract 1.5.0
    expect(sent('SUPRANATIONAL').issuer_segment).toBe('supranational');
    expect(sent('COOPERATIVE')).not.toHaveProperty('issuer_segment');
  });
  it('uses the ICMA party type as the default and flags a different entered segment once, with a dismissal key for that combination', () => {
    const deal = (t: string, code = '') => state(code ? { [SEGMENT_PATH]: code } : {}, { parties: [{ PartyName: 'X', Roles: ['ISSUER'], PartyType: t }] as never });
    expect(issuerSegment(deal('PROVINCE'))).toEqual({ segment: 'muni', source: 'party type' });           // Länder, provinces, states stay in Munis
    expect(segmentChecks(deal('PROVINCE'))).toEqual([]);                                                 // default in use
    expect(segmentChecks(deal('PROVINCE', 'MUNIS'))).toEqual([]);                                        // entered equals the default
    expect(segmentChecks(deal('PROVINCE', 'AGENCIES'))).toEqual([{ l: 'warn', t: 'Issuer segment Agencies differs from ICMA party type default (PROVINCE → Munis)', d: 'The entered segment is used.', path: SEGMENT_PATH, dismissKey: 'issuer-segment|AGENCIES|PROVINCE' }]);
    expect(issuerSegment(deal('PROVINCE', 'AGENCIES'))).toEqual({ segment: 'agency', source: 'entered' }); // the override still wins
    expect(segmentChecks(deal('STATE', 'AGENCIES'))[0].dismissKey).toBe('issuer-segment|AGENCIES|STATE'); // a new combination is a new item
    expect(segmentChecks(deal('PROVINCE', 'SOVEREIGNS'))[0].dismissKey).toBe('issuer-segment|SOVEREIGNS|PROVINCE');
    for (const t of ['', 'COOPERATIVE']) {                                                               // no default: no amber item, nothing assumed
      expect(segmentChecks(deal(t, 'AGENCIES'))).toEqual([]);
      expect(issuerSegment(deal(t))).toBeNull();
    }
    expect(unifiedChecks(deal('PROVINCE', 'AGENCIES')).filter(c => c.dismissKey).map(c => c.l)).toEqual(['warn']); // amber, never a fail
  });
  it('splits a deal stored with the combined Agencies and Supranationals value by party type, and asks otherwise', () => {
    const old = (t: string) => state({ ...PRICED, [SEGMENT_PATH]: 'AGENCIES_AND_SUPRANATIONALS' }, { parties: [{ PartyName: 'X', Roles: ['ISSUER'], PartyType: t }] as never });
    expect(issuerSegment(old('NATIONAL'))).toEqual({ segment: 'agency', source: 'party type' });
    expect(issuerSegment(old('SUPRANATIONAL'))).toEqual({ segment: 'supranational', source: 'party type' });
    expect(segmentChecks(old('NATIONAL'))).toEqual([]);
    for (const t of ['CORPORATION', 'SOVEREIGN', '']) {
      expect(issuerSegment(old(t))).toBeNull();                              // never guessed, not even from another party type
      expect(segmentChecks(old(t))).toEqual([{ l: 'warn', t: 'Issuer segment: choose Agencies or Supranationals', d: 'Recorded as Agencies and Supranationals, now two segments; the issuer party type does not say which.', path: SEGMENT_PATH }]);
      expect(analyticsRequest(old(t), { dealId: 'd', tranche: 'A' })).not.toHaveProperty('issuer_segment');   // "ssa" is never sent
      expect(inSegment(old(t), 'agency') || inSegment(old(t), 'supranational')).toBe(false);
    }
  });
  it('shows the profile picker instead of guessing when the service has no default profile', async () => {
    vi.useFakeTimers(); resetAnalytics();
    setAnalyticsTransport(async () => ({ invalid: true, detail: 'no default profile for segment corporates and currency AUD', edge_ms: 4 }));
    requestAnalytics('np', '', analyticsRequest(state({ ...PRICED, [P.currency]: 'AUD' }), { dealId: 'np', tranche: 'A' }));
    await vi.advanceTimersByTimeAsync(400);
    const r = getAnalytics('np');
    expect(r.state).toBe('no_profile');
    expect(analyticsChecks(state(PRICED), r).map(c => [c.l, c.t])).toEqual([['warn', 'Analytics profile not chosen']]);
    expect(analyticsOverlay(state(PRICED), r)).toEqual({});
    vi.useRealTimers(); resetAnalytics(); setAnalyticsTransport(null);
  });
  it('passes BDT day-count codes unchanged and shows an unsupported one as an amber item on that tranche only', async () => {
    for (const code of ['ICMA_ACT/ACT', 'ISDA_ACT/ACT', 'ACT/ACT', 'ACT/360', 'ACT/365', 'ACT/365F', '30/360', '30U/360', '30E/360', 'ISMA_30/360', 'ISDA_30E/360', 'NL/365', 'BUS/252'])
      expect(analyticsRequest(state({ ...PRICED, [P.dayCount]: code }), { dealId: 'd', tranche: 'A' })!.overrides).toEqual({ day_count: code });
    vi.useFakeTimers(); resetAnalytics();
    setAnalyticsTransport(async (b) => b.tranche === 'tB'
      ? { invalid: true, detail: 'day count BUS/252 is not supported', edge_ms: 3 }
      : { ok: true, edge_ms: 3, response: response({ reoffer_yield: { value: 5.3, source: 'calculated', status: 'ok' } }, { conventions: { day_count: '30/360 (Bond Basis)' } }) });
    const a = state({ ...PRICED, [P.dayCount]: '30U/360' }), b = state({ ...PRICED, [P.dayCount]: 'BUS/252' });
    requestAnalytics('dc', '', analyticsRequest(a, { dealId: 'dc', tranche: 'A' }));
    requestAnalytics('dc', 'tB', analyticsRequest(b, { dealId: 'dc', tranche: 'B' }));
    await vi.advanceTimersByTimeAsync(400);
    const items = dedupeUnavailable([...analyticsChecks(a, getAnalytics('dc')), ...analyticsChecks(b, getAnalytics('dc', 'tB'), 'B')]);
    expect(items).toEqual([{ l: 'warn', src: 'analytics', path: P.dayCount, t: 'Tranche B: Day count BUS/252 is not supported by analytics', d: 'day count BUS/252 is not supported' }]);
    const ra = getAnalytics('dc');
    expect(ra.state === 'ok' && ra.response.conventions.day_count).toBe('30/360 (Bond Basis)');   // tranche A still calculated
    expect(analyticsOverlay(a, ra)[P.reofferYield]).toMatchObject({ kind: 'calculated', value: '5.3' });
    vi.useRealTimers(); resetAnalytics(); setAnalyticsTransport(null);
  });
  it('sends regulatory capital only for a financials tranche with regime and tier set', () => {
    const insurer = { parties: [{ PartyName: 'Insurer SE', Roles: ['ISSUER'], PartyType: 'FINANCIALINSTITUTION' }] as never };
    const req = (f: Record<string, string>, extra = insurer) => analyticsRequest(state({ ...PRICED, [P.currency]: 'EUR', ...f }, extra), { dealId: 'd', tranche: 'A' })!;
    const full = { [REGIME_PATH]: 'EU_SOLVENCY_II', [TIER_PATH]: 'TIER2CAPITAL', [FIRST_CALL_PATH]: '2031-12-15', [FIRST_INCENTIVE_PATH]: '2036-12-15' };
    expect(req(full).regulatory_capital).toEqual({ regime: 'EU_SOLVENCY_II', tier: 'tier2', first_call_date: '2031-12-15', first_incentive_date: '2036-12-15' });
    expect(req({ [REGIME_PATH]: 'UK_SOLVENCY', [TIER_PATH]: 'TIER3CAPITAL' }).regulatory_capital).toEqual({ regime: 'UK_SOLVENCY', tier: 'tier3' });
    expect(req({ [TIER_PATH]: 'TIER2CAPITAL' })).not.toHaveProperty('regulatory_capital');                    // no regime
    expect(req({ [REGIME_PATH]: 'EU_SOLVENCY_II' })).not.toHaveProperty('regulatory_capital');                 // no tier
    expect(req({ [REGIME_PATH]: 'EU_SOLVENCY_II', [TIER_PATH]: 'TIER1CAPITAL' })).not.toHaveProperty('regulatory_capital'); // RT1: out of scope
    expect(req(full, {} as never)).not.toHaveProperty('regulatory_capital');                                  // corporates
  });
  it('maps bank AT1, Tier 2 and eligible liabilities, including the AT1 trigger', () => {
    const bank = { parties: [{ PartyName: 'Bank PLC', Roles: ['ISSUER'], PartyType: 'FINANCIALINSTITUTION' }] as never };
    const req = (choice: string, trigger = '') => {
      const changes = regulatoryCapitalChanges(choice);
      const s = state({ ...PRICED, [P.currency]: 'EUR', ...changes, ...(trigger ? { [TRIGGER_CET1_PATH]: trigger } : {}) }, bank);
      expect(regulatoryCapitalSelection(s)).toBe(choice);
      return analyticsRequest(s, { dealId: 'd', tranche: 'A' })!;
    };
    expect(req('EU_CRR:at1', '5.125').regulatory_capital).toMatchObject({ regime: 'EU_CRR', tier: 'at1', trigger_cet1_pct: 5.125 });
    expect(req('UK_CRR:at1').regulatory_capital).toEqual({ regime: 'UK_CRR', tier: 'at1' });
    expect(req('EU_CRR:bank_tier2').regulatory_capital).toEqual({ regime: 'EU_CRR', tier: 'bank_tier2' });
    expect(req('UK_CRR:bank_tier2').regulatory_capital).toEqual({ regime: 'UK_CRR', tier: 'bank_tier2' });
    expect(req('EU_CRR:eligible_liabilities').regulatory_capital).toEqual({ regime: 'EU_CRR', tier: 'eligible_liabilities' });
    expect(req('UK_CRR:eligible_liabilities').regulatory_capital).toEqual({ regime: 'UK_CRR', tier: 'eligible_liabilities' });
    expect(regulatoryCapitalChanges('EU_SOLVENCY_II:tier2')[TRIGGER_CET1_PATH]).toBe('');
  });
  it('reuses BDT PERPETUAL, omits maturity and prices to the recorded first call', () => {
    const bank = { parties: [{ PartyName: 'Bank PLC', Roles: ['ISSUER'], PartyType: 'FINANCIALINSTITUTION' }] as never };
    const s = state({ ...PRICED, ...regulatoryCapitalChanges('EU_CRR:at1'), [PERPETUAL_PATH]: 'PERPETUAL', [FIRST_CALL_PATH]: '2031-12-15' }, bank);
    const r = analyticsRequest(s, { dealId: 'd', tranche: 'A' })!;
    expect(r.perpetual).toBe(true);
    expect(r).not.toHaveProperty('maturity_date');
    expect(r.regulatory_capital?.first_call_date).toBe('2031-12-15');
    const dated = analyticsRequest(state({ ...PRICED, [PERPETUAL_PATH]: 'FIXED' }), { dealId: 'd', tranche: 'A' })!;
    expect(dated).not.toHaveProperty('perpetual');
    expect(dated.maturity_date).toBe('2036-12-15');
  });
  it('shows the service regulatory capital block as returned and records who ticked a confirmation and when', () => {
    const v = regCapView({ reference: 'Delegated Regulation (EU) 2015/35 Art. 73', note: 'Eligibility flags only',
      automatic: [{ id: 'original_maturity', label: 'Original maturity at least 10 years', status: 'pass' }, { id: 'first_call', label: 'First call not before 5 years from issue', status: 'fail' }],
      confirm_from_documents: ['Subordination', { id: 'scr_deferral', label: 'Deferral on SCR breach' }] })!;
    expect(v.reference).toBe('Delegated Regulation (EU) 2015/35 Art. 73');
    expect(v.automatic).toEqual([{ key: 'original_maturity', label: 'Original maturity at least 10 years', status: 'pass' }, { key: 'first_call', label: 'First call not before 5 years from issue', status: 'fail' }]);
    expect(v.confirm).toEqual([{ key: 'Subordination', label: 'Subordination' }, { key: 'scr_deferral', label: 'Deferral on SCR breach' }]);
    expect(regCapView(undefined)).toBeNull();
    expect(regCapView({ automatic: [{ id: 'trigger', label: 'AT1 trigger not stated', status: 'confirm' }, { id: 'amortisation', label: 'Tier 2 amortisation over the final 5 years', status: 'info' }] })?.automatic.map(x => x.status)).toEqual(['confirm', 'info']);
    const rows = [{ tranche_id: 'A', item: 'Subordination', confirmed_by_name: 'Karl M', confirmed_at: '2026-12-19T16:40:00.000Z' }, { tranche_id: 'tr_b', item: 'Subordination', confirmed_by_name: 'Ana P', confirmed_at: '2026-12-19T16:45:00.000Z' }];
    expect(confirmationsFor(rows, '')).toEqual({ Subordination: { by: 'Karl M', at: '2026-12-19T16:40:00.000Z' } });
    expect(confirmationsFor(rows, 'tr_b')).toEqual({ Subordination: { by: 'Ana P', at: '2026-12-19T16:45:00.000Z' } });
    expect(confirmationsFor(undefined, 'tr_c')).toEqual({});
  });
  it('reads the service v0.5.0 regulatory capital answer exactly as built', () => {
    const v = regCapView({
      regime: 'EU_CRR', tier: 'at1', rules_version: '2026-12', reference: 'CRR Art. 52', note: 'Eligibility flags only',
      automatic: [
        { id: 'perpetual', status: 'pass', message: 'Instrument is perpetual' },
        { id: 'first_call', status: 'fail', message: 'First call is before 5 years from issue' },
        { id: 'trigger', status: 'confirm', message: 'AT1 trigger not stated' },
        { id: 'amortisation', status: 'info', message: 'Tier 2 amortisation over the final 5 years' },
      ],
      confirm_from_documents: ['No incentive to redeem', 'Supervisory permission for redemption (Art. 77_78)'],
    } as never)!;
    expect(v.reference).toBe('CRR Art. 52');
    expect(v.note).toBe('Eligibility flags only');
    expect(v.automatic).toEqual([
      { key: 'perpetual', label: 'Instrument is perpetual', status: 'pass' },
      { key: 'first_call', label: 'First call is before 5 years from issue', status: 'fail' },
      { key: 'trigger', label: 'AT1 trigger not stated', status: 'confirm' },
      { key: 'amortisation', label: 'Tier 2 amortisation over the final 5 years', status: 'info' },
    ]);
    expect(v.automatic.map(a => isAmberStatus(a.status))).toEqual([false, true, true, false]);   // confirm is amber like fail
    // The string itself is both the label and the stored confirmation key, unchanged.
    expect(v.confirm).toEqual([
      { key: 'No incentive to redeem', label: 'No incentive to redeem' },
      { key: 'Supervisory permission for redemption (Art. 77_78)', label: 'Supervisory permission for redemption (Art. 77_78)' },
    ]);
  });
  it('gives each tranche its own call dates and regime/tier, starting from the deal-level call dates', () => {
    const bank = { parties: [{ PartyName: 'Bank PLC', Roles: ['ISSUER'], PartyType: 'FINANCIALINSTITUTION' }] as never };
    const main = state({ ...PRICED, [P.currency]: 'EUR', ...regulatoryCapitalChanges('EU_CRR:bank_tier2'), [FIRST_CALL_PATH]: '2031-12-15', [FIRST_INCENTIVE_PATH]: '2036-12-15' }, bank);
    const tranche = (values: Record<string, unknown>) => ({ id: 'tr_b', label: 'B', rateType: 'fixed' as const, currency: 'EUR', amount: 5e8, values: { [P.maturityDate]: '2056-12-15', [P.coupon]: '5', ...values } });
    const ws = (values: Record<string, unknown>) => ({ version: 1 as const, shared: {}, plannedTotals: {}, fx: {}, tranches: [{ id: 'tr_a', label: 'A', rateType: 'fixed' as const, currency: 'EUR', amount: 5e8, values: {} }, tranche(values)] });
    const req = (values: Record<string, unknown>, i = 1) => analyticsRequest(trancheBdtState(main as never, ws(values), i), { dealId: 'd', tranche: i ? 'B' : 'A' })!;
    // 10NC5 on A (deal-level values), 30NC10 on B.
    expect(req({}, 0).regulatory_capital).toEqual({ regime: 'EU_CRR', tier: 'bank_tier2', first_call_date: '2031-12-15', first_incentive_date: '2036-12-15' });
    const b = { ...regulatoryCapitalChanges('EU_CRR:bank_tier2'), [FIRST_CALL_PATH]: '2036-12-15' };
    expect(req(b).regulatory_capital).toEqual({ regime: 'EU_CRR', tier: 'bank_tier2', first_call_date: '2036-12-15', first_incentive_date: '2036-12-15' });
    expect(req(b, 0).regulatory_capital?.first_call_date).toBe('2031-12-15');                    // A unchanged
    expect(req({ ...b, [FIRST_INCENTIVE_PATH]: '' }).regulatory_capital).toEqual({ regime: 'EU_CRR', tier: 'bank_tier2', first_call_date: '2036-12-15' }); // cleared on B stays cleared
    expect(req({ [FIRST_CALL_PATH]: '2036-12-15' })).not.toHaveProperty('regulatory_capital'); // B never borrows A's regime or tier
    const r = ok(response({}, { checks: [{ id: 'regcap_first_call', level: 'amber', message: 'First call is before 5 years from issue' }, { id: 'regcap_original_maturity', level: 'info', message: 'Original maturity at least 10 years' }] }));
    expect(analyticsChecks(state({}), r).map(c => [c.l, c.d, c.info ?? false])).toEqual([['warn', 'regcap_first_call', false], ['pass', 'regcap_original_maturity', true]]);
  });
  it('warns on a covered bond outside Financials', () => {
    const cov = { 'IssuanceDataGroup/Product/StatusOfNote/AdditionalStatusOfNote': 'COVERED' };
    expect(segmentChecks(state(cov)).map(c => c.t)).toEqual(['Covered bond with a non-financial issuer segment']);
    expect(segmentChecks(state({ ...cov, [SEGMENT_PATH]: 'FINANCIALS' })).map(c => c.t)).toEqual(['Issuer segment Financials differs from ICMA party type default (CORPORATION → Corporates)']); // no covered warning; the override is noted
  });
  it('keeps a muni coupon pending until entered and shows no calculated coupon', () => {
    const s = state({ ...PRICED, [SEGMENT_PATH]: 'MUNIS' });
    const r = ok(response({ coupon: { value: null, source: 'calculated', status: 'pending' }, issue_price: { value: 112.4, source: 'calculated', status: 'ok' } }));
    expect(analyticsOverlay(s, r)[P.coupon]).toEqual({ kind: 'pending', note: undefined });
    expect(withCalculated(s, r).fieldMeta?.[P.coupon]).toBeUndefined();
    expect(analyticsChecks(s, r)).toEqual([]);                                          // a premium price is not flagged
  });
  it('maps mid-swap and floating bases', () => {
    const ms = analyticsRequest(state({ [P.currency]: 'EUR', 'x:spreadConvention': 'MS', [P.midSwapRate]: '2.85', [P.spreadToMS]: '82', [P.maturityDate]: '2033-01-15' }), { dealId: 'd', tranche: 'A', uuid: 'u' })!;
    expect(ms).toMatchObject({ currency: 'EUR', issuer_segment: 'corporates', spread_basis: 'mid_swaps', reference_rate: 2.85, spread_bp: 82 });
    const frn = analyticsRequest(state({ [P.interestType]: 'FLOATING', 'x:referenceRate': 'SOFR', [A.margin]: '95', [P.maturityDate]: '2051-12-15' }), { dealId: 'd', tranche: 'C', uuid: 'u' })!;
    expect(frn).toMatchObject({ coupon_type: 'floating', spread_basis: 'floating', spread_bp: 95 });
    expect(frn).not.toHaveProperty('reference_rate');
    expect(analyticsRequest(state({ [P.interestType]: 'FLOATING', [A.refLevel]: '4.32', [A.margin]: '95' }), { dealId: 'd', tranche: 'C' })).toMatchObject({ reference_rate: 4.32 });
  });
  it('passes an agreed T+5 settlement as an override and makes no call with nothing to price', () => {
    expect(analyticsRequest(state({ ...PRICED, 'x:settlementBasis': 'T+5, delivery versus payment' }), { dealId: 'd', tranche: 'A' })!.overrides).toEqual({ settlement_days: 5 });
    expect(analyticsRequest(state({}), { dealId: 'd', tranche: 'A' })).toBeNull();
  });
});

describe('provenance', () => {
  const answer = response({
    reoffer_yield: { value: 5.3, source: 'calculated', status: 'ok' },
    coupon: { value: 5.25, source: 'calculated', status: 'ok' },
    issue_price: { value: 99.612, source: 'calculated', status: 'ok' },
    reference_rate: { value: 4.1, source: 'entered', status: 'ok' },
    modified_duration: { value: 7.71, source: 'calculated', status: 'ok' },
  });
  it('fills only empty fields and never overwrites an entered or document value', () => {
    const s = state({ ...PRICED, [P.coupon]: '5.375' });
    const out = withCalculated(s, ok(answer));
    expect(out.f).toEqual(s.f);                                   // values untouched
    expect(out.f[P.reofferYield]).toBeUndefined();
    expect(out.fieldMeta![P.reofferYield]).toMatchObject({ status: 'expected', suggestion: '5.3', calc: true });
    expect(out.fieldMeta![P.issuePrice]).toMatchObject({ suggestion: '99.612', calc: true });
    expect(out.fieldMeta?.[P.coupon]).toBeUndefined();            // entered coupon keeps its own record
    expect(out.fieldMeta?.[A.benchmarkYield]).toBeUndefined();
    const doc = withCalculated({ ...s, f: { ...s.f, [P.reofferYield]: '5.31' }, fieldMeta: { [P.reofferYield]: { status: 'set', source: 'Document: OM.pdf', by: 'u', at: '' } } } as BdtState, ok(answer));
    expect(doc.f[P.reofferYield]).toBe('5.31');
    expect(doc.fieldMeta![P.reofferYield].source).toBe('Document: OM.pdf');
  });
  it('stores the service stamp with every calculated value', () => {
    const rec = withCalculated(state(PRICED), ok(answer)).fieldMeta![P.reofferYield];
    expect(rec.stamp).toEqual(STAMP);
    expect(rec.source).toBe('IssuePort Analytics · deal-A-1');
    expect(rec.at).toBe('2026-12-19T10:00:00.000Z');
  });
  it('updates a calculated value automatically and drops it when the service stops calculating it', () => {
    const first = withCalculated(state(PRICED), ok(answer));
    const next = withCalculated(first, ok(response({ reoffer_yield: { value: 5.35, source: 'calculated', status: 'ok' } }, { stamp: { ...STAMP, input_hash: 'h-2' } })));
    expect(next.fieldMeta![P.reofferYield]).toMatchObject({ suggestion: '5.35', stamp: { input_hash: 'h-2' } });
    expect(next.fieldMeta?.[P.coupon]).toBeUndefined();
    expect(withCalculated(first, ok(answer))).toBe(first);         // same answer: nothing changes
  });
  it('keeps calculated values out of Messages, alerts and XML until a banker confirms them', () => {
    const calc = withCalculated(state(PRICED), ok(answer));
    expect(externalState(calc).f[P.reofferYield]).toBeUndefined();
    const confirmed = confirmExpected(calc, P.reofferYield, 'banker-1');
    expect(confirmed.f[P.reofferYield]).toBe('5.3');
    expect(fieldRecord(confirmed, P.reofferYield)).toMatchObject({ status: 'set', source: 'IssuePort Analytics · deal-A-1' });
    expect(externalState(confirmed).f[P.reofferYield]).toBe('5.3');
  });
  it('on disagree keeps the entered value, shows the service value beside it and turns the checker amber', () => {
    const s = state({ ...PRICED, [P.reofferYield]: '5.40' });
    const r = ok(response({ reoffer_yield: { value: 5.4, source: 'entered', status: 'disagree', calculated_value: 5.3, note: 'reference + spread' } }));
    expect(withCalculated(s, r).f[P.reofferYield]).toBe('5.40');
    expect(withCalculated(s, r).fieldMeta?.[P.reofferYield]).toBeUndefined();
    expect(analyticsOverlay(s, r)[P.reofferYield]).toEqual({ kind: 'disagree', value: '5.3', note: 'reference + spread' });
    const checks = analyticsChecks(s, r);
    expect(checks).toEqual([{ l: 'warn', src: 'analytics', path: P.reofferYield, t: 'Reoffer yield differs from the calculated value', d: 'Entered 5.40 · Calculated 5.3 · reference + spread' }]);
  });
});

describe('fallback', () => {
  it.each(['not_configured', 'timeout', 'unreachable', 'upstream_error'] as const)('shows calculated fields as pending when the service is %s', (reason) => {
    const s = state({ ...PRICED, [P.coupon]: '5.25' }), down: AnalyticsResult = { state: 'unavailable', reason };
    const o = analyticsOverlay(s, down);
    expect(o[P.reofferYield]).toEqual({ kind: 'pending' });
    expect(o[P.issuePrice]).toEqual({ kind: 'pending' });
    expect(o[P.coupon]).toBeUndefined();                           // entered: not pending
    expect(withCalculated(s, down)).toBe(s);                       // nothing guessed, nothing written
    expect(analyticsChecks(s, down)).toEqual([{ l: 'warn', src: 'analytics', t: 'Analytics unavailable' }]);
  });
  it('shows one "Analytics unavailable" item however many tranches are waiting', () => {
    const down: AnalyticsResult = { state: 'unavailable', reason: 'timeout' };
    expect(dedupeUnavailable([...analyticsChecks(state({}), down), ...analyticsChecks(state({}), down, 'B')])).toHaveLength(1);
  });
  it('maps service checks red, amber and info onto the traffic light', () => {
    const r = ok(response({}, { checks: [{ id: 'coupon.stub', level: 'red', message: 'First coupon is before settlement' }, { id: 'px.round', level: 'amber', message: 'Issue price rounding differs' }, { id: 'settle.tn', level: 'info', message: 'Settlement T+5 differs from profile default T+1' }] }));
    expect(analyticsChecks(state({}), r, 'B').map(c => [c.l, c.t, c.info ?? false])).toEqual([
      ['fail', 'Tranche B: First coupon is before settlement', false], ['warn', 'Tranche B: Issue price rounding differs', false], ['pass', 'Tranche B: Settlement T+5 differs from profile default T+1', true]]);
  });
});

describe('settlement', () => {
  afterEach(() => setAnalyticsAuthoritative());
  const usd = { currency: 'USD', issueDate: '2026-12-15', pricingDate: '2026-12-08', settlementDate: '2026-12-15', maturityDate: '2036-12-15', tenor: '10Y', interestType: 'FIXED' } as never;
  const fill = state({ [P.pricingDate]: '2026-12-08', [P.settlementDate]: '2026-12-15', [P.maturityDate]: '2036-12-15' });
  it('never flags T+5 on a new USD issue, whichever way the switch is set', () => {
    for (const on of [false, true]) {
      setAnalyticsAuthoritative(on);
      expect(validateDeal(usd, undefined, 'Priced').results.filter(r => r.severity !== 'info' && /settlement/i.test(`${r.id} ${r.title}`))).toEqual([]);
      expect(validateDeal({ ...(usd as object), issueDate: '2026-12-08' } as never, undefined, 'Priced').results.map(r => r.id)).not.toContain('settlement-convention');
      expect(unifiedChecks(fill, undefined, '10Y').filter(c => c.l !== 'pass' && /settlement/i.test(c.t))).toEqual([]);
    }
  });
});

describe('analyticsAuthoritative switch', () => {
  afterEach(() => setAnalyticsAuthoritative());
  // Maturity on a Saturday, 7 years against a 10Y tenor, and mid-swap + spread that does not add up to the yield.
  const bad = state({ [P.currency]: 'EUR', [P.pricingDate]: '2027-01-08', [P.settlementDate]: '2027-01-15', [P.maturityDate]: '2034-01-14', [P.midSwapRate]: '3.00', [P.spreadToBenchmark]: '100', [P.reofferYield]: '4.50', [P.coupon]: '4.5' });
  const old = (items: { t: string }[]) => items.map(c => c.t).filter(t => /business day|inconsistent with tenor|Spread \+ mid-swap/.test(t));
  it('is off by default', () => expect(ANALYTICS_AUTHORITATIVE).toBe(false));
  it('off: the old date, holiday and yield checks run, and "Analytics unavailable" is added beside them', () => {
    const base = unifiedChecks(bad, undefined, '10Y');
    expect(old(base)).toEqual(expect.arrayContaining([
      expect.stringMatching(/Maturity date 2034-01-14 is not a TARGET2 business day/), expect.stringMatching(/inconsistent with tenor 10Y/), 'Spread + mid-swap ≠ reoffer yield']));
    const shown = [...base, ...analyticsChecks(bad, { state: 'unavailable', reason: 'not_configured' })];
    expect(shown.filter(c => c.t === 'Analytics unavailable')).toHaveLength(1);
    expect(old(shown)).toEqual(old(base));
    const live = [...base, ...analyticsChecks(bad, ok(response({}, { checks: [{ id: 'mat.roll', level: 'amber', message: 'Maturity falls on a Saturday' }] })))];
    expect(old(live)).toEqual(old(base));
    expect(live.map(c => c.t)).toContain('Maturity falls on a Saturday');
  });
  it('on: exactly the listed rules stop, everything else stays', () => {
    const before = unifiedChecks(bad, undefined, '10Y').map(c => c.t);
    setAnalyticsAuthoritative(true);
    const after = unifiedChecks(bad, undefined, '10Y').map(c => c.t);
    expect(old(after.map(t => ({ t })))).toEqual([]);
    expect(before.filter(t => !after.includes(t)).every(t => /business day|inconsistent with tenor|Spread \+ mid-swap|Price, coupon and yield|coupon\/yield|Coupon dates/.test(t))).toBe(true);
    const ids = (on: boolean) => { setAnalyticsAuthoritative(on); return validateDeal({ currency: 'EUR', issueDate: '2027-01-16', pricingDate: '2027-01-09', settlementDate: '2027-01-16', maturityDate: '2040-01-14', tenor: '10Y', interestType: 'FIXED', interestPaymentFrequency: 'ANNUAL', coupon: '1%', reofferYield: '6%', midSwapRate: '3%', reofferSpread: '100bps' } as never, undefined, 'Priced').results.map(r => r.id); };
    expect(ids(false).filter(id => ANALYTICS_RETIRED_RULE_IDS.has(id)).sort()).toEqual([...ANALYTICS_RETIRED_RULE_IDS].sort());
    expect(ids(true).filter(id => ANALYTICS_RETIRED_RULE_IDS.has(id))).toEqual([]);
  });
});

describe('calling the adapter', () => {
  const req = (spread: number): AnalyticsRequest => ({ request_id: `d-A-${spread}`, profile_id: 'USD-SEC-CORP', coupon_type: 'fixed', spread_bp: spread, scenarios_bp: [] });
  const reply = (y: number): AdapterReply => ({ ok: true, edge_ms: 5, response: response({ reoffer_yield: { value: y, source: 'calculated', status: 'ok' } }) });
  beforeEach(() => { vi.useFakeTimers(); resetAnalytics(); });
  afterEach(() => { setAnalyticsTransport(null); vi.useRealTimers(); });

  it('debounces field changes into one call', async () => {
    const transport = vi.fn(async (_body: { request: AnalyticsRequest }, _signal: AbortSignal) => reply(5.3)); setAnalyticsTransport(transport);
    requestAnalytics('d', '', req(118)); requestAnalytics('d', '', req(119)); requestAnalytics('d', '', req(120));
    expect(transport).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(300);
    expect(transport).toHaveBeenCalledTimes(1);
    expect(transport.mock.calls[0][0].request.spread_bp).toBe(120);
    requestAnalytics('d', '', req(120));                             // unchanged inputs: no second call
    await vi.advanceTimersByTimeAsync(300);
    expect(transport).toHaveBeenCalledTimes(1);
  });
  it('never lets an older answer overwrite a newer one', async () => {
    const release: Record<number, (r: AdapterReply) => void> = {}, aborted: number[] = [];
    setAnalyticsTransport((body, signal) => new Promise(res => { const n = body.request.spread_bp!; signal.addEventListener('abort', () => aborted.push(n)); release[n] = res; }));
    requestAnalytics('d', '', req(120)); await vi.advanceTimersByTimeAsync(300);
    requestAnalytics('d', '', req(115)); await vi.advanceTimersByTimeAsync(300);
    expect(aborted).toEqual([120]);                                  // the stale request is cancelled
    release[115](reply(5.25)); await vi.advanceTimersByTimeAsync(0);
    release[120](reply(5.3)); await vi.advanceTimersByTimeAsync(0);  // the old answer arrives last
    const r = getAnalytics('d');
    expect(r.state === 'ok' && r.response.fields.reoffer_yield?.value).toBe(5.25);
  });
  it('falls back when secrets are missing, the service is down or the call throws, and keeps tranches apart', async () => {
    const unset = vi.fn(async (): Promise<AdapterReply> => ({ unavailable: true, reason: 'not_configured' }));
    setAnalyticsTransport(unset);
    requestAnalytics('d', '', req(120)); await vi.advanceTimersByTimeAsync(300);
    requestAnalytics('d', 't2', req(95)); await vi.advanceTimersByTimeAsync(300);
    expect(getAnalytics('d')).toEqual({ state: 'unavailable', reason: 'not_configured' });
    expect(getAnalytics('d', 't2')).toEqual({ state: 'unavailable', reason: 'not_configured' });
    expect(unset).toHaveBeenCalledTimes(1);                          // secrets missing: not asked again for every tranche
    resetAnalytics();
    setAnalyticsTransport(async (b) => (b.tranche === 't2' ? reply(4.9) : { unavailable: true, reason: 'upstream_error' }));
    requestAnalytics('d', '', req(120)); requestAnalytics('d', 't2', req(95));
    await vi.advanceTimersByTimeAsync(300);
    expect(getAnalytics('d')).toEqual({ state: 'unavailable', reason: 'upstream_error' });
    expect(getAnalytics('d', 't2').state).toBe('ok');
    resetAnalytics();
    setAnalyticsTransport(async () => { throw new Error('network'); });
    requestAnalytics('d', '', req(121)); await vi.advanceTimersByTimeAsync(300);
    expect(getAnalytics('d')).toEqual({ state: 'unavailable', reason: 'unreachable' });
    resetAnalytics();
    setAnalyticsTransport(async () => ({ unavailable: true, reason: 'timeout' }));
    requestAnalytics('d', '', req(122)); await vi.advanceTimersByTimeAsync(300);
    expect(getAnalytics('d')).toEqual({ state: 'unavailable', reason: 'timeout' });
    requestAnalytics('d', '', null);
    expect(getAnalytics('d').state).toBe('idle');
  });
});
