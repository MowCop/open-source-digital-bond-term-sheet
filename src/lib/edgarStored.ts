/**
 * Durable EDGAR handoff: a deal linked from edgar_intake_records can re-load its
 * proposals at any time by re-running the crosswalk on the stored payload.
 * Proposals only — values equal to the saved state are dropped; nothing is saved.
 */
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { fillProposals, type FillProposal } from '@/lib/taxonomy/edgarCrosswalk';
import { laterTrancheGroups, matchTrancheTargets, currentTrancheValue, type EdgarTrancheGroup, type TrancheTarget } from '@/lib/edgarTrancheReview';
import { mapEdgarGroup } from '@/lib/taxonomy/edgarGroupReview';
import type { DealWorkspace } from '@/lib/dealWorkspace';
import type { BdtState } from '@/lib/bdt-bridge';

export interface StoredEdgarRecord { id: string; form: string; accession: string; payload: unknown; received_at: string; filing_date?: string | null }

export function useEdgarRecordsForDeal(dealId: string) {
  return useQuery({
    queryKey: ['edgar-records-for-deal', dealId],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from('edgar_intake_records').select('id, form, accession, payload, received_at, filing_date').eq('deal_id', dealId).order('received_at', { ascending: true });
      if (error) throw error;
      return (data ?? []) as StoredEdgarRecord[];
    },
    staleTime: 60_000,
  });
}

/** Deal-wide + Tranche A proposals from the whole filing group (latest wins; earlier-only values remain), minus saved values. */
export function storedFillProposals(records: StoredEdgarRecord[], saved: BdtState): FillProposal[] {
  if (!records.length) return [];
  const group = mapEdgarGroup(records);
  return fillProposals(group.mapping, group.source, { f: {}, ...(saved as any) });
}

/** Later-tranche (B+) groups from the whole filing group, matched to the deal's tranches, minus values equal to the saved tranche. */
export function storedTrancheGroups(records: StoredEdgarRecord[], ws: DealWorkspace, saved: BdtState): (EdgarTrancheGroup & TrancheTarget)[] {
  if (!records.length) return [];
  const group = mapEdgarGroup(records);
  const groups = laterTrancheGroups(group.mapping, group.payload, group.source);
  const targets = matchTrancheTargets(groups, ws, saved.f, saved.ids ?? []);
  const out: (EdgarTrancheGroup & TrancheTarget)[] = [];
  for (const g of groups) {
    const t = targets[g.edgarIndex];
    const tr = t?.trancheId ? ws.tranches.find(x => x.id === t.trancheId) : undefined;
    const items = tr ? g.items.filter(it => currentTrancheValue(tr, it.p).trim() !== it.val.trim()) : g.items;
    if (items.length) out.push({ ...g, ...t, items });
  }
  return out;
}
