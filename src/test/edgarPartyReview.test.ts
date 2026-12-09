import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { mapEdgarRecord, fillProposals, type EdgarPayload } from '@/lib/taxonomy/edgarCrosswalk';
import { groupParties, mergeParties, sectionHeading, type PartyRow } from '@/lib/taxonomy/partyReview';
import { agencyLabel, outlookLabel, ratingsLabel, roleLabel } from '@/lib/taxonomy/labels';

const fx = (n: string) => JSON.parse(readFileSync(join(process.cwd(), 'reference/edgar-intake/fixtures', `${n}.json`), 'utf8')) as EdgarPayload;
const partiesOf = (n: string) => mapEdgarRecord(fx(n)).proposals.find(x => x.group === 'parties')!;

describe('EDGAR party review grouping', () => {
  it('groups the Equinix FWP into Borrower side 2, Joint bookrunners 11, Co-managers 10', () => {
    const blocks = groupParties(partiesOf('equinix-fwp').payload as PartyRow[]);
    const heads = blocks.flatMap(b => b.sections.map(sectionHeading));
    expect(heads).toEqual(['Borrower side (2)', 'Joint bookrunners (11)', 'Co-managers (10)']);
    expect(blocks.map(b => b.title)).toEqual(['Borrower side', 'Syndicate']);
  });
  it('uses the role-list quote at the section header, else deal.managers', () => {
    const rows: PartyRow[] = [{ PartyName: 'A', Roles: ['JOINT_BOOKRUNNER'] }, { PartyName: 'B', Roles: ['CO_MANAGER'] }, { PartyName: 'T', Roles: ['TRUSTEE'] }];
    const secs = groupParties(rows, { 'deal.bookrunners': 'BR quote', 'deal.managers': 'M quote' }).flatMap(b => b.sections);
    expect(secs.map(s => [s.title, s.quote])).toEqual([['Joint bookrunners', 'BR quote'], ['Co-managers', 'M quote'], ['Agents and other roles', 'M quote']]);
  });
});

describe('per-row accept merging', () => {
  it('merges an accepted row into the single list, one row per party, roles combined', () => {
    const cur: PartyRow[] = [{ PartyName: 'Goldman Sachs & Co. LLC', LEIIdentifier: 'X', Roles: ['CO_MANAGER'] }];
    const out = mergeParties(cur, [{ PartyName: 'goldman sachs & co. llc', Roles: ['JOINT_BOOKRUNNER'] }, { PartyName: 'New Bank', Roles: ['CO_MANAGER'] }]);
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({ LEIIdentifier: 'X', Roles: ['CO_MANAGER', 'JOINT_BOOKRUNNER'] });
    expect(cur[0].Roles).toEqual(['CO_MANAGER']);
  });
  it('accepting rows one at a time equals Accept all', () => {
    const fp = fillProposals(mapEdgarRecord(fx('equinix-fwp')), 'EDGAR', { f: {}, parties: [] }).find(x => x.g === 'parties')!;
    expect(fp.rows).toHaveLength(23);
    const oneByOne = fp.rows!.reduce((acc, r) => mergeParties(acc, [r]), [] as PartyRow[]);
    expect(oneByOne).toEqual(fp.payload);
    expect(oneByOne.map(r => r.Roles[0]).slice(0, 2)).toEqual(['ISSUER', 'GUARANTOR']);
  });
  it('only offers rows that would change the current list', () => {
    const all = partiesOf('equinix-fwp').payload as PartyRow[];
    const fp = fillProposals(mapEdgarRecord(fx('equinix-fwp')), 'EDGAR', { f: {}, parties: all.slice(0, 5) }).find(x => x.g === 'parties')!;
    expect(fp.rows).toHaveLength(18);
  });
});

describe('display labels (codes unchanged)', () => {
  it('labels agencies, outlooks and roles', () => {
    expect(['MOODYS', 'SNPG', 'FITCH', 'DBRS'].map(agencyLabel)).toEqual(["Moody's", 'S&P', 'Fitch', 'DBRS Morningstar']);
    expect(outlookLabel('STABLE')).toBe('stable');
    expect(['JOINT_BOOKRUNNER', 'CO_MANAGER', 'ISSUER', 'GUARANTOR'].map(roleLabel)).toEqual(['Joint bookrunner', 'Co-manager', 'Issuer', 'Guarantor']);
    expect(ratingsLabel([{ RatingAgency: 'MOODYS', RatingValue: 'A1', RatingOutlook: 'STABLE' }])).toBe("Moody's A1 stable");
  });
  it('keeps codes in the stored ratings and parties payloads', () => {
    const r = mapEdgarRecord(fx('toyota-fwp')).proposals.find(x => x.group === 'ratings')!;
    expect((r.payload as any[]).every(x => ['MOODYS', 'SNPG', 'FITCH', 'DBRS'].includes(x.RatingAgency))).toBe(true);
    expect((partiesOf('equinix-fwp').payload as PartyRow[])[2].Roles).toEqual(['JOINT_BOOKRUNNER']);
  });
});
