import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import DealTermSheets from '@/components/termsheet/DealTermSheets';
import { TooltipProvider } from '@/components/ui/tooltip';
import { P, type BdtState } from '@/lib/bdt-bridge';
import type { DealWorkspace } from '@/lib/dealWorkspace';
import type { Deal } from '@/types/bond';
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ authUser: { id: 'u1', email: 'a@b.c' } }) }));

const database = vi.hoisted(() => ({ workspace: null as unknown, update: null as any, state: null as unknown, writes: 0 }));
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
          if (pending) { database.update = pending; database.writes++; database.workspace = pending.deal_workspace; database.state = pending.bdt_state; }
          return { data: { id: 'deal-columns', bdt_state: database.state, deal_workspace: database.workspace }, error: null };
        },
      };
      return chain;
    },
  },
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

beforeAll(() => {
  // The picker's list needs these in jsdom.
  (globalThis as any).ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
  Element.prototype.scrollIntoView ??= () => {};
});
beforeEach(() => { database.update = null; database.state = null; database.writes = 0; sessionStorage.clear(); });

const state = (f: Record<string, string> = {}): BdtState => ({
  stage: 5, deal: 'Acme', ver: '1', seq: 1, contacts: [], parties: [], ratings: [], ids: [], docs: [], releases: [], suggestions: [], files: [],
  f: { [P.currency]: 'USD', [P.nominalCurrency]: 'USD', [P.totalAmount]: '500000000', [P.nominalAmount]: '500000000', [P.interestType]: 'FIXED', ...f },
});
const workspace = (table?: DealWorkspace['table'], bValues: Record<string, unknown> = {}): DealWorkspace => ({
  version: 1, shared: {}, plannedTotals: {}, fx: {}, ...(table ? { table } : {}), tranches: [
    { id: 'a', label: 'A', rateType: 'fixed', currency: 'USD', amount: 500e6, tenor: '5Y', values: {} },
    { id: 'b', label: 'B', rateType: 'fixed', currency: 'USD', amount: 200e6, tenor: '7Y', values: bValues },
    { id: 'c', label: 'C', rateType: 'floating', currency: 'USD', amount: 300e6, tenor: '10Y', values: {} },
  ],
});
const show = (ws: DealWorkspace, props: { canEdit?: boolean; canEditField?: (p: string) => boolean; f?: Record<string, string> } = {}) => {
  database.workspace = ws;
  const deal = { id: 'deal-columns', stage: 'Priced', bdtState: state(props.f), dealWorkspace: ws, issuerName: 'Acme SA', currency: 'USD', size: '500m', tenor: '5Y', interestType: 'FIXED' } as unknown as Deal;
  return render(<QueryClientProvider client={new QueryClient()}><TooltipProvider delayDuration={0}>
    <DealTermSheets deal={deal} canEdit={props.canEdit ?? true} canEditField={props.canEditField} selected={0} onSelect={() => {}} onOpenAllFields={() => {}} />
  </TooltipProvider></QueryClientProvider>);
};
const headers = () => screen.getAllByRole('columnheader').map(h => h.textContent);
const THREE = { columns: [P.issuePrice, P.reofferYield, P.maturityDate] };

