import { P, type BdtState } from '@/lib/bdt-bridge';
import type { DealWorkspace } from '@/lib/dealWorkspace';
import { metadataKey, type FieldRecord } from '@/lib/fieldStatus';
import { trancheBdtState } from '@/lib/trancheState';

/**
 * Unsaved IPT / guidance / spread entries, per tranche, shown in the live
 * Message preview while they are typed. Preview only: nothing here is saved,
 * fingerprinted or sent — Send update still reads the saved terms.
 */
export const TALK_PATHS = [P.ipt, P.guidance, P.spreadSet] as const;
/** Key for Tranche A (the main term sheet); other tranches use their id. */
export const FIRST_TRANCHE = '';
export type TalkDraft = Record<string, Record<string, string>>;

const EMPTY: TalkDraft = {};
const sources = new Map<string, Map<string, TalkDraft>>();
const merged = new Map<string, TalkDraft>();
const listeners = new Set<() => void>();

/** One draft per editing surface; the surface edited last wins for a shared field. */
export function setMsgDraft(dealId: string, source: string, draft: TalkDraft | null) {
  const bySource = sources.get(dealId) ?? new Map<string, TalkDraft>();
  const had = bySource.delete(source);
  const has = !!draft && Object.keys(draft).length > 0;
  if (!has && !had) return;
  if (has) bySource.set(source, draft);
  sources.set(dealId, bySource);
  const out: TalkDraft = {};
  for (const d of bySource.values()) for (const [k, v] of Object.entries(d)) out[k] = { ...out[k], ...v };
  merged.set(dealId, Object.keys(out).length ? out : EMPTY);
  listeners.forEach(l => l());
}
export const getMsgDraft = (dealId: string): TalkDraft => merged.get(dealId) ?? EMPTY;
export const subscribeMsgDraft = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

/** Only the entries an editor changed from its own saved baseline, tranche by tranche. */
export function talkDraft(saved: BdtState, savedWs: DealWorkspace | null, draft: BdtState, draftWs: DealWorkspace | null): TalkDraft {
  const out: TalkDraft = {};
  const count = Math.max(1, draftWs?.tranches.length ?? 1);
  for (let i = 0; i < count; i++) {
    const id = draftWs?.tranches[i]?.id;
    if (i > 0 && !id) continue;
    const before = i === 0 ? 0 : savedWs?.tranches.findIndex(t => t.id === id) ?? -1;
    const now = trancheBdtState(draft, draftWs, i).f;
    const was = before === 0 ? (i === 0 ? saved.f : {}) : before > 0 ? trancheBdtState(saved, savedWs, before).f : {};
    for (const p of TALK_PATHS) if ((now[p] ?? '') !== (was[p] ?? '')) (out[i === 0 ? FIRST_TRANCHE : id!] ??= {})[p] = now[p] ?? '';
  }
  return out;
}

/** Lay unsaved entries over the saved terms for display; each stays on its own tranche. */
export function applyMsgDraft(state: BdtState, ws: DealWorkspace | null, draft: TalkDraft): { state: BdtState; ws: DealWorkspace | null; pending: boolean } {
  let pending = false;
  const f = { ...state.f };
  const fieldMeta = { ...state.fieldMeta };
  let tranches = ws?.tranches;
  const record: FieldRecord = { status: 'open', latest: true, source: 'Unsaved entry', by: '', at: '' };
  for (const [key, values] of Object.entries(draft)) {
    const index = key === FIRST_TRANCHE ? 0 : ws?.tranches.findIndex(t => t.id === key) ?? -1;
    if (index < 0 || (index === 0 && key !== FIRST_TRANCHE)) continue;
    const current = index === 0 ? state.f : trancheBdtState(state, ws, index).f;
    for (const [p, v] of Object.entries(values)) {
      if ((current[p] ?? '') === v) continue;
      pending = true;
      const metaKey = metadataKey(p, index === 0 ? undefined : key);
      if (index === 0) { if (v) f[p] = v; else delete f[p]; }
      else tranches = tranches!.map((t, i) => (i === index ? { ...t, values: { ...t.values, [p]: v } } : t));
      if (v) fieldMeta[metaKey] = record; else delete fieldMeta[metaKey];
    }
  }
  if (!pending) return { state, ws, pending };
  // Older records without field status keep their existing display rules.
  return { state: { ...state, f, ...(state.fieldMeta ? { fieldMeta } : {}) }, ws: ws && tranches ? { ...ws, tranches } : ws, pending };
}
