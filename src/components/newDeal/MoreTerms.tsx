import { useState, type ReactNode } from 'react';
import TermSheetField from '@/components/termsheet/TermSheetField';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { RateType } from '@/lib/dealWorkspace';
import { moreTermGroups, otherDocumentPaths, wizardField, type WizardField, type WizardIds, type WizardRatings } from '@/lib/newDealWizard';
import SuggestedTerm, { type TermSource } from './SuggestedTerm';

const AGENCIES: [string, string][] = [['MOODYS', "Moody's"], ['SNPG', 'S&P'], ['FITCH', 'Fitch']];
const OTHER: [string, string][] = [['DBRS', 'DBRS'], ['SCOPE', 'Scope']];
const IDS: [keyof WizardIds, string][] = [['ISIN', 'ISIN'], ['COMMON_CODE', 'Common code'], ['FIGI', 'FIGI']];

/** Optional terms of the Create New Deal builder; every field is optional and comes from the term sheet dictionary. */
export default function MoreTerms({ rate, fields, onField, sources, ratings, onRatings, ids, onIds }: {
  rate: RateType;
  fields: Record<string, string>; onField: (path: string, value: string) => void;
  sources: Record<string, TermSource>;
  ratings: WizardRatings; onRatings: (r: WizardRatings) => void;
  ids: WizardIds; onIds: (i: WizardIds) => void;
}) {
  const [other, setOther] = useState(() => OTHER.find(([a]) => ratings[a])?.[0] ?? 'DBRS');
  const cell = (fd: WizardField) => (
    <SuggestedTerm key={fd.p} label={fd.l} source={sources[fd.p]}>
      <TermSheetField fd={fd} value={fields[fd.p] ?? ''} onChange={v => onField(fd.p, v)} />
    </SuggestedTerm>
  );
  const section = (title: string, body: ReactNode, note?: string) => (
    <section key={title} className="space-y-2 border-t border-border pt-3" aria-label={title}>
      <h3 className="text-sm font-semibold">{title}</h3>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{body}</div>
      {note && <p className="text-[11px] text-muted-foreground">{note}</p>}
    </section>
  );
  const extra = otherDocumentPaths(fields, rate).map(wizardField).filter(Boolean);
  return (
    <div className="space-y-4">
      {moreTermGroups(rate).map(g => section(g.title, g.fields.map(cell), g.note))}
      {section('Expected issue ratings', <>
        {AGENCIES.map(([code, name]) => (
          <SuggestedTerm key={code} label={`${name} issue rating`} source={sources[`rating:${code}`]}>
            <div className="space-y-1.5"><Label htmlFor={`rating-${code}`} className="text-xs font-medium text-muted-foreground">{name}</Label>
              <Input id={`rating-${code}`} className="h-9 text-sm font-bold" value={ratings[code] ?? ''} onChange={e => onRatings({ ...ratings, [code]: e.target.value })} /></div>
          </SuggestedTerm>
        ))}
        <div className="space-y-1.5"><Label htmlFor="rating-other" className="text-xs font-medium text-muted-foreground">Other agency</Label>
          <div className="flex gap-2">
            <Select value={other} onValueChange={v => { onRatings({ ...ratings, [other]: '', [v]: ratings[other] ?? '' }); setOther(v); }}>
              <SelectTrigger aria-label="Other rating agency" className="h-9 w-28 text-sm"><SelectValue /></SelectTrigger>
              <SelectContent>{OTHER.map(([code, name]) => <SelectItem key={code} value={code}>{name}</SelectItem>)}</SelectContent>
            </Select>
            <Input id="rating-other" className="h-9 text-sm font-bold" value={ratings[other] ?? ''} onChange={e => onRatings({ ...ratings, [other]: e.target.value })} />
          </div></div>
      </>, 'These are ratings of the issue. The issuer rating is on the previous step.')}
      {section('Identifiers', IDS.map(([type, name]) => (
        <SuggestedTerm key={type} label={name} source={sources[`id:${type}`]}>
          <div className="space-y-1.5"><Label htmlFor={`id-${type}`} className="text-xs font-medium text-muted-foreground">{name}</Label>
            <Input id={`id-${type}`} className="h-9 text-sm font-bold" value={ids[type] ?? ''} onChange={e => onIds({ ...ids, [type]: e.target.value })} /></div>
        </SuggestedTerm>
      )), 'The issuer LEI is on the previous step, with the GLEIF lookup.')}
      {extra.length > 0 && section('Other terms found in the documents', extra.map(cell))}
    </div>
  );
}
