/** Merge a deal group's filings for review: latest values win, earlier-only values remain, sources stay visible. */
import { mapEdgarRecord, type EdgarMapping, type EdgarPayload, type EdgarProposal } from './edgarCrosswalk';
import { ratingsLabel, roleLabel } from './labels';
import { mergeParties, type PartyRow } from './partyReview';

export interface EdgarGroupSource {
  form: string;
  accession: string;
  payload: unknown;
  filing_date?: string | null;
  received_at: string;
}
export interface EdgarGroupMapping { mapping: EdgarMapping; payload: EdgarPayload; source: string }

const sourceOf = (r: EdgarGroupSource) => `EDGAR ${r.form} ${r.accession}`;
const proposalKey = (p: EdgarProposal) => `${p.tranche ?? 'deal'}:${p.path ?? `group:${p.group}`}`;
const unique = <T>(rows: T[]) => [...new Map(rows.map(r => [JSON.stringify(r), r])).values()];
const byKey = (rows: any[], key: (r: any) => string) => [...new Map(rows.map(r => [key(r), r])).values()];

function mergeGroupProposal(previous: EdgarProposal, next: EdgarProposal): EdgarProposal {
  let payload = next.payload ?? [];
  if (next.group === 'parties') payload = mergeParties((previous.payload ?? []) as PartyRow[], (next.payload ?? []) as PartyRow[]);
  if (next.group === 'docs') payload = byKey([...(previous.payload ?? []), ...payload] as any[], r => r.DocumentName);
  if (next.group === 'ratings') payload = byKey([...(previous.payload ?? []), ...payload] as any[], r => r.RatingAgency);
  if (next.group === 'ids') payload = byKey([...(previous.payload ?? []), ...payload] as any[], r => r.Type);
  let value = next.value;
  if (next.group === 'parties') value = (payload as PartyRow[]).map(x => `${x.PartyName} (${x.Roles.map(roleLabel).join(', ')})`).join('; ');
  if (next.group === 'ratings') value = ratingsLabel(payload as any[]);
  if (next.group === 'docs') value = (payload as any[]).map(x => x.DocumentName).join('; ');
  if (next.group === 'ids') value = (payload as any[]).map(x => `${x.Type} ${x.Value}`).join(', ');
  return {
    ...previous, ...next, payload, value,
    quote: next.quote ?? previous.quote,
    quotes: { ...(previous.quotes ?? {}), ...(next.quotes ?? {}) },
    source: [previous.source, next.source].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(' + '),
  };
}

export function mapEdgarGroup(records: EdgarGroupSource[]): EdgarGroupMapping {
  if (!records.length) throw new Error('An EDGAR deal group needs at least one filing');
  const ordered = [...records].sort((a, b) => `${a.filing_date ?? ''}|${a.received_at}|${a.accession}`.localeCompare(`${b.filing_date ?? ''}|${b.received_at}|${b.accession}`));
  const mappings = ordered.map(r => ({ record: r, mapping: mapEdgarRecord(r.payload as EdgarPayload), source: sourceOf(r) }));
  const latest = mappings[mappings.length - 1];
  const proposals = new Map<string, EdgarProposal>();
  for (const { mapping, source } of mappings) {
    for (const original of mapping.proposals) {
      const proposal = { ...original, source };
      const key = proposalKey(proposal);
      const previous = proposals.get(key);
      if (!previous) proposals.set(key, proposal);
      else if (proposal.group) proposals.set(key, mergeGroupProposal(previous, proposal));
      else if (proposal.path === 'x:notes') proposals.set(key, { ...proposal, value: [previous.value, proposal.value].filter((x, i, a) => a.indexOf(x) === i).join(' '), source: [previous.source, source].filter(Boolean).join(' + ') });
      else proposals.set(key, proposal);
    }
  }
  const payloads = mappings.map(x => x.mapping && x.record.payload as EdgarPayload);
  const tranches: Record<string, unknown>[] = [];
  for (const p of payloads) (p.tranches ?? []).forEach((t, i) => { tranches[i] = { ...(tranches[i] ?? {}), ...t }; });
  return {
    mapping: {
      ...latest.mapping,
      proposals: [...proposals.values()],
      noHome: unique(mappings.flatMap(x => x.mapping.noHome.map(n => ({ ...n, source: x.source })))),
      gaps: unique(mappings.flatMap(x => x.mapping.gaps)),
      openQuestions: unique(mappings.flatMap(x => x.mapping.openQuestions.map(q => ({ ...q, source: x.source })))),
      warnings: [...new Set(mappings.flatMap(x => x.mapping.warnings))],
    },
    payload: { ...latest.record.payload as EdgarPayload, tranches },
    source: latest.source,
  };
}
