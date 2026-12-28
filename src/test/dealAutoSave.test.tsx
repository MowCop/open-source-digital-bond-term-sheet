import { act, fireEvent, render, screen, cleanup } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DeferredEntryReview, useDealAutoSave } from '@/hooks/useDealAutoSave';
import SaveModeControl from '@/components/termsheet/SaveModeControl';
import PricingEntryInput, { EntryGuard, useEntryGuard } from '@/components/termsheet/PricingEntryField';
import TermSheetField from '@/components/termsheet/TermSheetField';

vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));
let sequence = 0;
function Editor({ id, save, canEdit = true }: { id: string; save: (v: string) => Promise<boolean | void>; canEdit?: boolean }) {
  const [value, setValue] = useState('');
  const [saved, setSaved] = useState('');
  const control = useDealAutoSave({ dealId: id, dirty: value !== saved, fingerprint: value, canEdit,
    save: async () => { const result = await save(value); if (result !== false) setSaved(value); return result; } });
  return <><input aria-label="Entry" value={value} onChange={e => setValue(e.target.value)} />
    <SaveModeControl control={control} dirty={value !== saved} /><output data-testid="saved">{saved}</output></>;
}
async function tick() { await act(async () => { await vi.advanceTimersByTimeAsync(950); }); }
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('deal entry saving', () => {
  it('starts in Auto Save and saves the last entered value after a pause, not the initial empty form', async () => {
    const save = vi.fn().mockResolvedValue(true);
    render(<Editor id={`deal-${++sequence}`} save={save} />);
    await tick(); expect(save).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Entry'), { target: { value: '+135 area' } });
    fireEvent.change(screen.getByLabelText('Entry'), { target: { value: '+130 area' } });
    await tick(); expect(save).toHaveBeenCalledExactlyOnceWith('+130 area');
    expect(screen.getByTestId('saved')).toHaveTextContent('+130 area');
  });
  it('switches to Manual Save, retains edits until Save now, and switches back to automatic saving', async () => {
    const save = vi.fn().mockResolvedValue(true);
    render(<Editor id={`deal-${++sequence}`} save={save} />);
    fireEvent.click(screen.getByRole('button', { name: 'Auto Save' }));
    fireEvent.change(screen.getByLabelText('Entry'), { target: { value: 'Tranche E' } });
    await tick(); expect(save).not.toHaveBeenCalled();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save now' })));
    expect(save).toHaveBeenCalledExactlyOnceWith('Tranche E');
    fireEvent.change(screen.getByLabelText('Entry'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Manual Save' }));
    await tick(); expect(save).toHaveBeenLastCalledWith('');
  });
  it('retains failed edits and allows a deliberate retry without continuously retrying', async () => {
    const save = vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
    render(<Editor id={`deal-${++sequence}`} save={save} />);
    fireEvent.change(screen.getByLabelText('Entry'), { target: { value: 'keep me' } });
    await tick(); await tick(); expect(save).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('Entry')).toHaveValue('keep me');
    expect(screen.getByTestId('saved')).toHaveTextContent('');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Save now' })));
    expect(screen.getByTestId('saved')).toHaveTextContent('keep me');
  });
  it('never automatically saves without edit permission', async () => {
    const save = vi.fn(); render(<Editor id={`deal-${++sequence}`} save={save} canEdit={false} />);
    fireEvent.change(screen.getByLabelText('Entry'), { target: { value: 'forbidden' } });
    await tick(); expect(save).not.toHaveBeenCalled();
  });
  it('keeps the final automatic entry when switching away before the timer, but leaves manual drafts unsaved', async () => {
    const save = vi.fn().mockResolvedValue(true);
    const first = render(<Editor id={`deal-${++sequence}`} save={save} />);
    fireEvent.change(screen.getByLabelText('Entry'), { target: { value: 'last entry' } });
    await act(async () => first.unmount());
    expect(save).toHaveBeenCalledExactlyOnceWith('last entry');
    const second = render(<Editor id={`deal-${++sequence}`} save={save} />);
    fireEvent.click(screen.getByRole('button', { name: 'Auto Save' }));
    fireEvent.change(screen.getByLabelText('Entry'), { target: { value: 'manual draft' } });
    await act(async () => second.unmount());
    expect(save).toHaveBeenCalledTimes(1);
  });
  it('does not overlap writes while saving', async () => {
    let resolve!: (ok: boolean) => void;
    const save = vi.fn().mockImplementation(() => new Promise<boolean>(r => { resolve = r; }));
    render(<Editor id={`deal-${++sequence}`} save={save} />);
    fireEvent.change(screen.getByLabelText('Entry'), { target: { value: 'first' } });
    await tick(); fireEvent.change(screen.getByLabelText('Entry'), { target: { value: 'second' } });
    await tick(); expect(save).toHaveBeenCalledTimes(1);
    await act(async () => resolve(true)); await tick(); expect(save).toHaveBeenLastCalledWith('second');
    await act(async () => resolve(true));
  });
});

describe('deferred entry review', () => {
  it('retains the exact pricing text without blocking save or offering a correction', () => {
    const onChange = vi.fn();
    function Pricing() { const guard = useEntryGuard(); return <DeferredEntryReview.Provider value={true}>
      <EntryGuard value={guard.report}><PricingEntryInput path="IssuanceDataGroup/Issuance/ReofferPrice/Value"
        label="Price" value="99.5" onChange={onChange} /><button disabled={guard.blocked}>Save entry</button></EntryGuard>
      </DeferredEntryReview.Provider>; }
    render(<Pricing />);
    fireEvent.change(screen.getByLabelText('Price'), { target: { value: '99,612' } });
    expect(onChange).toHaveBeenLastCalledWith('99,612');
    fireEvent.change(screen.getByLabelText('Price'), { target: { value: 'check later' } });
    expect(onChange).toHaveBeenLastCalledWith('check later');
    expect(screen.getByLabelText('Price')).not.toHaveAttribute('aria-invalid');
    expect(screen.getByRole('button', { name: 'Save entry' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: /^Use / })).toBeNull();
  });
  it('does not show inline validation in the deferred editor', () => {
    render(<DeferredEntryReview.Provider value={true}><TermSheetField fd={{ p: 'test', l: 'Term', t: 'text' }}
      value="entered" onChange={() => {}} invalid="Check this later" /></DeferredEntryReview.Provider>);
    expect(screen.queryByText('Check this later')).toBeNull();
    expect(screen.getByLabelText('Term')).toHaveValue('entered');
  });
});