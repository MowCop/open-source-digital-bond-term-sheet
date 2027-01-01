import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import DealsPage from '@/pages/DealsPage';
import type { Deal } from '@/types/bond';

const mocks = vi.hoisted(() => ({
  app: {
    deals: [] as Deal[],
    messages: [],
    createDeal: vi.fn(),
    updateDeal: vi.fn(),
    deleteDeal: vi.fn(),
    undoExtraction: vi.fn(),
    publishBulletinFromDeal: vi.fn(),
    saveBulletinDraft: vi.fn(),
    currentUser: { id: 'test-admin' },
    addAuditEntry: vi.fn(),
  },
}));

vi.mock('@/context/AppContext', () => ({
  useScopedApp: () => mocks.app,
  useApp: () => mocks.app,
}));
vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ isAdmin: true, roles: ['master_admin'], authUser: { id: 'test-admin' } }),
}));
vi.mock('@/components/DealCheckFlag', () => ({ default: () => null }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { from: vi.fn(), functions: { invoke: vi.fn() } },
}));

function makeDeal(id: string, issuerName: string, updatedAt: string): Deal {
  return {
    id,
    issuerName,
    currency: 'USD',
    size: '500m',
    tenor: '5Y',
    coupon: '4%',
    stage: 'Mandate',
    bookrunners: [],
    stageHistory: [],
    createdAt: new Date('2026-12-01T00:00:00Z'),
    updatedAt: new Date(updatedAt),
  };
}

function renderPage(search = '') {
  return render(
    <MemoryRouter initialEntries={[`/deals${search}`]}>
      <Routes><Route path="/deals" element={<DealsPage />} /></Routes>
    </MemoryRouter>,
  );
}

describe('Digital Term Sheet deal list', () => {
  beforeEach(() => {
    mocks.app.deals = [];
    mocks.app.messages = [];
  });

  it('ignores an old segment link and shows every deal, newest first', () => {
    mocks.app.deals = [
      makeDeal('sasol', 'Sasol', '2026-12-10T12:00:00Z'),
      makeDeal('corporate', 'Corporate Co', '2026-12-20T12:00:00Z'),
    ];

    renderPage('?segment=corporates');

    expect(screen.getByText('Sasol', { exact: true })).toBeVisible();
    expect(screen.getByText('Corporate Co', { exact: true })).toBeVisible();
    expect(screen.queryByText('Deal Pipeline')).not.toBeInTheDocument();
    expect(screen.queryByText('All segments')).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Issuer segment filter' })).not.toBeInTheDocument();
    expect(
      screen.getByText('Corporate Co', { exact: true }).compareDocumentPosition(screen.getByText('Sasol', { exact: true }))
        & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('uses the simple empty message even with a legacy segment link', () => {
    renderPage('?segment=financials');

    expect(screen.getByText('No deals yet', { exact: true })).toBeVisible();
    expect(screen.queryByText('No matching deals')).not.toBeInTheDocument();
  });
});
