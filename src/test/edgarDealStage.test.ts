import { describe, it, expect } from 'vitest';
import { edgarDealStage, edgarStage } from '@/lib/taxonomy/edgarCrosswalk';
describe('EDGAR filing → deal lifecycle stage', () => {
  it('FWP / final 424B → Priced', () => expect(edgarDealStage(edgarStage('FWP', 'final').stage)).toBe('Priced'));
  it('preliminary → Launched, never Settled', () => expect(edgarDealStage(edgarStage('424B5', 'preliminary').stage)).toBe('Launched'));
});
