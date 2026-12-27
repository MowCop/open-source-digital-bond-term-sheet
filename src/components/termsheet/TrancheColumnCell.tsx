import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { optionsFor, prettyEnum } from './TermSheetField';
import type { TrancheColumn } from '@/lib/trancheColumns';
import PricingEntryInput from './PricingEntryField';
import { PRICING_ENTRY } from '@/lib/pricingEntry';

const NONE = '__none__';

/** One cell of an added column: its listed choices or the dictionary decide the control; read-only shows the value as text. */
export default function TrancheColumnCell({ column, label, value, applies, editable, onChange }: {
  column: TrancheColumn; label: string; value: string; applies: boolean; editable: boolean; onChange: (v: string) => void;
}) {
  const t = column.fd?.t;
  if (!applies) return <span className="tranche-value text-muted-foreground" aria-label={`${label}: not applicable`}>—</span>;
  const { options } = column;
  if (options) {
    // A recorded value outside the list stays visible until someone picks another.
    const text = options.find(o => o.value === value)?.label ?? prettyEnum(value);
    if (!editable) return <span className="tranche-value" aria-label={label}>{value ? text : '—'}</span>;
    return (
      <Select value={value || NONE} onValueChange={v => onChange(v === NONE ? '' : v)}>
        <SelectTrigger aria-label={label} className="tranche-value h-8 w-40"><SelectValue>{value ? text : '\u00a0'}</SelectValue></SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>—</SelectItem>
          {options.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
          {value && !options.some(o => o.value === value) && <SelectItem value={value} disabled>{text}</SelectItem>}
        </SelectContent>
      </Select>
    );
  }
  if (!editable) return <span className="tranche-value" aria-label={label}>{value ? (t === 'sel' ? prettyEnum(value) : value) : '—'}</span>;
  if (t === 'sel') return (
    <Select value={value || NONE} onValueChange={v => onChange(v === NONE ? '' : v)}>
      <SelectTrigger aria-label={label} className="tranche-value h-8 w-40"><SelectValue>{value ? prettyEnum(value) : '\u00a0'}</SelectValue></SelectTrigger>
      <SelectContent>
        <SelectItem value={NONE}>—</SelectItem>
        {optionsFor(column.fd).map(o => <SelectItem key={o} value={o}>{prettyEnum(o)}</SelectItem>)}
      </SelectContent>
    </Select>
  );
  if (PRICING_ENTRY[column.p]) return <PricingEntryInput path={column.p} label={label} className="tranche-value h-8 w-36" value={value} onChange={onChange} />;
  return (
    <Input aria-label={label} className="tranche-value h-8 w-36" value={value} onChange={e => onChange(e.target.value)}
      type={t === 'date' ? 'date' : t === 'num' ? 'number' : 'text'} step={t === 'num' ? 'any' : undefined} />
  );
}
