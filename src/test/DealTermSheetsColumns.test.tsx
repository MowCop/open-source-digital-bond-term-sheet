import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeAll, beforeEach, afterAll, describe, expect, it, vi } from 'vitest';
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
const widths = [72, 64, 140, 116, 172, 96];
const geometry = [
  vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(function() { const i = (this as HTMLTableCellElement).cellIndex; return i < 6 ? widths.slice(0, i).reduce((a, b) => a + b, 0) : 660 + (i - 6) * 176; }),
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function() { return widths[(this as HTMLTableCellElement).cellIndex] ?? 176; }),
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(900),
  vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(function() { return Number.parseInt(this.querySelector('table')?.style.width ?? '0') || 0; }),
];
HTMLElement.prototype.scrollTo = function(options: ScrollToOptions | number = {}, _y?: number) { this.scrollLeft = typeof options === 'number' ? options : options.left ?? 0; this.dispatchEvent(new Event('scroll')); };
afterAll(() => geometry.forEach(mock => mock.mockRestore()));
beforeEach(() => { vi.spyOn(window, 'matchMedia').mockImplementation(query => ({ matches: query === '(min-width: 640px)', media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false, onchange: null })); database.update = null; database.state = null; database.writes = 0; sessionStorage.clear(); });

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
  const view = render(<QueryClientProvider client={new QueryClient()}><TooltipProvider delayDuration={0}>
    <DealTermSheets deal={deal} canEdit={props.canEdit ?? true} canEditField={props.canEditField} selected={0} onSelect={() => {}} onOpenAllFields={() => {}} />
  </TooltipProvider></QueryClientProvider>);
  // These tests exercise explicit saves/cancellation; automatic mode has its own coverage.
  const auto = screen.queryByRole('button', { name: 'Auto Save' });
  if (auto) fireEvent.click(auto);
  return view;
};
const headers = () => screen.getAllByRole('columnheader').map(h => h.textContent);
const THREE = { columns: [P.issuePrice, P.reofferYield, P.maturityDate] };

