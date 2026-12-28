import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useLiveMessage } from '@/hooks/useLiveMessage';
import { emitDtsSaved } from '@/lib/dtsSaveEvent';
import { P, type BdtState } from '@/lib/bdt-bridge';
import type { DealWorkspace } from '@/lib/dealWorkspace';
import { buildMsgText } from '@/lib/msgFormat';
import { syncTrancheDetails, updateTranche } from '@/lib/trancheRows';
import type { Deal } from '@/types/bond';

const database = vi.hoisted(() => ({ deal: null as unknown, error: null as null | { message: string }, wait: null as Promise<void> | null, subscribe: null as null | ((status: string) => void) }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (table: string) => {
      if (table === 'alert_sends') {
        const chain = {
          select: () => chain, eq: () => chain, order: () => chain,
          limit: async () => ({ data: [], error: null }),
        };
        return chain;
      }
      const chain = {
        select: () => chain, eq: () => chain,
        maybeSingle: async () => { if (database.wait) await database.wait; return { data: table === 'deals' ? database.deal : null, error: table === 'deals' ? database.error : null }; },
      };
      return chain;
    },
    channel: () => {
      const chain = { on: () => chain, subscribe: (callback: (status: string) => void) => { database.subscribe = callback; return chain; } };
      return chain;
    },
    removeChannel: vi.fn(),
  },
}));

const savedState = (): BdtState => ({
  stage: 5, deal: 'Acme', ver: '1', seq: 1, contacts: [], parties: [], ratings: [], ids: [], docs: [], releases: [], suggestions: [], files: [],
  f: { [P.currency]: 'USD', [P.nominalCurrency]: 'USD', [P.totalAmount]: '500000000', [P.nominalAmount]: '500000000', [P.interestType]: 'FIXED' },
});
const savedWorkspace = (): DealWorkspace => ({
  version: 1, shared: {}, plannedTotals: {}, fx: {}, tranches: [
    { id: 'a', label: 'A', rateType: 'fixed', currency: 'USD', amount: 500e6, values: {} },
    { id: 'b', label: 'B', rateType: 'fixed', currency: 'USD', amount: 200e6, values: {} },
    { id: 'c', label: 'C', rateType: 'fixed', currency: 'USD', amount: 300e6, values: { [P.nominalAmount]: '300000000' } },
  ],
});

describe('live Standard Text after a tranche save', () => {
  it('reports refresh readiness during reconnects and surfaces failed refreshes', async () => {
    database.deal = { bdt_state: savedState(), stage: 'Priced', updated_at: '2026-12-28T07:52:00Z' };
    database.error = null;
    const { result, unmount } = renderHook(() => useLiveMessage({ id: 'refresh-test', stage: 'Priced' } as Deal));
    await waitFor(() => expect(result.current.refreshing).toBe(false));
    let finish!: () => void;
    database.wait = new Promise<void>(resolve => { finish = resolve; });
    act(() => database.subscribe!('SUBSCRIBED'));
    expect(result.current.connected).toBe(true);
    expect(result.current.refreshing).toBe(true);
    database.error = { message: 'Refresh failed' };
    await act(async () => { finish(); });
    await waitFor(() => expect(result.current.refreshing).toBe(false));
    expect(result.current.error).toBe('Refresh failed');
    act(() => database.subscribe!('CLOSED'));
    expect(result.current.connected).toBe(false);
    database.wait = null; database.error = null; unmount();
  });
  it('consumes the synced state and workspace emitted only after persistence', async () => {
    const initialState = savedState();
    const initialWs = savedWorkspace();
    database.deal = { bdt_state: initialState, deal_workspace: initialWs, stage: 'Priced', updated_at: '2026-12-09T00:00:00Z' };
    const deal = { id: 'deal-live-preview', stage: 'Priced', bdtState: initialState } as Deal;
    const { result, unmount } = renderHook(() => useLiveMessage(deal));
    await waitFor(() => expect(result.current.loaded).toBe(true));

    let edited = updateTranche(initialWs, 0, { amount: 650e6, rateType: 'floating' });
    edited = updateTranche(edited, 2, { amount: 350e6 });
    let synced = syncTrancheDetails(initialState, edited, 'a', edited.tranches[0]);
    synced = syncTrancheDetails(synced.state, synced.ws, 'c', synced.ws.tranches[2]);
    act(() => emitDtsSaved({ dealId: deal.id, state: synced.state, ws: synced.ws }));

    await waitFor(() => expect(result.current.ws?.tranches[2].amount).toBe(350e6));
    const text = buildMsgText({
      state: result.current.state!, ws: result.current.ws,
      borrower: 'Acme SA', event: 'pricing',
    });
    expect(text).toContain('TRANCHE A USD 650m FLOATING');
    expect(text.split('TRANCHE C')[1]).toContain('SIZE            : USD 350m');
    expect(text.split('TRANCHE C')[1]).not.toContain('BENCHMARK');
    unmount();
  });
});
