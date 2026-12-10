import { readFileSync } from 'node:fs';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import EdgarIntakeAdmin from '@/components/admin/EdgarIntakeAdmin';

const mocks = vi.hoisted(() => ({ rows: [] as unknown[], createDeal: vi.fn((_draft: unknown, _team?: unknown, _options?: unknown) => ({ id: 'jpm-created' })), update: vi.fn(), error: vi.fn() }));
vi.mock('@/context/AppContext', () => ({ useApp: () => ({ deals: [], createDeal: mocks.createDeal, updateDealStage: vi.fn() }) }));
vi.mock('sonner', () => ({ toast: { error: mocks.error } }));
vi.mock('@/components/edgar/EdgarPipelineMonitor', () => ({ default: () => null }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {
  from: () => {
    const chain = { select: () => chain, order: () => chain, limit: async () => ({ data: mocks.rows, error: null }), update: (patch: unknown) => { mocks.update(patch); return { eq: async () => ({ error: null }), in: async () => ({ error: null }) }; } };
    return chain;
  },
  auth: { getUser: async () => ({ data: { user: { id: 'test-admin' } } }) },
} }));

const Location = () => <output data-testid="location">{useLocation().pathname}{useLocation().search}</output>;

it('Create deal from the stored JPMorgan filing succeeds with one bookrunner and hands 23 co-managers to review', async () => {
  const payload = JSON.parse(readFileSync('reference/edgar-intake/fixtures/jpmorgan-fwp.json', 'utf8'));
  mocks.rows = [{ id: 'jpm-record', accession: payload.filing.accession, company: payload.deal.issuer, form: 'FWP', stage: 'final', status: 'new', filing_date: payload.filing.filing_date, received_at: new Date().toISOString(), payload, ciks: ['19617'] }];
  sessionStorage.clear();
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><EdgarIntakeAdmin /><Location /></MemoryRouter></QueryClientProvider>);
  fireEvent.click(await screen.findByText('JPMorgan Chase & Co.'));
  fireEvent.click(await screen.findByRole('button', { name: 'Create deal from this record' }));
  await waitFor(() => expect(mocks.createDeal).toHaveBeenCalledTimes(1));
  expect(mocks.createDeal.mock.calls[0]?.[0]).toMatchObject({ issuerName: 'JPMorgan Chase & Co.', stage: 'Priced', bookrunners: [{ name: 'J.P. Morgan Securities LLC', role: 'active', isGlobalCoordinator: false }] });
  const queued = JSON.parse(sessionStorage.getItem('vdr:edgarProposals:jpm-created') ?? '[]');
  const parties = queued.find((p: any) => p.g === 'parties')?.rows;
  expect(parties.filter((p: any) => p.Roles.includes('CO_MANAGER'))).toHaveLength(23);
  expect(mocks.error).not.toHaveBeenCalled();
  await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/deals?dealId=jpm-created&review=edgar'));
  expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ status: 'linked', deal_id: 'jpm-created' }));
});