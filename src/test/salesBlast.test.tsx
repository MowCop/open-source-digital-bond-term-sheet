import { act, fireEvent, render, screen, cleanup, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import LiveMsgPanel from '@/components/LiveMsgPanel';
import MsgPreview from '@/components/MsgPreview';
import type { Deal } from '@/types/bond';

const preview = vi.hoisted(() => ({ pending: false }));
vi.mock('@/hooks/useLiveMessage', () => ({
  useLiveMessage: () => ({ state: { f: {}, parties: [], ids: [], ratings: [], docs: [], stage: 1 }, ws: null, stage: 'Mandate', notes: { terms: '', legal: '' }, lastSent: null, updatedAt: '2026-12-28T07:52:00Z', loaded: true, refreshing: false, connected: true, error: '' }),
  previousMsgText: () => undefined,
}));
vi.mock('@/lib/distribution', () => ({ loadAlertStatus: async () => null, loadDistribution: async () => [] }));
vi.mock('@/lib/msgDraft', () => ({ subscribeMsgDraft: () => () => {}, getMsgDraft: () => null, applyMsgDraft: (state: unknown, ws: unknown) => ({ state, ws, pending: preview.pending }) }));
vi.mock('@/lib/msgFormat', () => ({ buildMsgText: () => 'Message', buildMsgLines: () => [{ text: 'Message' }], changedMsgLines: () => new Set() }));
const deal = { id: 'sales-blast-test', issuerName: 'Example', stage: 'Mandate' } as Deal;
const panel = async () => { let view!: ReturnType<typeof render>; await act(async () => { view = render(<LiveMsgPanel deal={deal} canSend={false} onSend={() => {}} />); }); return view; };
beforeEach(() => { localStorage.clear(); preview.pending = false; });
afterEach(cleanup);

describe('Sales Blast optional recipients', () => {
  it('starts collapsed and opens each field independently', async () => {
    await panel();
    expect(screen.getByRole('textbox', { name: 'To' })).toBeVisible();
    expect(screen.getByRole('textbox', { name: 'Subject' })).toBeVisible();
    expect(screen.queryByRole('textbox', { name: 'Cc' })).toBeNull();
    expect(screen.queryByRole('textbox', { name: 'Bcc' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Cc' }));
    expect(screen.getByRole('textbox', { name: 'Cc' })).toBeVisible();
    expect(screen.queryByRole('textbox', { name: 'Bcc' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Bcc' }));
    expect(screen.getByRole('textbox', { name: 'Bcc' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Bcc' })).toHaveAttribute('aria-expanded', 'true');
  });
  it.each(['Cc', 'Bcc'])('retains %s when collapsed and reopens entered recipients on remount', async label => {
    const first = await panel();
    fireEvent.click(screen.getByRole('button', { name: label }));
    fireEvent.change(screen.getByRole('textbox', { name: label }), { target: { value: 'desk@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: label }));
    expect(screen.queryByRole('textbox', { name: label })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: label }));
    expect(screen.getByRole('textbox', { name: label })).toHaveValue('desk@example.com');
    first.unmount(); await panel();
    expect(screen.getByRole('textbox', { name: label })).toHaveValue('desk@example.com');
  });
  it('does not report an unsaved preview as current', async () => {
    preview.pending = true; await panel();
    const status = within(screen.getByRole('region', { name: 'MSG message preview' })).getByRole('status');
    expect(status).toHaveTextContent('Listening for Updates · Unsaved changes');
    expect(status.querySelector('.msg-pulse')).toBeNull();
  });
});

describe('message update indicator', () => {
  it.each([
    [true, true, false, true, ''],
    [false, true, false, false, 'Connecting'],
    [true, false, false, false, 'Refreshing'],
    [true, true, true, false, 'Unsaved changes'],
  ])('connected=%s ready=%s pending=%s reports current=%s', (connected, ready, pending, current, detail) => {
    render(<MsgPreview text="Message" lines={[]} changed={new Set()} subject="Subject" sender={{ name: '', org: '' }} distributionCount={0} updatedAt="2026-12-28T07:52:00Z" connected={connected} ready={ready} pending={pending} />);
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('Listening for Updates');
    if (detail) expect(status).toHaveTextContent(detail);
    expect(!!status.querySelector('.msg-pulse')).toBe(current);
  });
});
