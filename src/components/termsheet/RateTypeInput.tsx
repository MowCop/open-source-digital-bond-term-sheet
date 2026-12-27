import { useEffect, useId, useState } from 'react';
import { Input } from '@/components/ui/input';
import type { RateType } from '@/lib/dealWorkspace';
import { TEMPLATE_LABELS } from '@/lib/fieldStatus';
import { completeRateType } from '@/lib/rateTypeCompletion';

export default function RateTypeInput({ value, onChange, label, className = "" }: { value: RateType; onChange: (value: RateType) => void; label: string; className?: string }) {
  const [text, setText] = useState(TEMPLATE_LABELS[value]);
  const listId = useId();
  useEffect(() => setText(TEMPLATE_LABELS[value]), [value]);
  return <>
    <Input className={`h-8 w-28 ${className}`} aria-label={label} list={listId} autoComplete="off" spellCheck={false} value={text}
      onFocus={e => e.currentTarget.select()}
      onChange={e => {
        const typed = e.target.value;
        const match = completeRateType(typed);
        const deleting = (e.nativeEvent as InputEvent).inputType?.startsWith('delete');
        if (!match || deleting) { setText(typed); return; }
        setText(match.label);
        onChange(match.type);
        const input = e.currentTarget;
        requestAnimationFrame(() => input.setSelectionRange(typed.length, match.label.length));
      }}
      onBlur={() => {
        const match = completeRateType(text);
        if (match) { onChange(match.type); setText(match.label); }
        else setText(TEMPLATE_LABELS[value]);
      }}
      onKeyDown={e => {
        if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); }
        if (e.key === 'Escape') { e.stopPropagation(); setText(TEMPLATE_LABELS[value]); e.currentTarget.blur(); }
      }} />
    <datalist id={listId}>{Object.entries(TEMPLATE_LABELS).map(([key, text]) => <option key={key} value={text} />)}</datalist>
  </>;
}