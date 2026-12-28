import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Send } from 'lucide-react';
import type { Deal } from '@/types/bond';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import MsgPreview from '@/components/MsgPreview';
import { useLiveMessage, previousMsgText } from '@/hooks/useLiveMessage';
import { buildMsgLines, buildMsgText, changedMsgLines } from '@/lib/msgFormat';
import { buildSubject, eventForStage } from '@/lib/newIssueAlerts';
import { dealBorrowerName } from '@/lib/borrowerName';
import { loadDistribution, loadAlertStatus, type AlertStatus } from '@/lib/distribution';
import { selectRecipients } from '@/lib/newIssueAlerts';
import { bccList } from '@/lib/alertMail';
import { applyMsgDraft, getMsgDraft, subscribeMsgDraft } from '@/lib/msgDraft';

export default function LiveMsgPanel({ deal, onSend, canSend }: { deal: Deal; onSend: () => void; canSend: boolean }) {
  const live = useLiveMessage(deal);
  // Unsaved IPT / guidance entries appear at once in this preview; sending still uses saved terms.
  const draftTalk = useSyncExternalStore(subscribeMsgDraft, () => getMsgDraft(deal.id));
  const shown = useMemo(() => live.state?.f ? applyMsgDraft(live.state, live.ws, draftTalk) : null, [live.state, live.ws, draftTalk]);
  const [editor, setEditor] = useState<{ dealId: string; mode: 'manual' | 'automatic'; text: string | null }>({ dealId: deal.id, mode: 'manual', text: null });
  const activeEditor = editor.dealId === deal.id ? editor : { dealId: deal.id, mode: 'manual' as const, text: null };
  const borrower = dealBorrowerName({ ...deal, bdtState: live.state });
  const event = eventForStage(live.stage);
  const args = shown ? { state: shown.state, ws: shown.ws, borrower, event, notes: live.notes.terms, legalNotices: live.notes.legal ? [live.notes.legal] : [] } : null;
  const generatedText = args ? buildMsgText(args) : null;
  useEffect(() => {
    if (generatedText === null) return;
    setEditor(e => e.dealId !== deal.id ? { dealId: deal.id, mode: 'manual', text: generatedText } : e.text === null ? { ...e, text: generatedText } : e);
  }, [deal.id, generatedText]);
  const [status, setStatus] = useState<AlertStatus | null>(null);
  const [addresses, setAddresses] = useState<string[]>([]);
  useEffect(() => {
    let active = true;
    loadAlertStatus().then(s => { if (active) setStatus(s); });
    loadDistribution().then(d => { if (active) setAddresses(selectRecipients(d).map(r => r.address)); }).catch(() => {});
    return () => { active = false; };
  }, [deal.id]);
  const key = `dealMsgDraft:${deal.id}`;
  const [draft, setDraft] = useState<{ to: string; cc: string; bcc: string; subject: string; notes: string }>(() => {
    try { return { to: '', cc: '', bcc: '', subject: '', notes: '', ...JSON.parse(localStorage.getItem(key) ?? '{}') }; } catch { return { to: '', cc: '', bcc: '', subject: '', notes: '' }; }
  });
  const update = (k: keyof typeof draft, v: string) => setDraft(d => { const n = { ...d, [k]: v }; try { localStorage.setItem(key, JSON.stringify(n)); } catch { /* ignore */ } return n; });
  const [showCc, setShowCc] = useState(() => !!draft.cc.trim());
  const [showBcc, setShowBcc] = useState(() => !!draft.bcc.trim());
  const defaultBcc = bccList(addresses, status?.syndicateMailbox ?? '');
  const autoSubject = live.state ? buildSubject(live.state, eventForStage(live.stage), '', live.ws?.tranches[0]?.tenor ?? '') : '';
  const recipientField = (k: 'to' | 'cc' | 'bcc' | 'subject', label: string, ph: string) =>
    <label key={k} className="flex min-w-0 flex-1 items-center gap-2"><span className="w-16 shrink-0 font-medium text-muted-foreground">{label}</span>
      <Input id={`msg-${k}-${deal.id}`} value={draft[k]} onChange={e => update(k, e.target.value)} placeholder={ph} aria-label={label.replace(':', '')} className="h-8 min-w-0" /></label>;
  const envelope = <div className="rounded-md border bg-card p-2 space-y-1.5 text-sm" aria-label="Message recipients">
    <div className="flex flex-wrap items-center gap-2">
      {recipientField('to', 'To:', status?.sender.email || 'Recipient addresses')}
      <div className="flex shrink-0 gap-2">
        <button type="button" aria-expanded={showCc} aria-controls={`msg-cc-${deal.id}`} className="rounded px-1 text-xs text-primary underline underline-offset-2 focus-visible:outline focus-visible:outline-2" onClick={() => setShowCc(v => !v)}>Cc</button>
        <button type="button" aria-expanded={showBcc} aria-controls={`msg-bcc-${deal.id}`} className="rounded px-1 text-xs text-primary underline underline-offset-2 focus-visible:outline focus-visible:outline-2" onClick={() => setShowBcc(v => !v)}>Bcc</button>
      </div>
    </div>
    {showCc && recipientField('cc', 'Cc:', 'Optional')}
    {showBcc && recipientField('bcc', 'Bcc:', defaultBcc.length ? `${defaultBcc.length} distribution address${defaultBcc.length === 1 ? '' : 'es'} (default)` : 'Optional')}
    {recipientField('subject', 'Subject:', autoSubject || 'Subject generated from saved terms')}
  </div>;
  if (live.error) return <p role="alert" className="text-sm text-destructive">Message unavailable: {live.error}</p>;
  if (!live.loaded) return <p role="status" className="text-sm text-muted-foreground">Loading message…</p>;
  if (!live.state?.f || !shown) return <p className="text-sm text-muted-foreground">No saved Deal Terms.</p>;
  const manualText = activeEditor.text ?? generatedText;
  const manual = activeEditor.mode === 'manual';
  return <div className="space-y-2">
    {envelope}
    <MsgPreview editing={{ mode: activeEditor.mode, text: manualText, onText: text => setEditor({ ...activeEditor, text }), onMode: mode => setEditor({ ...activeEditor, text: manualText, mode }) }}
      text={manual ? manualText : generatedText} lines={manual ? manualText.split('\n').map(text => ({ text })) : buildMsgLines(args)} changed={manual ? new Set() : changedMsgLines(args, live.lastSent?.terms_snapshot ?? null, previousMsgText(live.lastSent))}
      subject={buildSubject(live.state, event, '', live.ws?.tranches[0]?.tenor ?? '')} sender={status?.sender ?? { name: '', org: '' }}
      distributionCount={bccList(addresses, status?.syndicateMailbox ?? '').length} updatedAt={live.updatedAt} connected={live.connected} ready={live.loaded && !live.refreshing && !live.error} pending={shown.pending} />
    {shown.pending && <p role="status" className="text-xs text-warning">Showing unsaved IPT / guidance entries — save them before sending.</p>}
    {canSend && <Button variant="outline" size="sm" className="gap-1" onClick={onSend}><Send className="h-4 w-4" />Send update</Button>}
  </div>;
}