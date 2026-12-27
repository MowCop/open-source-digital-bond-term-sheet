import { describe, it, expect } from 'vitest';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mapEdgarRecord, edgarStage, fillProposals, type EdgarPayload, type EdgarMapping } from '@/lib/taxonomy/edgarCrosswalk';
import { EDGAR_SEGMENTS } from '@/lib/taxonomy/edgarCrosswalk';
import { ISSUER_SEGMENTS } from '@/lib/issuerSegments';
import { matchPreliminaries, type MatchRecord } from '@/lib/taxonomy/edgarMatch';
import { matchTrancheTargets, applyTrancheValue, laterTrancheGroups } from '@/lib/edgarTrancheReview';
import { identifierChecks, validCUSIP } from '@/lib/conventionChecks';
import { emptyState, refreshAuto, buildXML } from '@/lib/termsheet/index.js';

const fx = (n: string) => JSON.parse(readFileSync(join(process.cwd(), 'reference/edgar-intake/fixtures', `${n}.json`), 'utf8')) as EdgarPayload;
const I = 'IssuanceDataGroup/Issuance/', PR = 'IssuanceDataGroup/Product/', IP = PR + 'InterestPayment/';
const v = (m: EdgarMapping, path: string, tranche: number | null = 0) => m.proposals.find(p => p.path === path && p.tranche === tranche)?.value;
const grp = (m: EdgarMapping, g: string, tranche: number | null = null) => m.proposals.find(p => p.group === g && p.tranche === tranche)?.payload as any[];
const gaps = (m: EdgarMapping) => m.gaps.map(g => g.code);

const bmo = mapEdgarRecord(fx('bmo-fwp'));
const toyota = mapEdgarRecord(fx('toyota-fwp'));
const equinix = mapEdgarRecord(fx('equinix-fwp'));

describe('EDGAR stage mapping (user correction)', () => {
  it('preliminary → LAUNCH, FWP → PRICED, final 424B → PRICED, never FINAL', () => {
    expect(edgarStage('424B2', 'preliminary').key).toBe('LAUNCH');
    expect(edgarStage('FWP', 'final').key).toBe('PRICED');
    expect(edgarStage('424B2', 'final').key).toBe('PRICED');
    expect(edgarStage('424B5', 'final').key).toBe('PRICED');
    for (const n of ['bmo-prelim-424b2', 'bmo-fwp', 'toyota-fwp', 'equinix-prelim-424b5', 'equinix-fwp', 'bad-cusip'])
      expect(mapEdgarRecord(fx(n)).stage).not.toBe(7);
  });
});

