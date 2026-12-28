import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { checkPricingEntry } from '@/lib/pricingEntry';
import { DeferredEntryReview } from '@/hooks/useDealAutoSave';

/** Editors that hold these inputs block Save while one of them shows text that was rejected. */
const Guard = createContext<((id: string, bad: boolean) => void) | null>(null);
export const EntryGuard = Guard.Provider;
export function useEntryGuard() {
  const [bad, setBad] = useState<string[]>([]);
  const report = useCallback((id: string, isBad: boolean) =>
    setBad(cur => (cur.includes(id) === isBad ? cur : isBad ? [...cur, id] : cur.filter(x => x !== id))), []);
  return { blocked: bad.length > 0, report };
}

/**
 * Entry for one pricing or benchmark field: only valid text reaches onChange, so the draft keeps
 * the last valid value. An obvious correction is offered for the banker to confirm.
 * onChange may return false to refuse the edit (a declined change of a confirmed value).
 */
export default function PricingEntryInput({ path, value, onChange, disabled, id, label, className = '' }: {
  path: string; value: string; onChange: (v: string) => boolean | void; disabled?: boolean; id?: string; label?: string; className?: string;
}) {
  const own = useId();
  const deferred = useContext(DeferredEntryReview);
  const report = useContext(Guard);
  const [text, setText] = useState(value);
  const result = checkPricingEntry(path, text);
  const invalid = !deferred && result?.kind === 'invalid';
  const suggestion = !deferred && result?.kind === 'invalid' ? result.suggestion : undefined;
  // A value changed elsewhere (discard, save, another editor) replaces what is shown here.
  const last = useRef(value);
  useEffect(() => {
    if (last.current === value) return;
    last.current = value;
    const now = checkPricingEntry(path, text);
    if (!now || now.kind === 'invalid' || now.value !== value) setText(value);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  // A recorded value that predates these rules is marked but does not block Save until it is edited.
  const blocking = invalid && !disabled && text !== value;
  useEffect(() => { report?.(own, blocking); }, [report, own, blocking]);
  useEffect(() => () => report?.(own, false), [report, own]);
  const change = (next: string) => {
    if (deferred) { if (onChange(next) !== false) setText(next); return; }
    const r = checkPricingEntry(path, next);
    if (r && r.kind !== 'invalid' && onChange(r.value) === false) return;
    setText(next);
  };
  return <>
    <Input id={id} aria-label={label} aria-invalid={invalid || undefined} type="text" inputMode={checkPricingEntry(path, '1') ? 'decimal' : undefined}
      value={text} disabled={disabled} onChange={e => change(e.target.value)}
      className={`${className} ${invalid ? 'border-destructive/70 focus-visible:ring-destructive/40' : ''}`} />
    {suggestion != null && !disabled && <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => change(suggestion)}>Use {suggestion}</Button>}
  </>;
}
