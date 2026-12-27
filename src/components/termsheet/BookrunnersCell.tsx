import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { addBookrunner, bookrunnerNames, bookrunnerRows, editBookrunner, removeBookrunner } from '@/lib/trancheDealCells';
import type { BdtState } from '@/lib/bdt-bridge';

type Role = 'active' | 'passive';
const RoleSelect = ({ label, value, onChange }: { label: string; value: Role; onChange: (r: Role) => void }) => (
  <Select value={value} onValueChange={v => onChange(v as Role)}>
    <SelectTrigger aria-label={label} className="h-9 w-24 shrink-0"><SelectValue /></SelectTrigger>
    <SelectContent><SelectItem value="active">Active</SelectItem><SelectItem value="passive">Passive</SelectItem></SelectContent>
  </Select>
);

/** The deal's one bookrunner list, edited from any tranche row into the table's unsaved draft. */
export default function BookrunnersCell({ label, state, editable, onChange }: { label: string; state: BdtState; editable: boolean; onChange: (next: BdtState) => void }) {
  const [name, setName] = useState('');
  const [role, setRole] = useState<Role>('active');
  const rows = bookrunnerRows(state); const names = bookrunnerNames(state);
  if (!editable) return <span className="tranche-value truncate" title={names || undefined} aria-label={label}>{names || '—'}</span>;
  const add = () => { const next = addBookrunner(state, name, role); if (next !== state) { onChange(next); setName(''); } };
  return (
    <Popover>
      <PopoverTrigger asChild><button type="button" aria-label={label} title={names || undefined} className="tranche-value truncate text-left">{names || '\u00a0'}</button></PopoverTrigger>
      <PopoverContent align="start" className="w-96 max-w-[calc(100vw-1rem)] space-y-2 p-3">
        <ul className="max-h-64 space-y-1 overflow-y-auto" aria-label="Bookrunners">
          {rows.map(b => (
            <li key={b.index} className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate text-sm" title={b.name}>{b.name}</span>
              <RoleSelect label={`${b.name} role`} value={b.role} onChange={r => onChange(editBookrunner(state, b.index, { role: r }))} />
              <label className="flex shrink-0 items-center gap-1 text-xs"><Checkbox aria-label={`${b.name} Global Coordinator`} checked={b.isGlobalCoordinator} onCheckedChange={c => onChange(editBookrunner(state, b.index, { isGlobalCoordinator: c === true }))} />GC</label>
              <Button type="button" size="icon" variant="ghost" className="h-9 w-9 shrink-0" aria-label={`Remove ${b.name}`} disabled={rows.length <= 1} onClick={() => onChange(removeBookrunner(state, b.index))}><X className="h-4 w-4" /></Button>
            </li>
          ))}
        </ul>
        <div className="flex items-center gap-2 border-t border-border pt-2">
          <Input aria-label="Bookrunner name" placeholder="Bank name" className="h-9 min-w-0 flex-1" value={name} maxLength={200} onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} />
          <RoleSelect label="New bookrunner role" value={role} onChange={setRole} />
          <Button type="button" size="icon" variant="outline" className="h-9 w-9 shrink-0" aria-label="Add bookrunner" disabled={!name.trim()} onClick={add}><Plus className="h-4 w-4" /></Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
