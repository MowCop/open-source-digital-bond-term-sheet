import { describe, expect, it } from 'vitest';
import { P, type BdtState } from '@/lib/bdt-bridge';
import type { DealWorkspace } from '@/lib/dealWorkspace';
import { buildMsgText } from '@/lib/msgFormat';
import { applyMsgDraft, getMsgDraft, setMsgDraft, talkDraft, FIRST_TRANCHE } from '@/lib/msgDraft';
import { editStructureGuidance } from '@/lib/trancheState';

const open = { status: 'open' as const, latest: true, source: 'Manual', by: '', at: '' };
const saved = (): BdtState => ({
  stage: 2, deal: 'Acme', ver: '1', seq: 1, contacts: [], parties: [], ratings: [], ids: [], docs: [], releases: [], suggestions: [], files: [],
  f: { [P.currency]: 'USD', [P.ipt]: '50bp area' },
  fieldMeta: { [P.ipt]: open, 'tranche:b:x:iptSpread': open },
} as BdtState);
const ws = (): DealWorkspace => ({
  version: 1, shared: {}, plannedTotals: {}, fx: {}, tranches: [
    { id: 'a', label: 'A', rateType: 'fixed', currency: 'USD', amount: 600e6, tenor: '5yr', values: {} },
    { id: 'b', label: 'B', rateType: 'floating', currency: 'USD', amount: 500e6, tenor: '10yr', values: { [P.ipt]: '75 +/-5bp' } },
    { id: 'c', label: 'C', rateType: 'floating', currency: 'USD', amount: 350e6, tenor: '25yr', values: {} },
  ],
});
const block = (text: string, label: string) => text.split(`TRANCHE ${label} `)[1].split('-----')[0];
const message = (state: BdtState, w: DealWorkspace, event: 'ipt' | 'launch' = 'ipt') => buildMsgText({ state, ws: w, borrower: 'Acme', event });

describe('unsaved IPT / guidance in the live Message', () => {
  it('shows each saved IPT under its own tranche only', () => {
    const text = message(saved(), ws());
    expect(block(text, 'A')).toContain('IPTS            : 50BP AREA');
    expect(block(text, 'B')).toContain('IPTS            : 75 +/- 5BP');
    expect(block(text, 'C')).not.toMatch(/IPTS\s+:/);
  });

  it('shows an IPT typed in the structure table at once, on that tranche only', () => {
    const typed = editStructureGuidance(saved(), ws(), 2, '110bp area');
    const draft = talkDraft(saved(), ws(), typed.state, typed.ws);
    expect(draft).toEqual({ c: { [P.ipt]: '110bp area' } });
    const shown = applyMsgDraft(saved(), ws(), draft);
    expect(shown.pending).toBe(true);
    const text = message(shown.state, shown.ws!);
    expect(block(text, 'C')).toContain('IPTS            : 110BP AREA');
    expect(block(text, 'A')).toContain('IPTS            : 50BP AREA');
    expect(block(text, 'B')).toContain('IPTS            : 75 +/- 5BP');
  });

  it('follows a change to Tranche A without touching the other tranches', () => {
    const typed = editStructureGuidance(saved(), ws(), 0, '45bp area');
    const draft = talkDraft(saved(), ws(), typed.state, typed.ws);
    expect(draft).toEqual({ [FIRST_TRANCHE]: { [P.ipt]: '45bp area' } });
    const shown = applyMsgDraft(saved(), ws(), draft);
    const text = message(shown.state, shown.ws!);
    expect(block(text, 'A')).toContain('IPTS            : 45BP AREA');
    expect(block(text, 'B')).toContain('IPTS            : 75 +/- 5BP');
    expect(block(text, 'C')).not.toMatch(/IPTS\s+:/);
  });

  it('removes a cleared IPT and shows typed guidance from launch', () => {
    const cleared = applyMsgDraft(saved(), ws(), { b: { [P.ipt]: '' } });
    expect(block(message(cleared.state, cleared.ws!), 'B')).not.toMatch(/IPTS\s+:/);
    const guided = applyMsgDraft(saved(), ws(), { b: { [P.guidance]: '70bp area' } });
    expect(block(message(guided.state, guided.ws!, 'launch'), 'B')).toContain('GUIDANCE        : 70BP AREA');
    expect(block(message(guided.state, guided.ws!, 'launch'), 'A')).not.toMatch(/GUIDANCE\s+:/);
  });

  it('leaves the saved terms untouched and reports nothing pending once saved', () => {
    const state = saved(); const w = ws();
    const shown = applyMsgDraft(state, w, { c: { [P.ipt]: '110bp area' } });
    expect(state.f[P.ipt]).toBe('50bp area');
    expect(w.tranches[2].values).toEqual({});
    expect(shown.state).not.toBe(state);
    const same = applyMsgDraft(state, w, { b: { [P.ipt]: '75 +/-5bp' } });
    expect(same.pending).toBe(false);
    expect(same.state).toBe(state);
  });

  it('keeps one draft per editing surface and clears it', () => {
    setMsgDraft('d1', 'structure', { c: { [P.ipt]: '110bp area' } });
    setMsgDraft('d1', 'fill', { [FIRST_TRANCHE]: { [P.ipt]: '45bp area' } });
    expect(getMsgDraft('d1')).toEqual({ c: { [P.ipt]: '110bp area' }, [FIRST_TRANCHE]: { [P.ipt]: '45bp area' } });
    setMsgDraft('d1', 'structure', null);
    expect(getMsgDraft('d1')).toEqual({ [FIRST_TRANCHE]: { [P.ipt]: '45bp area' } });
    setMsgDraft('d1', 'fill', null);
    expect(getMsgDraft('d1')).toEqual({});
    expect(getMsgDraft('other')).toEqual({});
  });
});
