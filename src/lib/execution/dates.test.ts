import { describe, expect, it } from 'vitest';
import { dateChecks } from './dates';
import { unifiedChecks, type BdtState } from '../bdt-bridge';
import { withExpected, pricingCompleteness } from '../fieldStatus';
import { buildMsgText } from '../msgFormat';

const MAT = 'IssuanceDataGroup/Product/Maturity/MaturityDate', SD = 'IssuanceDataGroup/Issuance/SettlementDate', PD = 'IssuanceDataGroup/Issuance/PricingDate', CCY = 'IssuanceDataGroup/Issuance/SpecifiedCurrency';
const st = (f: Record<string, string>, stage = 2, fieldMeta?: BdtState['fieldMeta']) => ({ stage, f: { [CCY]: 'EUR', ...f }, parties: [{ PartyName: 'Sasol', Roles: ['ISSUER'] }], ids: [], ratings: [], docs: [], contacts: [], fieldMeta } as unknown as BdtState);
const issues = (c: { l: string; t: string }[]) => c.filter(x => x.l !== 'pass').map(x => x.t);

describe('tenor and maturity', () => {
  it('no Deal Checker issue for a 10Y tranche without maturity at IPTs', () => {
    const c = unifiedChecks(st({}, 2), undefined, '10Y').filter(x => x.l !== 'pass');
    expect(c.map(x => `${x.t} ${x.d ?? ''}`).join('\n')).not.toMatch(/maturity/i);
  });
  it('does no calendar or tenor arithmetic in the app: those checks come from the Analytics Service', () => {
    expect(issues(dateChecks(st({ [MAT]: '2037-01-17' }), '10Y'))).toEqual([]); // a Saturday
    expect(issues(dateChecks(st({ [SD]: '2027-01-15', [MAT]: '2034-01-16' }), '10Y'))).toEqual([]);
    const s = withExpected(st({ [SD]: '2026-12-25' }), '10Y');
    expect(s.fieldMeta?.[MAT]).toBeUndefined();
    expect(s.f[MAT]).toBeUndefined();
  });
  it('settlement must follow pricing', () => expect(issues(dateChecks(st({ [PD]: '2027-01-15', [SD]: '2027-01-15' }))).join()).toMatch(/not after the pricing date/));
  it('missing maturity flagged at Priced', () => expect(pricingCompleteness(st({}, 5, {})).map(c => c.d)).toContain(MAT));
  it('MSG shows tenor until maturity is Set, then date with tenor', () => {
    const ws = { version: 1, tranches: [{ id: 'a', label: 'A', currency: 'EUR', amount: 5e8, tenor: '10Y', rateType: 'fixed', values: {} }], plannedTotals: {}, aggregateUsd: null, fx: {} } as never;
    expect(buildMsgText({ state: st({}, 2), ws, borrower: 'Sasol', event: 'ipt' })).toMatch(/^TENOR\s+: 10Y$/m);
    const set = st({ [MAT]: '2037-01-15' }, 5, { [MAT]: { status: 'set', source: 'x', by: '', at: '' } });
    const txt = buildMsgText({ state: set, ws, borrower: 'Sasol', event: 'pricing' });
    expect(txt).toMatch(/^MATURITY\s+: 15-JAN-2037 \(10Y\)$/m);
    expect(txt).not.toMatch(/^TENOR/m);
  });
});
