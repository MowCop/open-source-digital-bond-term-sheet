import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import PricingEntryInput, { EntryGuard, useEntryGuard } from '@/components/termsheet/PricingEntryField';

const PRICE = 'IssuanceDataGroup/Issuance/ReofferPrice/Value';

function Editor({ onChange, initial = '99.5' }: { onChange: (v: string) => void; initial?: string }) {
  const guard = useEntryGuard();
  const [value, setValue] = useState(initial);
  return <EntryGuard value={guard.report}>
    <PricingEntryInput path={PRICE} label="Reoffer price" value={value} onChange={v => { setValue(v); onChange(v); }} />
    <button disabled={guard.blocked}>Save</button>
    <output data-testid="draft">{value}</output>
  </EntryGuard>;
}

describe('pricing entry input', () => {
  it('never passes invalid text on: the draft keeps the last valid value and Save is blocked', () => {
    const onChange = vi.fn();
    render(<Editor onChange={onChange} />);
    const input = screen.getByLabelText('Reoffer price');
    fireEvent.change(input, { target: { value: 'abc' } });
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByTestId('draft').textContent).toBe('99.5');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(input, { target: { value: '98.75' } });
    expect(onChange).toHaveBeenLastCalledWith('98.75');
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('offers the obvious correction and applies it only when confirmed', () => {
    const onChange = vi.fn();
    render(<Editor onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('Reoffer price'), { target: { value: '99,612' } });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Use 99.612' }));
    expect(onChange).toHaveBeenLastCalledWith('99.612');
    expect(screen.queryByRole('button', { name: /^Use / })).toBeNull();
    expect((screen.getByLabelText('Reoffer price') as HTMLInputElement).value).toBe('99.612');
  });

  it('a recorded value that breaks the rule is marked but does not block Save until edited', () => {
    render(<Editor onChange={() => {}} initial="T+120" />);
    expect(screen.getByLabelText('Reoffer price').getAttribute('aria-invalid')).toBe('true');
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(false);
  });
});