describe('Deal term sheets added columns', () => {
  it('a deal without added columns shows today\'s columns and no scrolling column', () => {
    show(workspace());
    expect(headers().slice(0, 5)).toEqual(['Tranche', 'Ccy / Amount', 'Type', 'IPT/Spread Guidance', 'Tenor']);
    expect(headers()).toHaveLength(6);
    expect(screen.queryByTestId('scroll-column')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Next field' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Add field' })).toBeInTheDocument();
  });

  it('adds a field from the picker, saves its values to the same per-tranche fields and reloads them', async () => {
    const first = show(workspace());
    fireEvent.click(screen.getByRole('button', { name: 'Add field' }));
    fireEvent.change(screen.getByPlaceholderText('Search fields'), { target: { value: 'issue' } });
    expect(screen.queryByRole('option', { name: 'Reoffer yield' })).toBeNull();
    fireEvent.click(screen.getByRole('option', { name: 'Issue price' }));

    fireEvent.change(screen.getByLabelText('Tranche A Issue price'), { target: { value: '99.5' } });
    fireEvent.change(screen.getByLabelText('Tranche B Issue price'), { target: { value: '99.1' } });
    expect(screen.getByLabelText('Tranche C Issue price')).toHaveValue(null); // typing in A or B never fills C
    fireEvent.click(screen.getByRole('button', { name: /^Save$/ }));
    await waitFor(() => expect(database.writes).toBe(1));

    expect(database.update.bdt_state.f[P.issuePrice]).toBe('99.5');             // Tranche A: the main term sheet, as in All fields
    const saved = database.update.deal_workspace as DealWorkspace;
    expect(saved.tranches[1].values[P.issuePrice]).toBe('99.1');                // Tranche B: its own values, as in its panel
    expect(P.issuePrice in saved.tranches[2].values).toBe(false);
    expect(saved.table).toEqual({ columns: [P.issuePrice] });

    first.unmount();
    show(saved, { f: { [P.issuePrice]: '99.5' } });
    expect(screen.getByTestId('scroll-column')).toHaveTextContent('Issue price');
    expect(screen.getByLabelText('Tranche A Issue price')).toHaveValue(99.5);
    expect(screen.getByLabelText('Tranche B Issue price')).toHaveValue(99.1);
  });

  it('Cancel discards an added column and its values', () => {
    show(workspace());
    fireEvent.click(screen.getByRole('button', { name: 'Add field' }));
    fireEvent.click(screen.getByRole('option', { name: 'Reoffer yield' }));
    fireEvent.change(screen.getByLabelText('Tranche A Reoffer yield'), { target: { value: '4.2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByTestId('scroll-column')).toBeNull();
    expect(database.writes).toBe(0);
  });

  it('the scrolling column cycles the added fields one at a time', () => {
    show(workspace(THREE));
    const slot = () => screen.getByTestId('scroll-column');
    expect(slot()).toHaveTextContent('Issue price1 / 3');
    expect(screen.getByRole('button', { name: 'Previous field' })).toBeDisabled();
    expect(screen.queryByLabelText('Tranche A Reoffer yield')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Next field' }));
    expect(slot()).toHaveTextContent('Reoffer yield2 / 3');
    expect(screen.queryByLabelText('Tranche A Issue price')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Next field' }));
    expect(slot()).toHaveTextContent('Maturity date3 / 3');
    expect(screen.getByRole('button', { name: 'Next field' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Previous field' }));
    expect(slot()).toHaveTextContent('Reoffer yield');
    expect(headers()).toHaveLength(7); // five fixed columns, one scrolling column, icons
  });

  it('a pin moves the freeze point, and a layout-only save leaves tranche terms alone', async () => {
    show(workspace(THREE));
    fireEvent.click(screen.getByRole('button', { name: 'Pin Issue price' }));
    expect(headers().slice(5, 7)).toEqual(['Issue price', 'Reoffer yield1 / 2']);
    expect(screen.getByLabelText('Tranche A Issue price')).toBeInTheDocument();
    expect(screen.getByLabelText('Tranche A Reoffer yield')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Save$/ }));
    await waitFor(() => expect(database.writes).toBe(1));
    const saved = database.update.deal_workspace as DealWorkspace;
    expect(saved.table).toEqual({ columns: THREE.columns, frozen: 1 });
    expect(saved.tranches.map(t => t.values)).toEqual([{}, {}, {}]);
    fireEvent.click(screen.getByRole('button', { name: 'Unpin Issue price' }));
    expect(screen.getByTestId('scroll-column')).toHaveTextContent('1 / 3');
  });

  it('removes and reorders columns from the picker', () => {
    show(workspace(THREE));
    fireEvent.click(screen.getByRole('button', { name: 'Add field' }));
    const list = within(screen.getByRole('list', { name: 'Added columns' }));
    fireEvent.click(list.getByRole('button', { name: 'Move Maturity date up' }));
    fireEvent.click(list.getByRole('button', { name: 'Remove Issue price column' }));
    expect(list.getAllByRole('listitem').map(li => li.textContent)).toEqual(['Maturity date', 'Reoffer yield']);
    expect(screen.getByTestId('scroll-column')).toHaveTextContent('Maturity date1 / 2');
  });

  it('a field of another rate type is not editable on that tranche', () => {
    show(workspace({ columns: [P.coupon] }));
    expect(screen.getByLabelText('Tranche A Coupon')).toBeEnabled();
    expect(screen.queryByLabelText('Tranche C Coupon')).toBeNull();
    expect(screen.getByLabelText('Tranche C Coupon: not applicable')).toHaveTextContent('—');
  });

  it('read-only users see the values but cannot add, pin or edit', () => {
    show(workspace(THREE, { [P.issuePrice]: '99.1' }), { canEdit: false, f: { [P.issuePrice]: '99.5' } });
    expect(screen.queryByRole('button', { name: 'Add field' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Pin Issue price' })).toBeNull();
    expect(screen.queryByRole('spinbutton')).toBeNull();
    expect(screen.getByLabelText('Tranche A Issue price')).toHaveTextContent('99.5');
    expect(screen.getByLabelText('Tranche B Issue price')).toHaveTextContent('99.1');
    expect(screen.getByRole('button', { name: 'Next field' })).toBeEnabled(); // viewing still works
  });

  it('a field the person may not edit is read-only in its column', () => {
    show(workspace({ columns: [P.issuePrice, P.maturityDate], frozen: 2 }), { canEditField: p => p !== P.issuePrice, f: { [P.issuePrice]: '99.5' } });
    expect(screen.getByLabelText('Tranche A Issue price').tagName).toBe('SPAN');
    expect(screen.getByLabelText('Tranche A Maturity date').tagName).toBe('INPUT');
  });
});