describe('crosswalk Test cases table', () => {
  it('BMO FRN 2028', () => {
    expect(v(bmo, I + 'SpecifiedCurrency')).toBe('USD');
    expect(v(bmo, I + 'TotalAggregateAmount/Value')).toBe('550000000');
    expect(v(bmo, IP + 'InterestType')).toBe('FLOATING');
    expect(v(bmo, IP + 'FloatingRatePayment/Benchmark/BenchmarkCode')).toBe('SOFR');
    expect(v(bmo, IP + 'FloatingRatePayment/Spread/Value')).toBe('67');
    expect(v(bmo, IP + 'FloatingRatePayment/Spread/PriceType')).toBe('BASIS_POINT');
    expect(v(bmo, IP + 'FloatingRatePayment/DeterminationMethod')).toBe('INDEX');
    expect(v(bmo, PR + 'Maturity/MaturityDate')).toBe('2028-12-15');
    expect(v(bmo, I + 'IssuePrice/Value')).toBe('100');
    expect(v(bmo, I + 'PricingDate', null)).toBe('2026-12-07');
    expect(v(bmo, I + 'SettlementDate', null)).toBe('2026-12-15');
    expect(v(bmo, 'x:settlementBasis', null)).toBe('T+6');
    expect(v(bmo, IP + 'FloatingRatePayment/InterestPayments/InterestPaymentFrequency')).toBe('QUARTERLY');
    expect(v(bmo, PR + 'DayCountFraction')).toBe('ACT/360');
    expect(v(bmo, IP + 'FloatingRatePayment/InterestPayments/FirstPayment/PaymentDate')).toBe('2027-03-15');
    expect(v(bmo, PR + 'StatusOfNote/Seniority')).toBe('SENIOR');
    expect(v(bmo, PR + 'StatusOfNote/AdditionalStatusOfNote')).toBe('BAIL-IN');
    expect(v(bmo, I + 'SpecifiedDenomination/Value')).toBe('2000');
    expect(v(bmo, I + 'IntegralMultiples/Value')).toBe('1000');
    expect(grp(bmo, 'ids', 0)).toEqual([{ Type: 'CUSIP', Value: '06368M4K7' }, { Type: 'ISIN', Value: 'US06368M4K78' }]);
    expect(grp(bmo, 'parties').find(p => p.PartyName === 'BMO Capital Markets Corp.').Roles).toEqual(['JOINT_BOOKRUNNER']);
    expect(gaps(bmo)).not.toContain('sole_bookrunner');
    expect(v(bmo, 'x:notes')).toContain('Sole bookrunner: BMO Capital Markets Corp.');
    expect(v(bmo, PR + 'Optionality')).toBe('CALL');
  });
  it('Toyota FRN 2027: MTN agents flagged, no guessed role, New York flagged, ranking flagged', () => {
    expect(v(toyota, I + 'TotalAggregateAmount/Value')).toBe('2000000000');
    expect(v(toyota, IP + 'FloatingRatePayment/Spread/Value')).toBe('40');
    expect(v(toyota, IP + 'MinimumRate')).toBe('0');
    expect(v(toyota, PR + 'Maturity/MaturityDate')).toBe('2027-12-10');
    expect(v(toyota, 'x:settlementBasis', null)).toBe('T+3');
    expect(v(toyota, IP + 'FloatingRatePayment/InterestPayments/InterestPaymentFrequency')).toBe('MONTHLY');
    expect(v(toyota, PR + 'DayCountFraction')).toBe('ACT/360');
    expect(v(toyota, IP + 'FloatingRatePayment/InterestPayments/FirstPayment/PaymentDate')).toBe('2027-01-10');
    expect(v(toyota, PR + 'BusinessDayConvention/BusinessDayAdjustment')).toBe('MODIFIED_FOLLOWING');
    expect(v(toyota, I + 'SpecifiedDenomination/Value')).toBe('1000');
    expect(v(toyota, PR + 'Optionality')).toBe('NOT_APPLICABLE');
    expect(gaps(toyota)).toEqual(expect.arrayContaining(['mtn_agent', 'governing_law', 'ranking_not_stated']));
    expect(toyota.proposals.some(p => p.path === I + 'GoverningLaw/CountryCode')).toBe(false);
    expect(toyota.proposals.some(p => p.path === PR + 'StatusOfNote/Seniority')).toBe(false);
    expect(toyota.proposals.some(p => p.path === I + 'MethodOfDistribution/DistributionMethod')).toBe(false);
    expect(grp(toyota, 'ratings')).toEqual([
      { RatingAgency: 'MOODYS', RatingValue: 'A1', RatingOutlook: 'POSITIVE' },
      { RatingAgency: 'SNPG', RatingValue: 'A+', RatingOutlook: 'STABLE' },
      { RatingAgency: 'FITCH', RatingValue: 'A+', RatingOutlook: 'STABLE' }]);
    expect(v(toyota, I + 'IssuanceType', null)).toBe('PROGRAMME_NOTE');
    expect(toyota.noHome.some(n => n.label === 'Upsize option')).toBe(true);
  });
  it('Equinix 2034: long first coupon, UST spread, 11 bookrunners and 10 co-managers', () => {
    expect(v(equinix, IP + 'InterestType')).toBe('FIXED');
    expect(v(equinix, IP + 'FixedRatePayment/InterestRate')).toBe('6.3');
    expect(v(equinix, I + 'IssuePrice/Value')).toBe('99.865');
    expect(v(equinix, I + 'ReofferYield/Value')).toBe('6.32');
    expect(v(equinix, I + 'ReofferSpreadToBenchmark/Value')).toBe('140');
    expect(v(equinix, 'x:spreadConvention')).toBe('UST');
    expect(v(equinix, I + 'Benchmark/InterestRate')).toBe('4.625');
    expect(v(equinix, I + 'Benchmark/Maturity/MaturityDate')).toBe('2033-11-30');
    expect(v(equinix, I + 'SettlementDate', null)).toBe('2026-12-14');
    expect(v(equinix, 'x:settlementBasis', null)).toBe('T+5');
    expect(v(equinix, IP + 'FixedRatePayment/InterestPayments/InterestPaymentFrequency')).toBe('SEMIANNUALLY');
    expect(v(equinix, IP + 'FixedRatePayment/InterestPayments/FirstPayment/PaymentDate')).toBe('2027-08-15');
    expect(v(equinix, IP + 'FixedRatePayment/InterestPayments/FirstPayment/BrokenDateProvision/BrokenDateType')).toBe('LONG');
    expect(v(equinix, IP + 'FixedRatePayment/InterestPayments/PayableDate/Day')).toBe('15');
    expect(v(equinix, IP + 'FixedRatePayment/InterestPayments/PayableDate/Month')).toBe('2');
    expect(v(equinix, PR + 'DayCountFraction')).toBeUndefined();
    expect(v(equinix, PR + 'StatusOfNote/Seniority')).toBe('SENIOR');
    const parties = grp(equinix, 'parties');
    expect(parties.filter(p => p.Roles.includes('JOINT_BOOKRUNNER'))).toHaveLength(11);
    expect(parties.filter(p => p.Roles.includes('CO_MANAGER'))).toHaveLength(10);
    expect(parties.find(p => p.Roles.includes('GUARANTOR')).PartyName).toBe('Equinix, Inc.');
    expect(gaps(equinix)).toContain('parent_guarantee');
    expect(equinix.proposals.some(p => p.path === PR + 'GuaranteeType')).toBe(false);
    expect(v(equinix, PR + 'Optionality')).toBe('CALL');
    expect(grp(equinix, 'ids', 0)[0]).toEqual({ Type: 'CUSIP', Value: '29390XAQ7' });
  });
  it('EDGAR defaults are proposals marked as defaults', () => {
    for (const [p, val] of [[I + 'SellingRestrictions/SEC_Registered', 'true'], [I + 'SellingRestrictions/TEFRA/TefraCode', 'TEFRA_NA'], [I + 'SellingRestrictions/REGS/RegSCode', 'REGS_NA']]) {
      const x = equinix.proposals.find(y => y.path === p);
      expect(x?.value).toBe(val); expect(x?.kind).toBe('default');
    }
    expect(equinix.proposals.some(p => p.path === I + 'SecuritiesClearingSystem/Code')).toBe(false);
  });
  it('a preliminary proposes no size, and leaves it as an open question', () => {
    const pre = mapEdgarRecord({ ...fx('bmo-prelim-424b2'), tranches: [{ ...fx('bmo-prelim-424b2').tranches[0], principal_amount: 500000000 }] });
    expect(pre.stageKey).toBe('LAUNCH');
    expect(pre.proposals.some(p => p.path === I + 'TotalAggregateAmount/Value')).toBe(false);
    expect(pre.openQuestions.some(q => q.label === 'Total aggregate amount')).toBe(true);
  });
  it('an unmapped code is never proposed', () => {
    const m = mapEdgarRecord({ ...fx('equinix-fwp'), tranches: [{ ...fx('equinix-fwp').tranches[0], day_count: 'Actual/Actual (Bond basis)' }] });
    expect(m.proposals.some(p => p.path === PR + 'DayCountFraction')).toBe(false);
    expect(m.openQuestions.some(q => q.label === 'Day count fraction')).toBe(true);
  });
  it('fillProposals never re-proposes a value already recorded', () => {
    const s = emptyState() as any;
    s.f[I + 'PricingDate'] = '2026-12-07';
    const list = fillProposals(equinix, 'EDGAR FWP', s);
    expect(list.some(p => p.p === I + 'PricingDate')).toBe(false);
    expect(list.some(p => p.p === I + 'SettlementDate')).toBe(true);
  });
});

