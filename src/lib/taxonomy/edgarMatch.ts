/** Preliminary-to-final matching rule (crosswalk section of the same name). Pure; suggests, never links. */
export interface MatchRecord {
  id: string; stage: 'preliminary' | 'final'; status: string; filing_date: string | null;
  ciks: string[]; registration_no: string | null;
  tranches: { maturity_year?: number | null; maturity_date?: string | null; coupon_type?: string | null }[];
}
export interface MatchCandidate { id: string; flags: string[] }

const year = (t: MatchRecord['tranches'][number]) => t.maturity_year ?? (t.maturity_date ? Number(String(t.maturity_date).slice(0, 4)) : null);
const days = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86_400_000;

export function matchPreliminaries(final: MatchRecord, records: MatchRecord[]): MatchCandidate[] {
  if (final.stage !== 'final' || !final.filing_date || !final.registration_no) return [];
  return records.flatMap(pre => {
    if (pre.id === final.id || pre.stage !== 'preliminary' || pre.status === 'ignored' || pre.status === 'duplicate' || !pre.filing_date) return [];
    if (!pre.ciks.some(c => final.ciks.includes(c))) return [];
    if (pre.registration_no !== final.registration_no) return [];
    const d = days(pre.filing_date, final.filing_date);
    if (d < 0 || d > 10) return [];
    const flags: string[] = [];
    const same = final.tranches.some(ft => pre.tranches.some(pt => {
      if (!ft.coupon_type || pt.coupon_type !== ft.coupon_type) return false;
      const py = year(pt);
      if (py == null) { flags.push('Preliminary maturity year is blank — confirm the match'); return true; }
      return py === year(ft);
    }));
    return same ? [{ id: pre.id, flags: [...new Set(flags)] }] : [];
  });
}
