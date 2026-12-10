import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { mapEdgarRecord, fillProposals, type EdgarPayload } from '@/lib/taxonomy/edgarCrosswalk';
import { emptyState, refreshAuto, buildXML } from '@/lib/termsheet/index.js';

const fixture = () => JSON.parse(readFileSync('reference/edgar-intake/fixtures/jpmorgan-fwp.json', 'utf8')) as EdgarPayload;
const partiesOf = (m: ReturnType<typeof mapEdgarRecord>) => m.proposals.find(p => p.group === 'parties')?.payload as { PartyName: string; Roles: string[] }[];

describe('EDGAR bookrunner wording and decided sole rule', () => {
  for (const prefix of ['', 'Sole ', 'Joint ', 'Lead ']) {
    for (const spelling of ['Book-Running', 'Book Running', 'Bookrunner', 'Book Runner']) {
      for (const suffix of ['', ' Manager']) {
        const role = `${prefix}${spelling}${suffix}`;
        it(`maps ${role} case-insensitively to JOINT_BOOKRUNNER`, () => {
          const p = fixture();
          p.deal = { issuer: 'JPMorgan Chase & Co.', managers: [{ name: 'J.P. Morgan Securities LLC', role: role.toUpperCase() }] };
          const m = mapEdgarRecord(p);
          expect(partiesOf(m).find(p => p.PartyName === 'J.P. Morgan Securities LLC')?.Roles).toEqual(['JOINT_BOOKRUNNER']);
          expect(m.gaps.some(g => g.code === 'sole_bookrunner')).toBe(false);
          expect(m.proposals.find(p => p.group === 'parties')?.flag).toBeUndefined();
        });
      }
    }
  }
  it('maps the stored JPMorgan self-led filing to one bookrunner and 23 co-managers', () => {
    const p = fixture();
    expect(p.filing.accession).toBe('0001193125-26-491599');
    const m = mapEdgarRecord(p);
    expect(partiesOf(m).filter(p => p.Roles.includes('JOINT_BOOKRUNNER'))).toEqual([expect.objectContaining({ PartyName: 'J.P. Morgan Securities LLC', Roles: ['JOINT_BOOKRUNNER'] })]);
    expect(partiesOf(m).filter(p => p.Roles.includes('CO_MANAGER'))).toHaveLength(23);
    expect(m.openQuestions.some(q => q.label === 'Role of J.P. Morgan Securities LLC')).toBe(false);
  });
  it('carries the sole note into AdditionalIssuanceInformation and XML without inventing a sole code', () => {
    const m = mapEdgarRecord(fixture());
    const s = emptyState();
    for (const p of fillProposals(m, 'EDGAR FWP', s)) {
      if (p.kind === 'group' && p.g) s[p.g] = p.payload;
      else if (p.p) s.f[p.p] = p.val;
    }
    refreshAuto(s);
    expect(s.f['x:notes']).toContain('Sole bookrunner: J.P. Morgan Securities LLC');
    expect(s.f['IssuanceDataGroup/Issuance/AdditionalIssuanceInformation']).toContain('Sole bookrunner: J.P. Morgan Securities LLC');
    const xml = buildXML(s);
    expect(xml).toContain('Sole bookrunner: J.P. Morgan Securities LLC');
    expect(xml).toContain('JOINT_BOOKRUNNER');
    expect(xml).not.toContain('SOLE_BOOKRUNNER');
  });
  it('leaves an unclear role as an open question, not a guessed bookrunner', () => {
    const p = fixture();
    p.deal = { issuer: 'JPMorgan Chase & Co.', managers: [{ name: 'Unclear Bank', role: 'Syndicate participant' }] };
    const m = mapEdgarRecord(p);
    expect(m.openQuestions).toContainEqual(expect.objectContaining({ label: 'Role of Unclear Bank', destination: 'no PartyRoleType mapping' }));
    expect(partiesOf(m).some(p => p.Roles.includes('JOINT_BOOKRUNNER'))).toBe(false);
  });
});