describe('CUSIP check digit (Deal Checker)', () => {
  it('passes real CUSIPs and fails the bad fixture', () => {
    expect(['06368M4K7', '89236TQR9', '29390XAQ7'].every(validCUSIP)).toBe(true);
    const bad = mapEdgarRecord(fx('bad-cusip'));
    const ids = grp(bad, 'ids', 0);
    expect(ids).toEqual([{ Type: 'CUSIP', Value: '29390XAQ8' }]);
    expect(identifierChecks({ ids }).map(c => c.l)).toEqual(['fail']);
  });
});

const rec = (id: string, p: EdgarPayload, status = 'new'): MatchRecord => ({
  id, stage: p.verdict.stage, status, filing_date: p.filing.filing_date, ciks: p.filing.ciks ?? [], registration_no: p.filing.registration_no ?? null, tranches: p.tranches,
});
describe('preliminary-to-final matching', () => {
  const all = [rec('bmo-pre', fx('bmo-prelim-424b2')), rec('eq-pre', fx('equinix-prelim-424b5'))];
  it('BMO final matches its 424B2 preliminary', () => {
    expect(matchPreliminaries(rec('bmo-f', fx('bmo-fwp')), all)).toEqual([{ id: 'bmo-pre', flags: [] }]);
  });
  it('Equinix final matches its 424B5 preliminary, flagged for the blank year', () => {
    const m = matchPreliminaries(rec('eq-f', fx('equinix-fwp')), all);
    expect(m.map(x => x.id)).toEqual(['eq-pre']);
    expect(m[0].flags.length).toBe(1);
  });
  it('Toyota has no preliminary, so the reviewer is offered Create deal', () => {
    expect(matchPreliminaries(rec('t', fx('toyota-fwp')), all)).toEqual([]);
  });
  it('ignored preliminaries are excluded, and several candidates are all returned', () => {
    expect(matchPreliminaries(rec('bmo-f', fx('bmo-fwp')), [rec('bmo-pre', fx('bmo-prelim-424b2'), 'ignored')])).toEqual([]);
    const two = matchPreliminaries(rec('bmo-f', fx('bmo-fwp')), [rec('a', fx('bmo-prelim-424b2')), rec('b', fx('bmo-prelim-424b2'))]);
    expect(two.map(x => x.id)).toEqual(['a', 'b']);
  });
  it('same shelf but different notes (or too late) do not match', () => {
    const late = { ...fx('bmo-prelim-424b2'), filing: { ...fx('bmo-prelim-424b2').filing, filing_date: '2026-11-20' } };
    expect(matchPreliminaries(rec('bmo-f', fx('bmo-fwp')), [rec('x', late)])).toEqual([]);
    const other = { ...fx('bmo-prelim-424b2'), tranches: [{ ...fx('bmo-prelim-424b2').tranches[0], maturity_year: 2031 }] };
    expect(matchPreliminaries(rec('bmo-f', fx('bmo-fwp')), [rec('x', other)])).toEqual([]);
  });
});

