import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import UnifiedDealChecker from '@/components/termsheet/UnifiedDealChecker';
import { getCheckerStatus, openDealChecker } from '@/lib/copilot/liveChecks';
import type { BdtState } from '@/lib/bdt-bridge';

const STATE = { stage: 1, deal: '', ver: '', seq: 0, f: {}, parties: [{ PartyName: 'Acme Inc', Roles: ['ISSUER'], PartyType: 'CORPORATION' }], ids: [], ratings: [], docs: [], contacts: [] } as unknown as BdtState;

vi.mock('@/integrations/supabase/client', () => {
  const q: any = { select: () => q, eq: () => q, order: () => q, then: (r: any) => Promise.resolve({ data: [], error: null }).then(r) };
  return { supabase: { from: () => q, rpc: () => Promise.resolve({ data: null, error: null }), functions: { invoke: () => Promise.resolve({ data: null, error: null }) }, auth: { getSession: () => Promise.resolve({ data: { session: null } }) } } };
});

const bar = () => screen.getByText('Deal Checker').closest('[data-checker-open]') as HTMLElement;
const mount = () => render(<QueryClientProvider client={new QueryClient()}><UnifiedDealChecker topBar dealId="bar-1" state={STATE} /></QueryClientProvider>);

afterEach(cleanup);

describe('Deal Checker bar', () => {
  it('is hidden by default, still publishes its counts, and the top button shows then hides it', () => {
    mount();
    expect(bar()).not.toBeVisible();
    const t = getCheckerStatus('bar-1')?.tally;
    expect(t).toBeDefined();
    expect((t!.pass + t!.warn + t!.fail)).toBeGreaterThan(0);        // counted while hidden
    act(() => openDealChecker('bar-1'));
    expect(bar()).toBeVisible();
    act(() => openDealChecker('bar-1'));
    expect(bar()).not.toBeVisible();
  });

  it('never scrolls the screen when the top button shows or hides it', () => {
    const originalScroll = Element.prototype.scrollIntoView;
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { callback(0); return 1; });
    try {
      mount();
      act(() => openDealChecker('bar-1'));
      expect(bar()).toBeVisible();
      act(() => openDealChecker('bar-1'));
      expect(bar()).not.toBeVisible();
      expect(scroll).not.toHaveBeenCalled();
    } finally {
      if (originalScroll) Element.prototype.scrollIntoView = originalScroll;
      else delete (Element.prototype as { scrollIntoView?: () => void }).scrollIntoView;
      vi.unstubAllGlobals();
    }
  });
});
