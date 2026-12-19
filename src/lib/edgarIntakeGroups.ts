/** One EDGAR queue row per deal group; every accession remains in the group's filing trail. Pure, no UI. */
import { segmentFromCode, type IssuerSegment } from './issuerSegments';

export interface EdgarGroupRow {
  id: string;
  deal_group_id?: string | null;
  deal_group_flags?: string[] | null;
  status: string;
  deal_id: string | null;
  reviewed_at: string | null;
  received_at: string;
  filing_date: string | null;
  form: string;
  accession: string;
  stage: string;
}

export interface EdgarDealGroup<T extends EdgarGroupRow> {
  id: string;
  filings: T[];
  latest: T;
  status: string;
  deal_id: string | null;
  reviewed_at: string | null;
  trail: string;
  flags: string[];
}

const filingOrder = <T extends EdgarGroupRow>(a: T, b: T) =>
  `${a.filing_date ?? ''}|${a.received_at}|${a.accession}`.localeCompare(`${b.filing_date ?? ''}|${b.received_at}|${b.accession}`);
export const filingTrailLabel = (r: Pick<EdgarGroupRow, 'form' | 'stage'>) => r.stage === 'preliminary' ? 'Prelim' : r.form;

export function buildDealGroups<T extends EdgarGroupRow>(rows: T[]): EdgarDealGroup<T>[] {
  const by = new Map<string, T[]>();
  for (const row of rows) {
    const id = row.deal_group_id ?? `legacy:${row.id}`;
    by.set(id, [...(by.get(id) ?? []), row]);
  }
  return [...by.entries()].map(([id, filings]) => {
    filings.sort(filingOrder);
    const latest = filings[filings.length - 1];
    const linked = filings.some(r => r.status === 'linked');
    const pending = filings.filter(r => r.status === 'new' || r.status === 'in_review');
    // A later repeat must not hide an earlier filing that still needs review.
    const status = linked && pending.length ? 'update_available' : linked ? 'linked' : (pending.at(-1)?.status ?? latest.status);
    const ignoredTimes = filings.filter(r => r.status === 'ignored' && r.reviewed_at).map(r => r.reviewed_at!).sort();
    return {
      id, filings, latest, status,
      deal_id: filings.find(r => r.deal_id)?.deal_id ?? null,
      reviewed_at: ignoredTimes.at(-1) ?? null,
      trail: filings.map(r => `${filingTrailLabel(r)} ${r.filing_date ?? '—'}`).join(' → '),
      flags: [...new Set(filings.flatMap(r => r.deal_group_flags ?? []))],
    };
  }).sort((a, b) => filingOrder(b.latest, a.latest));
}

export const groupStatusLabel = (status: string) => status === 'update_available' ? 'Update available' : status;
export const canToggleGroupIgnore = (status: string) => !['linked', 'update_available', 'duplicate'].includes(status);

/** Only an explicitly supplied EDGAR segment counts; nothing is inferred from issuer names or SIC codes here. */
export const edgarSegment = (payload: unknown): IssuerSegment | null => {
  const deal = (payload as { deal?: { issuer_segment?: unknown } } | null)?.deal;
  return segmentFromCode(deal?.issuer_segment);
};
/** Latest stated value wins; an earlier-only value still tags the group, matching merged review proposals. */
export function edgarGroupSegment<T extends EdgarGroupRow & { payload?: unknown }>(group: EdgarDealGroup<T>): IssuerSegment | null {
  for (const filing of [...group.filings].reverse()) {
    const segment = edgarSegment(filing.payload);
    if (segment) return segment;
  }
  return null;
}