describe('generated BDT XML validates against the XSD', () => {
  const dir = mkdtempSync(join(tmpdir(), 'edgar-xsd-'));
  const xsd = join(process.cwd(), 'schema/icma-bond-data-taxonomy.xsd');
  for (const n of ['bmo-fwp', 'toyota-fwp', 'equinix-fwp']) it(n, () => {
    const m = mapEdgarRecord(fx(n));
    const s = emptyState() as any;
    s.stage = m.stage; s.deal = n;
    // Desk-entered items every deal carries, outside the EDGAR record.
    s.contacts = [{ Name: 'Syndicate desk', Email: 'syndicate@example.com' }];
    s.f['DocumentInformation/Disclaimer'] = 'Test disclaimer';
    s.f['IssuanceDataGroup/Issuance/DealIdentifier'] = n;
    for (const p of fillProposals(m, 'EDGAR', s)) {
      if (p.kind === 'group') s[p.g] = p.payload; else s.f[p.p] = p.val;
    }
    refreshAuto(s);
    const file = join(dir, `${n}.xml`);
    writeFileSync(file, buildXML(s) as string);
    const r = spawnSync('xmllint', ['--noout', '--schema', xsd, file], { encoding: 'utf8' });
    expect(r.stderr).toContain('validates');
    expect(r.status).toBe(0);
  });
});

