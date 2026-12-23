import { useId } from 'react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { checkAggregateAmount, type AggregateAmountResult } from '@/lib/aggregateAmount';

export default function AggregateAmountField({ text, onChange, compact = false }: {
  text: string;
  onChange: (text: string, result: AggregateAmountResult) => void;
  compact?: boolean;
}) {
  const id = useId();
  const result = checkAggregateAmount(text);
  const invalid = result.kind === 'invalid';
  const suggestion = invalid ? result.suggestion : undefined;
  const tidy = result.kind === 'valid' && text !== result.canonical ? result : undefined;
  const correction = suggestion?.text ?? tidy?.canonical;
  const amount = suggestion?.value ?? tidy?.value;
  const change = (value: string) => onChange(value, checkAggregateAmount(value));
  return <div className="text-left space-y-1">
    <label htmlFor={id} className="text-sm font-medium">Aggregate Total (USD Equiv.)</label>
    <Input id={id} value={text} placeholder={compact ? undefined : 'Optional'}
      aria-invalid={invalid} aria-describedby={invalid || tidy ? `${id}-hint` : undefined}
      className={`${compact ? 'h-10 w-[180px]' : 'h-8 sm:w-56'} ${invalid ? 'border-amber-500 focus-visible:ring-amber-500' : ''}`}
      onChange={e => change(e.target.value)} />
    {(invalid || tidy) && <div id={`${id}-hint`} className={`text-xs ${invalid ? 'text-amber-600 dark:text-amber-400' : 'text-muted-foreground'}`}>
      {correction && amount != null ? <>
        <span>{invalid ? 'Did you mean' : 'Saving as'} {correction} (USD {amount.toLocaleString('en-US', { maximumFractionDigits: 20 })}){invalid ? '?' : ''}</span>
        <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => change(correction)}>Use {correction}</Button>
      </> : <span>Not a valid amount</span>}
    </div>}
  </div>;
}
