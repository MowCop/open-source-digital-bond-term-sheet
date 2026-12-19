import { describe, expect, it } from 'vitest';
import { NEW_ISSUE_SETTLEMENT_RULE, SECONDARY_SETTLEMENT_CYCLES, secondarySettlementCycle } from '../../supabase/functions/_shared/settlement-cycles';

const days = (ccy: string, date: string) => secondarySettlementCycle(ccy, date)?.days ?? null;

describe('secondary-market settlement cycles (effective-dated)', () => {
  it('USD is T+1 from 28 May 2024', () => {
    expect(days('USD', '2024-05-28')).toBe(1);
    expect(days('USD', '2026-12-08')).toBe(1);
    expect(days('USD', '2024-05-27')).toBeNull(); // not recorded before the effective date
  });
  it('EUR, GBP and CHF are T+2 until Friday 8 October 2027 and T+1 from Monday 11 October 2027', () => {
    for (const ccy of ['EUR', 'GBP', 'CHF']) {
      expect(days(ccy, '2026-12-08')).toBe(2);
      expect(days(ccy, '2027-10-08')).toBe(2);
      expect(days(ccy, '2027-10-11')).toBe(1);
      expect(days(ccy, '2028-01-03')).toBe(1);
    }
  });
  it('records nothing for other currencies or unreadable dates, rather than guessing', () => {
    expect(days('JPY', '2026-12-08')).toBeNull();
    expect(days('EUR', '8 Oct 2027')).toBeNull();
  });
  it('keeps the data in one table and states that new issues are outside it', () => {
    expect(SECONDARY_SETTLEMENT_CYCLES.map(c => `${c.currency} T+${c.days}`).sort()).toEqual(['CHF T+1', 'CHF T+2', 'EUR T+1', 'EUR T+2', 'GBP T+1', 'GBP T+2', 'USD T+1']);
    expect(NEW_ISSUE_SETTLEMENT_RULE).toMatch(/15c6-1\(d\)/);
  });
});
