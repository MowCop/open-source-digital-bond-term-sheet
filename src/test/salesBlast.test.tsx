import { act, fireEvent, render, screen, cleanup, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import LiveMsgPanel from '@/components/LiveMsgPanel';
import MsgPreview from '@/components/MsgPreview';
import type { Deal } from '@/types/bond';

const preview = vi.hoisted(() => ({ pending: false, text: 'Message', loaded: true }));
vi.mock('@/hooks/useLiveMessage', () => ({
  useLiveMessage: () => ({ state: { f: {}, parties: [], ids: [], ratings: [], docs: [], stage: 1 }, ws: null, stage: 'Mandate', notes: { terms: '', legal: '' }, lastSent: null, updatedAt: '2026-12-28T07:52:00Z', loaded: preview.loaded, refreshing: !preview.loaded, connected: true, error: '' }),
  previousMsgText: () => undefined,
}));
vi.mock('@/lib/distribution', () => ({ loadAlertStatus: async () => null, loadDistribution: async () => [] }));
vi.mock('@/lib/msgDraft', () => ({ subscribeMsgDraft: () => () => {}, getMsgDraft: () => null, applyMsgDraft: (state: unknown, ws: unknown) => ({ state, ws, pending: preview.pending }) }));
vi.mock('@/lib/msgFormat', () => ({ buildMsgText: () => preview.text, buildMsgLines: () => preview.text.split('\n').map(text => ({ text })), changedMsgLines: () => new Set() }));
const deal = { id: 'sales-blast-test', issuerName: 'Example', stage: 'Mandate' } as Deal;
const panel = async () => { let view!: ReturnType<typeof render>; await act(async () => { view = render(<LiveMsgPanel deal={deal} canSend={false} onSend={() => {}} />); }); return view; };
beforeEach(() => { localStorage.clear(); preview.pending = false; preview.text = 'Message'; preview.loaded = true; });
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
    fireEvent.click(screen.getByRole('radio', { name: 'Listening for Updates' }));
    const status = within(screen.getByRole('region', { name: 'MSG message preview' })).getByRole('status');
    expect(status).toHaveTextContent('Unsaved changes');
    expect(status.querySelector('.msg-pulse')).toBeNull();
  });
});

describe('Sales Blast manual editing', () => {
  it('initialises with all five tranches after loading, not the initial main-only message', async () => {
    preview.loaded = false;
    preview.text = 'SASOL USD 600m IPTS';
    const view = await panel();
    expect(screen.queryByRole('textbox', { name: 'Manual message' })).toBeNull();
    preview.loaded = true;
    preview.text = ['SASOL 5 TRANCHES IPTS', ...['A', 'B', 'C', 'D', 'E'].map(label => `TRANCHE ${label}`)].join('\n');
    view.rerender(<LiveMsgPanel deal={deal} canSend={false} onSend={() => {}} />);
    expect(screen.getByRole('textbox', { name: 'Manual message' })).toHaveValue(preview.text);
    for (const label of ['A', 'B', 'C', 'D', 'E']) expect(screen.getByLabelText('Message text')).toHaveTextContent(`TRANCHE ${label}`);
  });
  it('keeps an untouched draft complete across updates and mode switches, then copies every tranche exactly', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    const view = await panel();
    fireEvent.click(screen.getByRole('radio', { name: 'Listening for Updates' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Manual Edit' }));
    preview.text = ['SASOL 5 TRANCHES IPTS', ...['A', 'B', 'C', 'D', 'E'].map(label => `TRANCHE ${label}`)].join('\n');
    view.rerender(<LiveMsgPanel deal={deal} canSend={false} onSend={() => {}} />);
    expect(screen.getByRole('textbox', { name: 'Manual message' })).toHaveValue(preview.text);
    const edited = preview.text.replace('TRANCHE E', 'TRANCHE E\nMy E edit');
    fireEvent.change(screen.getByRole('textbox', { name: 'Manual message' }), { target: { value: edited } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Copy text' })));
    expect(writeText).toHaveBeenCalledWith(edited);
  });
  it('defaults to the generated full message, not old instructions', async () => {
    preview.text = 'Issuer\nSIZE : USD 600m\n\nLegal notice';
    localStorage.setItem(`dealMsgDraft:${deal.id}`, JSON.stringify({ notes: 'Old instructions' }));
    await panel();
    expect(screen.getByRole('radio', { name: 'Manual Edit' })).toBeChecked();
    expect(screen.getByRole('textbox', { name: 'Manual message' })).toHaveValue(preview.text);
    expect(screen.getByLabelText('Message text')).toHaveTextContent('SIZE : USD 600m');
    expect(document.querySelector('.msg-pulse')).toBeNull();
  });
  it('edits the black preview and copies exactly, including line breaks', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    await panel();
    const text = 'Manual headline\n\nSIZE : USD 700m\n';
    fireEvent.change(screen.getByRole('textbox', { name: 'Manual message' }), { target: { value: text } });
    expect(screen.getByLabelText('Message text')).toHaveTextContent('Manual headline');
    expect(screen.getByLabelText('Message text')).not.toHaveTextContent('Message');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Copy text' })));
    expect(writeText).toHaveBeenCalledWith(text);
  });
  it.each(['My edited message\nSecond line', ''])('preserves manual text %j across incoming updates and mode switches', async text => {
    const view = await panel();
    fireEvent.change(screen.getByRole('textbox', { name: 'Manual message' }), { target: { value: text } });
    preview.text = 'Updated saved terms';
    view.rerender(<LiveMsgPanel deal={deal} canSend={false} onSend={() => {}} />);
    expect(screen.getByRole('textbox', { name: 'Manual message' })).toHaveValue(text);
    fireEvent.click(screen.getByRole('radio', { name: 'Listening for Updates' }));
    expect(screen.queryByRole('textbox', { name: 'Manual message' })).toBeNull();
    expect(screen.getByLabelText('Message text')).toHaveTextContent('Updated saved terms');
    expect(document.querySelector('.msg-pulse')).not.toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: 'Manual Edit' }));
    expect(screen.getByRole('textbox', { name: 'Manual message' })).toHaveValue(text);
    expect(document.querySelector('.msg-pulse')).toBeNull();
  });
  it('does not pass manual text to Send update', async () => {
    const onSend = vi.fn();
    await act(async () => { render(<LiveMsgPanel deal={deal} canSend onSend={onSend} />); });
    fireEvent.change(screen.getByRole('textbox', { name: 'Manual message' }), { target: { value: 'Preview only' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send update' }));
    expect(onSend).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ type: 'click' }));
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
    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.queryByRole('textbox', { name: 'Manual message' })).toBeNull();
    expect(status).toHaveTextContent('Listening for Updates');
    if (detail) expect(status).toHaveTextContent(detail);
    expect(!!status.querySelector('.msg-pulse')).toBe(current);
  });
});
