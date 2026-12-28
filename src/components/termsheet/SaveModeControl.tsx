import { Button } from '@/components/ui/button';
import type { useDealAutoSave } from '@/hooks/useDealAutoSave';

export default function SaveModeControl({ control, dirty }: {
  control: ReturnType<typeof useDealAutoSave>; dirty: boolean;
}) {
  return <div className="flex items-center gap-2" aria-label="Entry saving">
    <span className="text-xs text-muted-foreground" role="status">
      {control.saving ? 'Saving…' : control.error ? 'Not saved — retry' : dirty ? 'Unsaved changes' : 'Saved'}
    </span>
    <Button type="button" size="sm" variant="outline" aria-pressed={control.automatic}
      disabled={control.saving} onClick={control.toggle}
      title={control.automatic ? 'Switch to Manual Save' : 'Switch to Auto Save'}
      className={control.automatic ? 'border-[hsl(var(--entry-auto))] bg-[hsl(var(--entry-auto))] text-[hsl(var(--entry-auto-foreground))] hover:bg-[hsl(var(--entry-auto))]/90 hover:text-[hsl(var(--entry-auto-foreground))]' : 'border-primary bg-transparent text-primary hover:bg-primary/10 hover:text-primary'}>
      {control.automatic ? 'Auto Save' : 'Manual Save'}
    </Button>
    {dirty && (!control.automatic || control.error) && <Button type="button" size="sm" variant="outline"
      disabled={control.saving || !control.canSave} onClick={() => void control.saveNow()}>Save now</Button>}
  </div>;
}