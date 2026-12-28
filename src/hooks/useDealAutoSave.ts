import { createContext, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { toast } from 'sonner';

/** Entry review is deferred; permission checks and human publication approval are not. */
export const DeferredEntryReview = createContext(false);
const modes = new Map<string, boolean>();
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };

/** One session-wide mode per deal, shared by its editors. Never stores deal data locally. */
export function useDealAutoSave({ dealId, dirty, fingerprint, canEdit, save }: {
  dealId: string; dirty: boolean; fingerprint: string; canEdit: boolean;
  save: () => Promise<boolean | void>;
}) {
  const automatic = useSyncExternalStore(subscribe, () => modes.get(dealId) ?? true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  const busy = useRef(false);
  const attempted = useRef<string | null>(null);
  const latest = useRef({ save, fingerprint, canEdit, dirty, dealId });
  latest.current = { save, fingerprint, canEdit, dirty, dealId };
  useEffect(() => { attempted.current = null; setError(false); }, [dealId]);
  const run = async () => {
    const current = latest.current;
    if (busy.current || !current.canEdit || !current.dirty) return;
    busy.current = true; attempted.current = current.fingerprint; setSaving(true); setError(false);
    try { if (await current.save() === false) setError(true); }
    catch (e) { setError(true); toast.error(`Could not save entries: ${(e as Error).message}`); }
    finally { busy.current = false; setSaving(false); }
  };
  useEffect(() => {
    if (!automatic || !canEdit || !dirty || saving || attempted.current === fingerprint) return;
    const timer = window.setTimeout(() => { void run(); }, 900);
    return () => window.clearTimeout(timer);
  }, [automatic, canEdit, dirty, fingerprint, saving, dealId]);
  // Switching tabs must not drop the final entry during the debounce window.
  useEffect(() => () => {
    const current = latest.current;
    if (current.dealId === dealId && (modes.get(dealId) ?? true) && current.dirty
      && current.canEdit && attempted.current !== current.fingerprint) void run();
  }, [dealId]);
  const toggle = () => { modes.set(dealId, !automatic); listeners.forEach(fn => fn()); };
  return { automatic, saving, error, toggle, saveNow: run, canSave: canEdit && dirty };
}