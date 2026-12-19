import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import DealTermSheets from './DealTermSheets';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { P, type BdtState } from '@/lib/bdt-bridge';
import type { DealWorkspace } from '@/lib/dealWorkspace';
import { DTS_SAVED_EVENT, type DtsSavedDetail } from '@/lib/dtsSaveEvent';
import { buildMsgText } from '@/lib/msgFormat';
import type { Deal } from '@/types/bond';
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ authUser: { id: 'u1', email: 'a@b.c' } }) }));

const database = vi.hoisted(() => ({ workspace: null as unknown, update: null as unknown }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: () => {
      const chain = {
        select: () => chain,
        update: (value: unknown) => { database.update = value; return chain; },
        eq: () => chain,
        order: async () => ({ data: [], error: null }),
        maybeSingle: async () => ({ data: { deal_workspace: database.workspace }, error: null }),
        single: async () => ({ data: { id: 'deal-table-save' }, error: null }),
      };
      return chain;
    },
  },
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const state = (): BdtState => ({
  stage: 5, deal: 'Acme', ver: '1', seq: 1, contacts: [], parties: [], ratings: [], ids: [], docs: [], releases: [], suggestions: [], files: [],
  f: { [P.currency]: 'USD', [P.nominalCurrency]: 'USD', [P.totalAmount]: '500000000', [P.nominalAmount]: '500000000', [P.interestType]: 'FIXED' },
});
const workspace = (): DealWorkspace => ({
  version: 1, shared: {}, plannedTotals: {}, fx: {}, tranches: [
    { id: 'a', label: 'A', rateType: 'fixed', currency: 'USD', amount: 500e6, tenor: '5Y', values: {} },
    { id: 'b', label: 'B', rateType: 'fixed', currency: 'USD', amount: 200e6, tenor: '7Y', values: {} },
    { id: 'c', label: 'C', rateType: 'fixed', currency: 'USD', amount: 300e6, tenor: '10Y', values: { [P.nominalAmount]: '300000000' } },
  ],
});

describe('Deal term sheets table save', () => {
  it('emits synced Tranche A and C values for Standard Text and the live preview', async () => {
    database.workspace = workspace();
    database.update = null;
    const deal = {
      id: 'deal-table-save', stage: 'Priced', bdtState: state(), dealWorkspace: database.workspace,
      issuerName: 'Acme SA', currency: 'USD', size: '500m', tenor: '5Y', interestType: 'FIXED',
    } as unknown as Deal;
    let saved: DtsSavedDetail | undefined;
    const onSaved = (event: Event) => { saved = (event as CustomEvent<DtsSavedDetail>).detail; };
    window.addEventListener(DTS_SAVED_EVENT, onSaved);
    render(<QueryClientProvider client={new QueryClient()}><DealTermSheets deal={deal} canEdit selected={0} onSelect={() => {}} onOpenAllFields={() => {}} /></QueryClientProvider>);

    fireEvent.change(screen.getByLabelText('Tranche A Amount'), { target: { value: '650m' } });
    fireEvent.change(screen.getByLabelText('Tranche A Rate type'), { target: { value: 'FRN' } });
    fireEvent.change(screen.getByLabelText('Tranche C Amount'), { target: { value: '350m' } });
    fireEvent.click(screen.getByRole('button', { name: /^Save$/ }));

    await waitFor(() => expect(saved).toBeDefined());
    expect(database.update).toMatchObject({
      bdt_state: { f: { [P.nominalAmount]: '650000000', [P.totalAmount]: '650000000', [P.interestType]: 'FLOATING' } },
    });
    expect(saved?.state?.f[P.nominalAmount]).toBe('650000000');
    expect(saved?.ws?.tranches[2].values[P.nominalAmount]).toBe('350000000');
    const text = buildMsgText({ state: saved!.state!, ws: saved!.ws, borrower: 'Acme SA', event: 'pricing' });
    expect(text).toContain('TRANCHE A USD 650m 5Y FLOATING');
    expect(text.split('TRANCHE C')[1]).toContain('SIZE            : USD 350m');
    expect(text.split('TRANCHE C')[1]).not.toContain('BENCHMARK');
    window.removeEventListener(DTS_SAVED_EVENT, onSaved);
  });
});