describe('shared CUSIP between preliminary and final', () => {
  const withCusip = (n: string, cusip: string) => { const p = fx(n); return { ...p, tranches: p.tranches.map(t => ({ ...t, cusip })) }; };
  it('BMO FWP matches its preliminary with a strong "Same CUSIP" hint', () => {
    const pre = { ...rec('bmo-pre', withCusip('bmo-prelim-424b2', '06368M4K7')), accession: '0001193125-26-480001' };
    const m = matchPreliminaries(rec('bmo-f', fx('bmo-fwp')), [pre]);
    expect(m).toEqual([{ id: 'bmo-pre', flags: ['Same CUSIP as 0001193125-26-480001'], strong: true }]);
  });
  it('CIKs match whether or not they are zero-padded', () => {
    const f = fx('bmo-fwp');
    const fin = { ...rec('bmo-f', f), ciks: (f.filing.ciks ?? []).map(c => c.replace(/^0+/, '')) };
    expect(matchPreliminaries(fin, [rec('bmo-pre', fx('bmo-prelim-424b2'))]).map(x => x.id)).toEqual(['bmo-pre']);
  });
});

describe('later EDGAR tranches go through review, matched by CUSIP then maturity year + coupon type', () => {
  const MAT = 'IssuanceDataGroup/Product/Maturity/MaturityDate';
  const tr = (id: string, label: string, rateType: 'fixed' | 'floating', extra: Record<string, unknown> = {}) => ({ id, label, rateType, currency: 'USD', amount: null, values: {}, ...extra });
  const ws = (tranches: any[]) => ({ version: 1, shared: {}, plannedTotals: {}, fx: {}, tranches }) as any;
  const g = (edgarIndex: number, cusip: string, maturityYear: number | null, rateType: any) => ({ edgarIndex, title: 't', cusip, maturityYear, rateType, items: [] });
  it('matches by CUSIP first, even when the shape differs', () => {
    const w = ws([tr('a', 'A', 'fixed'), tr('b', 'B', 'fixed', { values: { [MAT]: '2030-01-01' } }), tr('c', 'C', 'floating', { cusip: '06368M4K7' })]);
    expect(matchTrancheTargets([g(1, '06368M4K7', 2030, 'fixed')], w)[1]).toEqual({ trancheId: 'c', by: 'cusip' });
  });
  it('then by maturity year + coupon type, never by position', () => {
    const w = ws([tr('a', 'A', 'fixed'), tr('b', 'B', 'floating', { values: { [MAT]: '2031-06-01' } }), tr('c', 'C', 'fixed', { values: { [MAT]: '2031-06-01' } })]);
    expect(matchTrancheTargets([g(1, '', 2031, 'fixed')], w)[1]).toEqual({ trancheId: 'c', by: 'maturity+coupon' });
  });
  it('asks the user to pick when nothing or several tranches match', () => {
    const w = ws([tr('a', 'A', 'fixed'), tr('b', 'B', 'fixed'), tr('c', 'C', 'fixed')]);
    expect(matchTrancheTargets([g(1, '', 2031, 'fixed')], w)[1].trancheId).toBeNull();
    const two = ws([tr('a', 'A', 'fixed'), tr('b', 'B', 'fixed', { values: { [MAT]: '2031' } }), tr('c', 'C', 'fixed', { values: { [MAT]: '2031' } })]);
    expect(matchTrancheTargets([g(1, '', 2031, 'fixed')], two)[1].trancheId).toBeNull();
  });
  it('two EDGAR tranches claiming one deal tranche both need a pick', () => {
    const w = ws([tr('a', 'A', 'fixed'), tr('b', 'B', 'fixed', { values: { [MAT]: '2031' } })]);
    const t = matchTrancheTargets([g(1, '', 2031, 'fixed'), g(2, '', 2031, 'fixed')], w);
    expect([t[1].trancheId, t[2].trancheId]).toEqual([null, null]);
  });
  it('an accepted value changes only the unsaved target tranche and records the CUSIP', () => {
    const w = ws([tr('a', 'A', 'fixed'), tr('b', 'B', 'fixed')]);
    const n = applyTrancheValue(emptyState(), w, 'b', { p: MAT, l: 'Maturity', val: '2031-06-01', src: 's' }, '06368M4K7');
    expect(n.ws.tranches[1].values[MAT]).toBe('2031-06-01');
    expect(n.ws.tranches[1].cusip).toBe('06368M4K7');
    expect(w.tranches[1].values[MAT]).toBeUndefined();
    expect(n.ws.tranches[0]).toBe(w.tranches[0]);
  });
  it('accepted amount, currency and rate proposals use the shared tranche sync', () => {
    const w = ws([tr('a', 'A', 'fixed'), tr('b', 'B', 'fixed', { amount: 300000000, values: { [I + 'TotalAggregateAmount/Value']: '300000000' } })]);
    let n = applyTrancheValue(emptyState(), w, 'b', { p: PR + 'AggregateNominalAmount/Value', l: 'Amount', val: '350000000', src: 's' });
    n = applyTrancheValue(n.state, n.ws, 'b', { p: I + 'SpecifiedCurrency', l: 'Currency', val: 'EUR', src: 's' });
    n = applyTrancheValue(n.state, n.ws, 'b', { p: IP + 'InterestType', l: 'Rate', val: 'FLOATING', src: 's' });
    expect(n.ws.tranches[1]).toMatchObject({ amount: 350000000, currency: 'EUR', rateType: 'floating' });
    expect(n.ws.tranches[1].values).toMatchObject({
      [PR + 'AggregateNominalAmount/Value']: '350000000',
      [I + 'TotalAggregateAmount/Value']: '350000000',
      [I + 'SpecifiedCurrency']: 'EUR',
      [PR + 'AggregateNominalAmount/Currency']: 'EUR',
      [IP + 'InterestType']: 'FLOATING',
    });
    expect(n.ws.tranches[0]).toBe(w.tranches[0]);
  });
  it('the admin handoff carries only tranches after A, with their EDGAR quotes', () => {
    const p = fx('equinix-fwp');
    const groups = laterTrancheGroups(mapEdgarRecord(p), p, 'EDGAR FWP x');
    expect(groups.every(x => x.edgarIndex > 0)).toBe(true);
    expect(groups.length).toBe(Math.max(0, p.tranches.length - 1));
    // The filing says every tranche is SEC registered; each later tranche is offered it, since nothing is inherited from A.
    for (const g of groups) expect(g.items.filter(x => x.p === I + 'SellingRestrictions/SEC_Registered').map(x => x.val)).toEqual(['true']);
  });
  it('tags an EDGAR deal with one of five segments when the record states it, and asks otherwise (munis are not on EDGAR)', () => {
    const base = { filing: { accession: '0000000000-26-000001', form: 'FWP', filing_date: '2026-12-09', company: 'Acme Inc' }, verdict: { stage: 'final' as const }, tranches: [] };
    const tagged = mapEdgarRecord({ ...base, deal: { issuer: 'Acme Inc', issuer_segment: 'financials' } });
    expect(tagged.proposals).toContainEqual(expect.objectContaining({ path: 'x:issuerSegment', value: 'FINANCIALS' }));
    expect(Object.keys(EDGAR_SEGMENTS)).toEqual(ISSUER_SEGMENTS.filter(s => s.id !== 'muni').map(s => s.id));
    expect(Object.values(EDGAR_SEGMENTS)).toEqual(ISSUER_SEGMENTS.filter(s => s.id !== 'muni').map(s => s.code));
    expect(mapEdgarRecord({ ...base, deal: { issuer: 'KfW', issuer_segment: 'agency' } }).proposals).toContainEqual(expect.objectContaining({ path: 'x:issuerSegment', value: 'AGENCIES' }));
    expect(mapEdgarRecord({ ...base, deal: { issuer: 'EIB', issuer_segment: 'supranational' } }).proposals).toContainEqual(expect.objectContaining({ path: 'x:issuerSegment', value: 'SUPRANATIONALS' }));
    for (const deal of [{ issuer: 'Acme Inc' }, { issuer: 'City of X', issuer_segment: 'muni' }, { issuer: 'KfW', issuer_segment: 'ssa' }]) {
      const m = mapEdgarRecord({ ...base, deal });
      expect(m.proposals.some(x => x.path === 'x:issuerSegment')).toBe(false);
      expect(m.openQuestions).toContainEqual(expect.objectContaining({ label: 'Issuer segment' }));
    }
  });
});
