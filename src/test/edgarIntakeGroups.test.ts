import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildDealGroups, canToggleGroupIgnore, edgarGroupSegment, groupStatusLabel } from '@/lib/edgarIntakeGroups';
import { mapEdgarGroup } from '@/lib/taxonomy/edgarGroupReview';
import type { PartyRow } from '@/lib/taxonomy/partyReview';

const row = (id: string, deal_group_id: string, status: string, form: string, stage = 'final', date = '2026-12-09') => ({
  id, deal_group_id, status, form, stage, accession: id, filing_date: date,
  received_at: `${date}T12:00:00Z`, reviewed_at: null, deal_id: status === 'linked' ? 'deal-1' : null,
});

describe('EDGAR deal groups in the intake queue', () => {
  it('shows one deal with a preliminary → FWP → final filing trail', () => {
    const groups = buildDealGroups([
      row('pre', 'group-1', 'linked', '424B5', 'preliminary', '2026-12-08'),
      row('fwp', 'group-1', 'linked', 'FWP', 'final', '2026-12-09'),
      row('final', 'group-1', 'new', '424B2', 'final', '2026-12-10'),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0].latest.accession).toBe('final');
    expect(groups[0].trail).toBe('Prelim 2026-12-08 → FWP 2026-12-09 → 424B2 2026-12-10');
    expect(groups[0].filings).toHaveLength(3);
  });

  it('marks a new filing on a linked group Update available, not another deal', () => {
    const groups = buildDealGroups([
      row('fwp', 'group-1', 'linked', 'FWP'),
      row('final', 'group-1', 'new', '424B2', 'final', '2026-12-10'),
    ]);
    expect(groups).toHaveLength(1);
    expect(groupStatusLabel(groups[0].status)).toBe('Update available');
    expect(groups[0].deal_id).toBe('deal-1');
  });

  it('keeps an unreviewed deal actionable when its latest filing is a repeat', () => {
    const groups = buildDealGroups([
      row('original', 'group-1', 'new', 'FWP'),
      row('repeat', 'group-1', 'duplicate', 'FWP', 'final', '2026-12-10'),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0].latest.accession).toBe('repeat');
    expect(groups[0].status).toBe('new');
    expect(canToggleGroupIgnore(groups[0].status)).toBe(true);
  });

  it('uses the latest stated segment for filters, retaining an earlier-only segment', () => {
    const tagged = (id: string, group: string, segment?: string, date = '2026-12-09') => ({
      ...row(id, group, 'new', 'FWP', 'final', date), payload: { deal: { issuer: id, ...(segment ? { issuer_segment: segment } : {}) } },
    });
    const latest = buildDealGroups([tagged('old', 'g1', 'corporates'), tagged('new', 'g1', 'financials', '2026-12-10')]);
    expect(edgarGroupSegment(latest[0])).toBe('financials');
    const earlierOnly = buildDealGroups([tagged('old', 'g2', 'agency'), tagged('new', 'g2', undefined, '2026-12-10')]);
    expect(edgarGroupSegment(earlierOnly[0])).toBe('agency');
    expect(edgarGroupSegment(buildDealGroups([tagged('none', 'g3')])[0])).toBeNull();
  });

  it('keeps a group made only of repeats marked duplicate', () => {
    const groups = buildDealGroups([
      row('original', 'group-1', 'duplicate', 'FWP'),
      row('repeat', 'group-1', 'duplicate', 'FWP', 'final', '2026-12-10'),
    ]);
    expect(groups[0].status).toBe('duplicate');
    expect(canToggleGroupIgnore(groups[0].status)).toBe(false);
  });
});

describe('EDGAR group crosswalk review', () => {
  it('uses the latest filing but keeps FWP-only bookrunners and co-managers with their sources', () => {
    const fwp = JSON.parse(readFileSync('reference/edgar-intake/fixtures/jpmorgan-fwp.json', 'utf8'));
    const final = structuredClone(fwp);
    final.filing = { ...final.filing, accession: '0001193125-26-492755', form: '424B2', filing_date: '2026-12-10' };
    final.deal.managers = [];
    final.deal.pricing_date = '2026-12-09';
    const group = mapEdgarGroup([
      { form: 'FWP', accession: fwp.filing.accession, payload: fwp, filing_date: fwp.filing.filing_date, received_at: '2026-12-09T12:00:00Z' },
      { form: '424B2', accession: final.filing.accession, payload: final, filing_date: final.filing.filing_date, received_at: '2026-12-10T12:00:00Z' },
    ]);
    const parties = group.mapping.proposals.find(p => p.group === 'parties')!;
    const rows = parties.payload as PartyRow[];
    expect(rows.filter(p => p.Roles.includes('JOINT_BOOKRUNNER'))).toHaveLength(1);
    expect(rows.filter(p => p.Roles.includes('CO_MANAGER'))).toHaveLength(23);
    expect(parties.source).toContain('FWP 0001193125-26-491599');
    expect(parties.source).toContain('424B2 0001193125-26-492755');
    const pricing = group.mapping.proposals.find(p => p.path === 'IssuanceDataGroup/Issuance/PricingDate')!;
    expect(pricing.value).toBe('2026-12-09');
    expect(pricing.source).toBe('EDGAR 424B2 0001193125-26-492755');
    expect(group.mapping.proposals.filter(p => p.group === 'docs')).toHaveLength(1);
    expect(group.mapping.proposals.find(p => p.group === 'docs')!.payload).toHaveLength(2);
  });
});
