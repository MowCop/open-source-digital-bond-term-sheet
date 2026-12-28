import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import DealTermSheets from './DealTermSheets';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { TooltipProvider } from '@/components/ui/tooltip';
import { P, type BdtState } from '@/lib/bdt-bridge';
import { usdEquivalent, type DealWorkspace } from '@/lib/dealWorkspace';
import { DTS_SAVED_EVENT, type DtsSavedDetail } from '@/lib/dtsSaveEvent';
import { buildMsgText } from '@/lib/msgFormat';
import type { Deal } from '@/types/bond';
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ authUser: { id: 'u1', email: 'a@b.c' } }) }));

const database = vi.hoisted(() => ({ workspace: null as unknown, update: null as unknown, state: null as unknown, writes: 0, fail: false }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: () => {
      let pending: any;
      const chain = {
        select: () => chain,
        update: (value: unknown) => { pending = value; return chain; },
        eq: () => chain,
        order: async () => ({ data: [], error: null }),
        maybeSingle: async () => ({ data: { deal_workspace: database.workspace }, error: null }),
        single: async () => {
          if (pending) {
            if (database.fail) return { data: null, error: { message: 'Save failed' } };
            database.update = pending; database.writes++;
            database.workspace = pending.deal_workspace;
            database.state = pending.bdt_state;
          }
          return { data: { id: 'deal-table-save', bdt_state: database.state, deal_workspace: database.workspace }, error: null };
        },
      };
      return chain;
    },
  },
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

beforeEach(() => { database.update = null; database.state = null; database.writes = 0; database.fail = false; });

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
    render(<QueryClientProvider client={new QueryClient()}><TooltipProvider delayDuration={0}><DealTermSheets deal={deal} canEdit selected={0} onSelect={() => {}} onOpenAllFields={() => {}} /></TooltipProvider></QueryClientProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'Auto Save' }));

    fireEvent.change(screen.getByLabelText('Tranche A Amount'), { target: { value: '650m' } });
    fireEvent.change(screen.getByLabelText('Tranche A Rate type'), { target: { value: 'FRN' } });
    fireEvent.change(screen.getByLabelText('Tranche C Amount'), { target: { value: '350m' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save now' }));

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


describe('Deal term sheets Amount USD-equivalent tooltip', () => {
  const tooltipWorkspace = (): DealWorkspace => ({
    version: 1, shared: {}, plannedTotals: {},
    fx: { EUR: { usdPerUnit: 1.2, source: 'Entered by banker', asOf: '2026-12-23T00:00:00.000Z' } },
    tranches: [
      { id: 'eur', label: 'A', rateType: 'fixed', currency: 'EUR', amount: 600e6, tenor: '5Y', values: {} },
      { id: 'usd', label: 'B', rateType: 'fixed', currency: 'USD', amount: 500e6, tenor: '10Y', values: {} },
      { id: 'empty', label: 'C', rateType: 'fixed', currency: 'EUR', amount: null, tenor: '7Y', values: {} },
      { id: 'no-rate', label: 'D', rateType: 'fixed', currency: 'GBP', amount: 100e6, tenor: '3Y', values: {} },
    ],
  });

  const renderTooltipTable = (canEdit: boolean) => {
    const ws = tooltipWorkspace();
    database.workspace = ws;
    const deal = {
      id: 'deal-amount-tooltip', stage: 'Priced', bdtState: state(), dealWorkspace: ws,
      issuerName: 'Acme SA', currency: 'EUR', size: '600m', tenor: '5Y', interestType: 'FIXED',
    } as unknown as Deal;
    render(<QueryClientProvider client={new QueryClient()}><TooltipProvider delayDuration={0}><DealTermSheets deal={deal} canEdit={canEdit} selected={0} onSelect={() => {}} onOpenAllFields={() => {}} /></TooltipProvider></QueryClientProvider>);
    return ws;
  };

  it('uses the existing live calculation for editable non-USD and USD Amounts', async () => {
    const ws = renderTooltipTable(true);
    expect(screen.queryByRole('columnheader', { name: 'USD eq.' })).not.toBeInTheDocument();
    expect(usdEquivalent(ws).perTranche.eur).toBe(720e6);
    expect(usdEquivalent(ws).perTranche.usd).toBe(500e6);

    const eur = screen.getByLabelText('Tranche A Amount');
    act(() => { eur.focus(); });
    expect(await screen.findByRole('tooltip')).toHaveTextContent('≈ USD 720m');
    fireEvent.change(eur, { target: { value: '650m' } });
    await waitFor(() => expect(screen.getByRole('tooltip')).toHaveTextContent('≈ USD 780m'));
    expect(eur).toHaveFocus();

    const usd = screen.getByLabelText('Tranche B Amount');
    act(() => { usd.focus(); });
    await waitFor(() => expect(screen.getByRole('tooltip')).toHaveTextContent('USD 500m'));
    expect(usd).toHaveFocus();
  });

  it('opens the read-only Amount tooltip on hover and keyboard focus', async () => {
    renderTooltipTable(false);
    const eur = screen.getByLabelText('Tranche A Amount');
    fireEvent.pointerMove(eur, { pointerType: 'mouse' });
    expect(await screen.findByRole('tooltip')).toHaveTextContent('≈ USD 720m');

    const usd = screen.getByLabelText('Tranche B Amount');
    act(() => { usd.focus(); });
    await waitFor(() => expect(screen.getByRole('tooltip')).toHaveTextContent('USD 500m'));
    expect(usd).toHaveFocus();
  });

  it('keeps the existing fallback for a missing amount or rate', async () => {
    renderTooltipTable(false);
    const empty = screen.getByLabelText('Tranche C Amount');
    act(() => { empty.focus(); });
    await waitFor(() => expect(screen.getByRole('tooltip')).toHaveTextContent('—'));

    const noRate = screen.getByLabelText('Tranche D Amount');
    act(() => { noRate.focus(); });
    await waitFor(() => expect(screen.getByRole('tooltip')).toHaveTextContent('—'));
  });
});

describe('shared Aggregate Total editor', () => {
  const mount = async (canEdit = true, ws: DealWorkspace = { ...workspace(), aggregateUsd: 1.5e9 }) => {
    database.workspace = ws;
    const deal = { id: 'aggregate-test', stage: 'Priced', bdtState: state(), dealWorkspace: ws, issuerName: 'Acme SA', currency: 'USD', size: '500m', tenor: '5Y', interestType: 'FIXED' } as unknown as Deal;
    const view = render(<QueryClientProvider client={new QueryClient()}><TooltipProvider><DealTermSheets deal={deal} canEdit={canEdit} selected={0} onSelect={() => {}} onOpenAllFields={() => {}} /></TooltipProvider></QueryClientProvider>);
    if (canEdit) await waitFor(() => expect(screen.getByLabelText('Aggregate Total (USD Equiv.)')).toHaveValue(String(ws.aggregateUsd ?? '')));
    const auto = screen.queryByRole('button', { name: 'Auto Save' });
    if (auto) fireEvent.click(auto);
    return { ...view, ws };
  };
  const header = () => screen.getByLabelText('Aggregate Total (USD Equiv.)');
  const type = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });
  const openDialog = () => {
    fireEvent.click(screen.getByRole('button', { name: 'Deal structure' }));
    return within(screen.getByRole('dialog'));
  };

  it('saves header edits to the same dialog value without changing other terms', async () => {
    const { ws, unmount } = await mount();
    type(header(), '2bn');
    expect(database.writes).toBe(0);
    expect(screen.getByTestId('aggregate-total')).toHaveTextContent('tranches ~USD 1bn');
    fireEvent.click(screen.getByRole('button', { name: 'Save now' }));
    await waitFor(() => expect(database.workspace).toEqual({ ...ws, aggregateUsd: 2e9 }));
    expect((database.update as any).bdt_state).toEqual(state());
    expect((database.update as any).ipt).toBeNull();
    expect((database.update as any).guidance).toBeNull();
    expect(openDialog().getByLabelText('Aggregate Total (USD Equiv.)')).toHaveValue('2000000000');
    unmount();
    await mount(true, database.workspace as DealWorkspace);
    expect(header()).toHaveValue('2000000000');
  });

  it('dialog save updates the header and survives reopening against the saved row', async () => {
    const { unmount } = await mount();
    const dialog = openDialog();
    type(dialog.getByLabelText('Aggregate Total (USD Equiv.)'), '750m');
    expect(database.writes).toBe(0);
    fireEvent.click(dialog.getByRole('button', { name: 'Save now' }));
    await waitFor(() => expect(header()).toHaveValue('750000000'));
    unmount();
    await mount(true, database.workspace as DealWorkspace);
    expect(openDialog().getByLabelText('Aggregate Total (USD Equiv.)')).toHaveValue('750000000');
  });

  it('Cancel restores the saved amount and discards invalid text', async () => {
    await mount();
    type(header(), '2billion');
    expect(screen.getByRole('button', { name: 'Save now' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(header()).toHaveValue('1500000000');
    expect(screen.queryByText(/Did you mean/)).not.toBeInTheDocument();
    expect(database.writes).toBe(0);
  });

  it('clearing saves null and leaves only the calculated aggregate', async () => {
    await mount(); type(header(), '');
    fireEvent.click(screen.getByRole('button', { name: 'Save now' }));
    await waitFor(() => expect((database.workspace as DealWorkspace).aggregateUsd).toBeNull());
    expect(screen.getByTestId('aggregate-total')).toHaveTextContent('~USD 1bn (indicative)');
    expect(screen.getByTestId('aggregate-total')).not.toHaveTextContent('(entered)');
    expect(openDialog().getByLabelText('Aggregate Total (USD Equiv.)')).toHaveValue('');
  });

  it.each(['header', 'dialog'])('%s blocks invalid input, applies a correction only on click, then saves', async place => {
    await mount();
    const scope = place === 'dialog' ? openDialog() : screen;
    const field = scope.getByLabelText('Aggregate Total (USD Equiv.)');
    const saveName = 'Save now';
    type(field, '2billion');
    expect(field).toHaveValue('2billion');
    expect(scope.getByText('Did you mean 2bn (USD 2,000,000,000)?')).toBeInTheDocument();
    expect(scope.getByRole('button', { name: saveName })).toBeDisabled();
    if (place === 'header') expect(screen.getByRole('button', { name: 'Deal structure' })).toBeDisabled();
    fireEvent.click(scope.getByRole('button', { name: saveName }));
    expect(database.writes).toBe(0);
    expect((database.workspace as DealWorkspace).aggregateUsd).toBe(1.5e9);
    fireEvent.click(scope.getByRole('button', { name: 'Use 2bn' }));
    expect(field).toHaveValue('2bn');
    expect(scope.queryByText(/Did you mean|Saving as/)).not.toBeInTheDocument();
    expect(database.writes).toBe(0);
    fireEvent.click(scope.getByRole('button', { name: saveName }));
    await waitFor(() => expect((database.workspace as DealWorkspace).aggregateUsd).toBe(2e9));
  });

  it.each(['header', 'dialog'])('%s keeps tidy-up non-blocking and stores the identical value with or without clicking', async place => {
    await mount(); const scope = place === 'dialog' ? openDialog() : screen;
    const field = scope.getByLabelText('Aggregate Total (USD Equiv.)');
    const saveName = 'Save now';
    type(field, '2b n');
    expect(scope.getByText('Saving as 2bn (USD 2,000,000,000)')).toBeInTheDocument();
    expect(scope.getByRole('button', { name: saveName })).toBeEnabled();
    expect(field).toHaveValue('2b n');
    fireEvent.click(scope.getByRole('button', { name: 'Use 2bn' }));
    expect(field).toHaveValue('2bn');
    expect(scope.queryByText(/Saving as/)).not.toBeInTheDocument();
    type(field, '2,000,000,000 ');
    expect(scope.getByText('Saving as 2000000000 (USD 2,000,000,000)')).toBeInTheDocument();
    fireEvent.click(scope.getByRole('button', { name: saveName }));
    await waitFor(() => expect((database.workspace as DealWorkspace).aggregateUsd).toBe(2e9));
  });

  it('retains failed saves and shows no correction for ambiguous input', async () => {
    await mount(); type(header(), '1.2.3bn');
    expect(screen.getByText('Not a valid amount')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Use / })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save now' })).toBeDisabled();
    type(header(), '2bn'); database.fail = true;
    fireEvent.click(screen.getByRole('button', { name: 'Save now' }));
    await waitFor(() => expect(header()).toHaveValue('2bn'));
    expect(database.writes).toBe(0);
    await waitFor(() => expect(screen.getByText('Not saved — retry')).toBeInTheDocument());
  });

  it('preserves legacy dialog initialization without inventing a header amount', async () => {
    await mount(true, { ...workspace(), plannedTotals: { USD: 2e9 } });
    expect(header()).toHaveValue('');
    expect(openDialog().getByLabelText('Aggregate Total (USD Equiv.)')).toHaveValue('2000000000');
  });

  it('Save clears the unsaved bar for shorthand with an unchanged numeric value', async () => {
    await mount(true, { ...workspace(), aggregateUsd: 2e9 });
    type(header(), '2b n');
    fireEvent.click(screen.getByRole('button', { name: 'Save now' }));
    await waitFor(() => expect(header()).toHaveValue('2000000000'));
    expect(screen.queryByText('Unsaved changes')).not.toBeInTheDocument();
    expect((database.workspace as DealWorkspace).aggregateUsd).toBe(2e9);
  });

  it('keeps a new header edit when an identical saved-workspace refresh arrives', async () => {
    const ws = { ...workspace(), aggregateUsd: 1.5e9 };
    database.workspace = ws;
    const props = { deal: { id: 'refresh-test', stage: 'Priced', bdtState: state(), dealWorkspace: ws, issuerName: 'Acme' } as unknown as Deal, canEdit: true, selected: 0, onSelect: () => {}, onOpenAllFields: () => {} };
    const client = new QueryClient();
    const tree = (deal: Deal) => <QueryClientProvider client={client}><TooltipProvider><DealTermSheets {...props} deal={deal} /></TooltipProvider></QueryClientProvider>;
    const view = render(tree(props.deal));
    await waitFor(() => expect(header()).toHaveValue('1500000000'));
    type(header(), '2b n');
    database.workspace = structuredClone(ws);
    view.rerender(tree({ ...props.deal, updatedAt: new Date() }));
    await act(async () => { await Promise.resolve(); });
    expect(header()).toHaveValue('2b n');
    expect(screen.getByRole('button', { name: 'Use 2bn' })).toBeInTheDocument();
    expect(database.writes).toBe(0);
  });

  it('read-only users see aggregate text, never an aggregate input', async () => {
    await mount(false);
    expect(screen.queryByLabelText('Aggregate Total (USD Equiv.)')).not.toBeInTheDocument();
    expect(screen.getByTestId('aggregate-total')).toHaveTextContent('USD 1.5bn (entered) · tranches ~USD 1bn');
  });
});
