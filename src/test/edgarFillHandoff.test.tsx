import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import TermSheetFill from '@/components/termsheet/TermSheetFill';
import { queueEdgarProposals } from '@/lib/edgarHandoff';
import type { Deal } from '@/types/bond';

vi.mock('@/integrations/supabase/client', () => {
  const chain: any = { select: () => chain, eq: () => chain, order: async () => ({ data: [], error: null }), maybeSingle: async () => ({ data: null, error: null }), single: async () => ({ data: null, error: null }), limit: () => chain, in: () => chain, then: (r: any) => r({ data: [], error: null }) };
  return { supabase: { from: () => chain, auth: { getUser: async () => ({ data: { user: null } }) }, functions: { invoke: async () => ({ data: null, error: null }) }, storage: { from: () => ({ list: async () => ({ data: [] }) }) }, channel: () => ({ on: () => ({ subscribe: () => ({}) }) }), removeChannel: () => {} } };
});
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ authUser: { id: 'u1', email: 'a@b.c' }, authenticatedRoles: ['admin'], authenticatedAdmin: true }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), message: vi.fn(), info: vi.fn() } }));

const deal = { id: 'edgar-mount', stage: 'Mandate', issuerName: 'Equinix', currency: '', size: '', tenor: '', coupon: '', bookrunners: [], stageHistory: [], createdAt: new Date(), updatedAt: new Date() } as unknown as Deal;

describe('TermSheetFill EDGAR handoff', () => {
  it('shows queued EDGAR proposals on mount (not cleared by the re-seed)', async () => {
    queueEdgarProposals(deal.id, [{ kind: 'field', p: 'IssuanceDataGroup/Issuance/PricingDate', l: 'Pricing date', val: '2026-03-04', cur: '', src: 'EDGAR FWP 0001' }]);
    render(<QueryClientProvider client={new QueryClient()}><TermSheetFill deal={deal} canEdit onSave={async () => {}} /></QueryClientProvider>);
    await waitFor(() => expect(screen.getByTestId('proposal-review')).toBeInTheDocument(), { timeout: 20000 });
    expect(screen.getByText('1 proposed values')).toBeInTheDocument();
    expect(screen.getByText('2026-03-04')).toBeInTheDocument();
    expect(sessionStorage.getItem(`vdr:edgarProposals:${deal.id}`)).toBeNull();
  }, 30000);
});

import { readFileSync } from 'fs';
import { storedFillProposals } from '@/lib/edgarStored';
describe('durable EDGAR proposals from the linked record', () => {
  it('re-derives proposals from the stored payload, minus values already saved', () => {
    const payload = JSON.parse(readFileSync('reference/edgar-intake/fixtures/equinix-fwp.json', 'utf8'));
    const rec = { id: 'r1', form: 'FWP', accession: 'acc', payload, received_at: '' };
    const all = storedFillProposals([rec], { f: {}, parties: [], ratings: [], docs: [], ids: [] } as any);
    const pd = all.find(x => x.p === 'IssuanceDataGroup/Issuance/PricingDate')!;
    expect(pd).toBeDefined();
    const less = storedFillProposals([rec], { f: { [pd.p!]: pd.val }, parties: [], ratings: [], docs: [], ids: [] } as any);
    expect(less.some(x => x.p === pd.p)).toBe(false);
    expect(less).toHaveLength(all.length - 1);
  });
});
