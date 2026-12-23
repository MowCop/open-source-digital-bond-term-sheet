import type { ReactNode } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { formatLastSent, lastSentText, useDealSends } from '@/hooks/useDealSends';

const database = vi.hoisted(() => ({
  rows: [] as { id: string; created_at: string; alert_send_chunks: { status: string }[] }[],
  handlers: {} as Record<string, () => void>,
  removeChannel: vi.fn(),
}));

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (table: string) => {
      if (table !== 'alert_sends') throw new Error(`Unexpected table: ${table}`);
      const chain = {
        select: () => chain,
        eq: () => chain,
        order: () => chain,
        limit: async () => ({ data: database.rows, error: null }),
      };
      return chain;
    },
    channel: () => {
      const chain = {
        on: (_event: string, config: { table: string }, callback: () => void) => {
          database.handlers[config.table] = callback;
          return chain;
        },
        subscribe: () => chain,
      };
      return chain;
    },
    removeChannel: database.removeChannel,
  },
}));

const NOW = new Date('2026-12-23T10:58:00Z');
const row = (id: string, created_at: string, statuses: string[]) => ({
  id, created_at, alert_send_chunks: statuses.map(status => ({ status })),
});

function renderSends() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return renderHook(() => useDealSends('deal-1'), { wrapper });
}

beforeEach(() => {
  database.rows = [];
  database.handlers = {};
  database.removeChannel.mockClear();
});

describe('last-sent formatting', () => {
  it('uses 24-hour London time for a send today', () => {
    expect(formatLastSent('2026-12-23T09:05:00Z', NOW)).toBe('Last sent 09:05');
  });

  it('uses day, month and London time for an earlier send', () => {
    expect(formatLastSent('2026-12-22T16:04:00Z', NOW)).toBe('Last sent 22 Dec, 16:04');
  });

  it('compares calendar days in London rather than UTC', () => {
    const londonNow = new Date('2026-06-30T23:30:00Z');
    expect(formatLastSent('2026-06-30T23:15:00Z', londonNow)).toBe('Last sent 00:15');
  });
});

describe('shared deal sends', () => {
  it('keeps every timeline row but selects only the newest successful send', async () => {
    database.rows = [
      row('pending', '2026-12-23T10:00:00Z', ['pending']),
      row('failed', '2026-12-23T09:30:00Z', ['failed']),
      row('successful', '2026-12-23T09:05:00Z', ['failed', 'sent']),
      row('older', '2026-12-22T16:04:00Z', ['sent']),
    ];
    const { result } = renderSends();
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.sends.map(s => s.id)).toEqual(['pending', 'failed', 'successful', 'older']);
    expect(result.current.sends.map(s => s.status)).toEqual(['pending', 'failed', 'failed / sent', 'sent']);
    expect(lastSentText(result.current.sends, NOW)).toBe('Last sent 09:05');
  });

  it('shows Not sent yet when no visible send has a successful chunk', async () => {
    database.rows = [row('pending', '2026-12-23T10:00:00Z', ['pending'])];
    const { result } = renderSends();
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(lastSentText(result.current.sends, NOW)).toBe('Not sent yet');

    database.rows = [];
    act(() => database.handlers.alert_sends());
    await waitFor(() => expect(result.current.sends).toEqual([]));
    expect(lastSentText(result.current.sends, NOW)).toBe('Not sent yet');
  });

  it('reloads for new send records and successful chunk updates', async () => {
    database.rows = [row('older', '2026-12-22T16:04:00Z', ['sent'])];
    const { result } = renderSends();
    await waitFor(() => expect(result.current.sends).toHaveLength(1));

    database.rows = [row('new', '2026-12-23T09:05:00Z', ['pending']), ...database.rows];
    act(() => database.handlers.alert_sends());
    await waitFor(() => expect(result.current.sends).toHaveLength(2));
    expect(lastSentText(result.current.sends, NOW)).toBe('Last sent 22 Dec, 16:04');

    database.rows = [row('new', '2026-12-23T09:05:00Z', ['sent']), database.rows[1]];
    act(() => database.handlers.alert_send_chunks());
    await waitFor(() => expect(result.current.sends[0].sent).toBe(true));
    expect(lastSentText(result.current.sends, NOW)).toBe('Last sent 09:05');
  });
});
