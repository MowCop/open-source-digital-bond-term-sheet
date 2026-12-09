import { describe, it, expect } from 'vitest';
import { historyText } from '@/lib/fieldStatus';
describe('historyText', () => {
  it('shows a party row by name and plain values unchanged', () => {
    expect(historyText({ Roles: ['ISSUER'], Ratings: [], PartyName: 'Equinix', LEIIdentifier: '' })).toBe('Equinix');
    expect(historyText('USD 500m')).toBe('USD 500m');
    expect(historyText([{ PartyName: 'A' }, { PartyName: 'B' }])).toBe('A, B');
  });
});
