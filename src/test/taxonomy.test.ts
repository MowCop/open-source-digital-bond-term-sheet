import { describe, it, expect } from 'vitest';
import { validateBdt, validLEI, validISIN, exportBdtToJson } from '@/lib/taxonomy';

const base = { stage: 1, f: { 'IssuanceDataGroup/Issuance/SpecifiedCurrency': 'EUR' }, parties: [{ PartyName: 'Acme' }] };

describe('taxonomy', () => {
  it('identifier checks', () => {
    expect(validLEI('529900T8BM49AURSDO55')).toBe(true);
    expect(validLEI('529900T8BM49AURSDO56')).toBe(false);
    expect(validISIN('US0378331005')).toBe(true);
    expect(validISIN('US0378331006')).toBe(false);
  });
  it('mandate stage valid with currency and issuer', () => {
    expect(validateBdt(base).isValid).toBe(true);
  });
  it('priced stage requires pricing fields', () => {
    const r = validateBdt({ ...base, stage: 6 });
    expect(r.isValid).toBe(false);
    expect(r.stageName).toBe('Priced');
    expect(r.errors.some((e) => e.path === 'IssuanceDataGroup/Issuance/PricingDate')).toBe(true);
  });
  it('never warns on a new-issue settlement cycle (T+1, T+5 or longer) and checks only the date order', () => {
    const at = (pd: string, sd: string) => validateBdt({ ...base, f: { ...base.f, 'IssuanceDataGroup/Issuance/PricingDate': pd, 'IssuanceDataGroup/Issuance/SettlementDate': sd } });
    expect(at('2026-03-02', '2026-03-03').warnings.some((w) => /SETTLEMENT/.test(w.code))).toBe(false);
    expect(at('2026-03-02', '2026-03-09').warnings.some((w) => /SETTLEMENT/.test(w.code))).toBe(false);
    expect(at('2026-03-02', '2026-03-23').warnings.some((w) => /SETTLEMENT/.test(w.code))).toBe(false);
    expect(at('2026-03-02', '2026-02-27').errors.some((e) => e.code === 'SETTLEMENT_BEFORE_PRICING')).toBe(true);
  });
  it('json export nests paths', () => {
    const j = JSON.parse(exportBdtToJson(base));
    expect(j.ICMABondDataTaxonomy.IssuanceDataGroup.Issuance.SpecifiedCurrency).toBe('EUR');
  });
});
