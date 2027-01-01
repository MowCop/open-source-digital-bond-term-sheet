import { useState } from 'react';
import { ArrowDown, ArrowUp, Pin, PinOff, Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { columnFor, eligibleColumns, type TableSettings } from '@/lib/trancheColumns';

/** "Add field": a searchable list of tranche and whole-deal term-sheet fields, and the added columns with remove, reorder and pin. */
export default function AddFieldPicker({ settings, onAdd, onRemove, onMove, onPin }: {
  settings: TableSettings; onAdd: (path: string) => void; onRemove: (path: string) => void; onMove: (path: string, dir: -1 | 1) => void; onPin: (path: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const available = eligibleColumns().filter(c => !settings.columns.includes(c.p));
  const groups = [...new Set(available.map(c => c.group))];
  const icon = 'h-10 w-10 shrink-0';
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" size="icon" variant="ghost" className="h-9 w-9 rounded-md border border-dashed border-muted-foreground/50 text-[#F2C14E]" aria-label="Add field" onClick={e => e.stopPropagation()}><Plus className="h-4 w-4" /></Button>
      </PopoverTrigger>
      <PopoverContent align="end" collisionPadding={8} className="max-h-[var(--radix-popover-content-available-height)] w-80 max-w-[calc(100vw-1rem)] overflow-y-auto p-0">
        {settings.columns.length > 0 && (
          <div className="border-b border-border p-2">
            <div className="px-1 pb-1 text-xs font-medium text-muted-foreground">Manage columns</div>
            <ul className="max-h-56 overflow-y-auto" aria-label="Added columns">
              {settings.columns.map((p, i) => {
                const label = columnFor(p)?.label ?? p; const pinned = i < settings.frozen;
                return (
                  <li key={p} className="flex items-center gap-0.5">
                    <span className="min-w-0 flex-1 truncate px-1 text-sm">{label}</span>
                    <Button type="button" size="icon" variant="ghost" className={icon} aria-label={`Move ${label} up`} disabled={i === 0} onClick={() => onMove(p, -1)}><ArrowUp className="h-4 w-4" /></Button>
                    <Button type="button" size="icon" variant="ghost" className={icon} aria-label={`Move ${label} down`} disabled={i === settings.columns.length - 1} onClick={() => onMove(p, 1)}><ArrowDown className="h-4 w-4" /></Button>
                    <Button type="button" size="icon" variant="ghost" className={icon} aria-pressed={pinned} aria-label={pinned ? `Unpin ${label}` : `Pin ${label}`} onClick={() => onPin(p)}>{pinned ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}</Button>
                    <Button type="button" size="icon" variant="ghost" className={icon} aria-label={`Remove ${label} column`} onClick={() => onRemove(p)}><X className="h-4 w-4" /></Button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        <Command filter={(value, search) => (value.toLowerCase().includes(search.trim().toLowerCase()) ? 1 : 0)}>
          <CommandInput placeholder="Search fields" aria-label="Search fields" />
          <CommandList>
            <CommandEmpty>No matching fields</CommandEmpty>
            {groups.map(g => (
              <CommandGroup key={g} heading={g}>
                {available.filter(c => c.group === g).map(c => (
                  <CommandItem key={c.p} value={`${c.label} ${c.group} ${c.search ?? ''}`} className="min-h-10" onSelect={() => { onAdd(c.p); setOpen(false); }}>{c.label}</CommandItem>
                ))}
              </CommandGroup>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