describe('Deal term sheets added columns', () => {
  it('shows Issue price and Reoffer yield defaults without creating a layout or a dirty draft', () => {
    const ws = workspace(); show(ws);
    expect(headers().slice(0, 6)).toEqual(['Tranche', 'Ccy', 'Amount', 'Type', 'IPT/GX/Final', 'Tenor']);
    expect(screen.getByLabelText('Tranche A Issue price')).toBeInTheDocument();
    expect(screen.getByLabelText('Tranche A Reoffer yield')).toBeInTheDocument();
    expect(screen.queryByLabelText('Tranche A Spread set')).toBeNull();
    expect(screen.queryByText('Unsaved changes')).toBeNull();
    expect(ws.table).toBeUndefined();
    expect(database.writes).toBe(0);
  });

  it('does not materialize the default layout when a value is saved', async () => {
    show(workspace());
    fireEvent.change(screen.getByLabelText('Tranche A Issue price'), { target: { value: '99.5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save now' }));
    await waitFor(() => expect(database.writes).toBe(1));
    expect(database.update.deal_workspace.table).toBeUndefined();
    expect(database.update.bdt_state.f[P.issuePrice]).toBe('99.5');
  });

  it('saves an added field together with the two display defaults', async () => {
    show(workspace());
    fireEvent.click(screen.getByRole('button', { name: 'Add field' }));
    fireEvent.click(screen.getByRole('option', { name: /^Maturity date$/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Save now' }));
    await waitFor(() => expect(database.writes).toBe(1));
    expect(database.update.deal_workspace.table.columns).toEqual([P.issuePrice, P.reofferYield, P.maturityDate]);
  });

  it('saved empty layout wins and keeps the scrolling area present', () => {
    show(workspace({ columns: [] }));
    expect(screen.queryByLabelText('Tranche A Issue price')).toBeNull();
    expect(screen.getByTestId('scroll-column')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next field' })).toBeDisabled();
  });

  it('shows totals per currency from the draft amounts without adding unlike currencies', () => {
    const ws = workspace(); ws.tranches[0].currency = 'EUR'; ws.tranches[0].amount = 600e6;
    ws.tranches[1].amount = 1075e6;
    show(ws);
    expect(screen.getByTestId('currency-total')).toHaveTextContent('EUR 600m · USD 1.375bn');
    fireEvent.change(screen.getByLabelText('Tranche B Amount'), { target: { value: '1175m' } });
    expect(screen.getByTestId('currency-total')).toHaveTextContent('EUR 600m · USD 1.475bn');
  });

  it('leaves Total blank when no tranche has a recorded amount', () => {
    const ws = workspace(); ws.tranches.forEach(t => t.amount = null); show(ws);
    expect(screen.getByTestId('currency-total')).toBeEmptyDOMElement();
  });

  it('keeps the IPT/GX/Final edit logic independent for IPT, guidance and final spread', () => {
    show(workspace(undefined, { [P.guidance]: 'MS + 95' }), { f: { [P.spreadSet]: 'MS + 82' } });
    expect(screen.getByLabelText('Tranche A IPT/GX/Final')).toHaveValue('MS + 82');
    expect(screen.getByLabelText('Tranche B IPT/GX/Final')).toHaveValue('MS + 95');
    fireEvent.change(screen.getByLabelText('Tranche A IPT/GX/Final'), { target: { value: 'MS + 80' } });
    expect(screen.getByLabelText('Tranche B IPT/GX/Final')).toHaveValue('MS + 95');
    expect(screen.getByLabelText('Tranche C IPT/GX/Final')).toHaveValue('');
  });

  it('adds a field from the picker, saves its values to the same per-tranche fields and reloads them', async () => {
    const first = show(workspace({ columns: [] }));
    fireEvent.click(screen.getByRole('button', { name: 'Add field' }));
    fireEvent.change(screen.getByPlaceholderText('Search fields'), { target: { value: 'issue' } });
    expect(screen.queryByRole('option', { name: 'Reoffer yield' })).toBeNull();
    fireEvent.click(screen.getByRole('option', { name: 'Issue price' }));

    fireEvent.change(screen.getByLabelText('Tranche A Issue price'), { target: { value: '99.5' } });
    fireEvent.change(screen.getByLabelText('Tranche B Issue price'), { target: { value: '99.1' } });
    expect(screen.getByLabelText('Tranche C Issue price')).toHaveValue(null); // typing in A or B never fills C
    fireEvent.click(screen.getByRole('button', { name: 'Save now' }));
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
    show(workspace({ columns: [] }));
    fireEvent.click(screen.getByRole('button', { name: 'Add field' }));
    fireEvent.click(screen.getByRole('option', { name: 'Reoffer yield' }));
    fireEvent.change(screen.getByLabelText('Tranche A Reoffer yield'), { target: { value: '4.2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByLabelText('Tranche A Reoffer yield')).toBeNull();
    expect(database.writes).toBe(0);
  });

  it('arrows and manual horizontal scrolling both reach every unpinned field', async () => {
    show(workspace(THREE));
    const current = () => screen.getByTestId('current-field');
    expect(current()).toHaveTextContent('Issue price, 1 of 3');
    expect(screen.getByRole('button', { name: 'Previous field' })).toBeDisabled();
    expect(screen.getByLabelText('Tranche A Reoffer yield')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Next field' }));
    await waitFor(() => expect(current()).toHaveTextContent('Reoffer yield, 2 of 3'));
    fireEvent.click(screen.getByRole('button', { name: 'Next field' }));
    await waitFor(() => expect(current()).toHaveTextContent('Maturity date, 3 of 3'));
    expect(screen.getByRole('button', { name: 'Next field' })).toBeDisabled();
    const region = screen.getByTestId('tranche-scroll');
    region.scrollLeft = 176; fireEvent.scroll(region);
    await waitFor(() => expect(current()).toHaveTextContent('Reoffer yield, 2 of 3'));
    region.scrollLeft = 0; fireEvent.scroll(region);
    await waitFor(() => expect(current()).toHaveTextContent('Issue price, 1 of 3'));
    expect(screen.getByRole('button', { name: 'Previous field' })).toBeDisabled();
    expect(headers()).toHaveLength(11);
  });

  it('disables both arrows when all unpinned fields fit', () => {
    const getter = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1800);
    show(workspace(THREE));
    expect(screen.getByRole('button', { name: 'Next field' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Previous field' })).toBeDisabled();
    getter.mockRestore();
  });

  it('a pin moves the freeze point, and a layout-only save leaves tranche terms alone', async () => {
    show(workspace(THREE));
    fireEvent.click(screen.getByRole('button', { name: 'Add field' }));
    fireEvent.click(screen.getByRole('button', { name: 'Pin Issue price' }));
    expect(headers().slice(6, 8)).toEqual(['Issue price', 'Reoffer yield']);
    expect(screen.getByLabelText('Tranche A Issue price')).toBeInTheDocument();
    expect(screen.getByLabelText('Tranche A Reoffer yield')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save now' }));
    await waitFor(() => expect(database.writes).toBe(1));
    const saved = database.update.deal_workspace as DealWorkspace;
    expect(saved.table).toEqual({ columns: THREE.columns, frozen: 1 });
    expect(saved.tranches.map(t => t.values)).toEqual([{}, {}, {}]);
    fireEvent.click(screen.getByRole('button', { name: 'Unpin Issue price' }));
    expect(screen.getByTestId('current-field')).toHaveTextContent('1 of 3');
  });

  it('removes and reorders columns from the picker', () => {
    show(workspace(THREE));
    fireEvent.click(screen.getByRole('button', { name: 'Add field' }));
    const list = within(screen.getByRole('list', { name: 'Added columns' }));
    fireEvent.click(list.getByRole('button', { name: 'Move Maturity date up' }));
    fireEvent.click(list.getByRole('button', { name: 'Remove Issue price column' }));
    expect(list.getAllByRole('listitem').map(li => li.textContent)).toEqual(['Maturity date', 'Reoffer yield']);
    expect(screen.getByTestId('current-field')).toHaveTextContent('Maturity date, 1 of 2');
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

  describe('freeze line', () => {
    const FIVE = { columns: [P.issuePrice, P.reofferYield, P.maturityDate, P.settlementDate, P.pricingDate] };
    const wide = () => vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1394);
    const line = () => screen.getByRole('separator', { name: 'Freeze line' });
    const frozenHeads = () => document.querySelectorAll('thead th.tranche-frozen').length - 6;

    it('arrow keys move it one column between Tenor and the limit, and Save keeps the count', async () => {
      const w = wide(); show(workspace(FIVE));
      expect(line()).toHaveAttribute('aria-valuetext', 'Frozen up to Tenor');
      fireEvent.keyDown(line(), { key: 'ArrowLeft' });
      expect(screen.queryByText('Unsaved changes')).toBeNull();
      for (let i = 0; i < 4; i++) fireEvent.keyDown(line(), { key: 'ArrowRight' });
      expect(line()).toHaveAttribute('aria-valuenow', '2'); // one full field still scrolls at this width
      expect(line()).toHaveAttribute('aria-valuetext', 'Frozen up to Reoffer yield');
      fireEvent.click(screen.getByRole('button', { name: 'Save now' }));
      await waitFor(() => expect(database.writes).toBe(1));
      expect(database.update.deal_workspace.table).toEqual({ ...FIVE, frozen: 2 });
      w.mockRestore();
    });

    it('dragging snaps to a column and sets the count on release; Escape and Cancel restore it', () => {
      const w = wide(); show(workspace(FIVE));
      const move = (type: 'pointerDown' | 'pointerMove' | 'pointerUp', clientX: number) => {
        const e = new MouseEvent(type.toLowerCase(), { bubbles: true, cancelable: true, clientX, button: 0 });
        fireEvent(line(), e);
      };
      move('pointerDown', 660); move('pointerMove', 830);
      expect(frozenHeads()).toBe(1);
      fireEvent.keyDown(line(), { key: 'Escape' });
      move('pointerUp', 830);
      expect(frozenHeads()).toBe(0);
      expect(screen.queryByText('Unsaved changes')).toBeNull();
      move('pointerDown', 660); move('pointerMove', 1020); move('pointerUp', 1020);
      expect(line()).toHaveAttribute('aria-valuenow', '2');
      move('pointerDown', 1012); move('pointerMove', 850); move('pointerUp', 850);
      expect(line()).toHaveAttribute('aria-valuenow', '1');
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      expect(line()).toHaveAttribute('aria-valuenow', '0');
      w.mockRestore();
    });

    it('a narrower screen freezes what fits without changing the saved count', async () => {
      const w = wide(); show(workspace({ ...FIVE, frozen: 4 }));
      expect(frozenHeads()).toBe(2);
      fireEvent.change(screen.getByLabelText('Tranche B Tenor'), { target: { value: '8Y' } });
      fireEvent.click(screen.getByRole('button', { name: 'Save now' }));
      await waitFor(() => expect(database.writes).toBe(1));
      expect(database.update.deal_workspace.table.frozen).toBe(4);
      w.mockRestore();
    });
  });

  it('small swipes stay where they stop and a vertical wheel is left to the page', async () => {
    show(workspace(THREE));
    const region = screen.getByTestId('tranche-scroll');
    for (const left of [40, 120, 200, 150]) {
      region.scrollLeft = left; fireEvent.scroll(region); fireEvent(region, new Event('scrollend'));
      expect(region.scrollLeft).toBe(left);
    }
    expect(fireEvent.wheel(region, { deltaY: 100 })).toBe(true); // not taken over
    expect(region.scrollLeft).toBe(150);
    fireEvent.wheel(region, { deltaY: 30, shiftKey: true });
    expect(region.scrollLeft).toBe(180);
  });

  it('a whole-deal field shows and edits one value on every row, saves once and reaches the deal list', async () => {
    show(workspace({ columns: [P.governingLaw, 'x:settlementBasis'] }), { f: { [P.governingLaw]: 'GB' } });
    const law = () => ['A', 'B', 'C'].map(l => screen.getByLabelText(`Tranche ${l} Governing law, whole deal`).textContent);
    expect(law()).toEqual(['English', 'English', 'English']);
    fireEvent.change(screen.getByLabelText('Tranche B Settle, whole deal'), { target: { value: 't+5' } });
    for (const l of ['A', 'B', 'C']) expect(screen.getByLabelText(`Tranche ${l} Settle, whole deal`)).toHaveValue('t+5');
    expect(screen.queryByRole('button', { name: 'Use T+5' })).toBeNull();
    fireEvent.keyDown(screen.getByLabelText('Tranche C Governing law, whole deal'), { key: 'Enter' });
    fireEvent.click(screen.getByRole('option', { name: 'German' }));
    expect(law()).toEqual(['German', 'German', 'German']);
    fireEvent.click(screen.getByRole('button', { name: 'Save now' }));
    await waitFor(() => expect(database.writes).toBe(1));
    expect(database.update.bdt_state.f).toMatchObject({ [P.governingLaw]: 'DE', 'x:settlementBasis': 't+5' });
    expect(database.update.governing_law).toBe('GERMAN_LAW');
    expect('bookrunners' in database.update).toBe(false);
    expect(database.update.deal_workspace.tranches.every((t: { values: object }) => !(P.governingLaw in t.values))).toBe(true);
  });

  it('edits the deal bookrunners from any row', async () => {
    show(workspace({ columns: ['bookrunners'] }));
    fireEvent.click(screen.getByLabelText('Tranche B Bookrunners, whole deal'));
    fireEvent.change(screen.getByLabelText('Bookrunner name'), { target: { value: 'Bank A' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add bookrunner' }));
    expect(screen.getByRole('button', { name: 'Remove Bank A' })).toBeDisabled(); // at least one remains
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    for (const l of ['A', 'B', 'C']) expect(screen.getByLabelText(`Tranche ${l} Bookrunners, whole deal`)).toHaveTextContent('Bank A');
    fireEvent.click(await screen.findByRole('button', { name: 'Save now' }));
    await waitFor(() => expect(database.writes).toBe(1));
    expect(database.update.bookrunners).toEqual([{ name: 'Bank A', role: 'active', isGlobalCoordinator: false }]);
  });

  it('finds fields by the wording bankers use', () => {
    show(workspace({ columns: [] }));
    fireEvent.click(screen.getByRole('button', { name: 'Add field' }));
    for (const [typed, label] of [['Final maturity', 'Maturity date'], ['Benchmark rate', 'Benchmark yield'], ['144A', 'Registration'], ['Denoms', 'Integral multiples']]) {
      fireEvent.change(screen.getByPlaceholderText('Search fields'), { target: { value: typed } });
      expect(screen.getByRole('option', { name: label })).toBeInTheDocument();
    }
  });
});
