import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useState } from 'react';

const ms = (v: number | null | undefined) => (v == null ? '—' : `${v} ms`);
/** Round-trip times of Analytics Service calls, aggregated in the database (no deal terms are stored). */
export default function AnalyticsLatencyAdmin() {
  const [hours, setHours] = useState(24);
  const { data, isLoading, error } = useQuery({
    queryKey: ['analytics-latency', hours],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('analytics_latency_summary', { _hours: hours });
      if (error) throw error;
      return data?.[0] ?? null;
    },
  });
  const calls = Number(data?.calls ?? 0), failures = Number(data?.failures ?? 0);
  const cells: [string, string][] = [
    ['Calls', String(calls)], ['Failures', calls ? `${failures} (${Math.round((failures / calls) * 100)}%)` : '0'],
    ['Backend p50', ms(data?.edge_p50)], ['Backend p95', ms(data?.edge_p95)], ['Browser p50', ms(data?.client_p50)], ['Browser p95', ms(data?.client_p95)],
    ['Last call', data?.last_call ? `${new Date(data.last_call).toLocaleString('en-GB', { timeZone: 'UTC' })} UTC` : '—'],
  ];
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <CardTitle className="text-base">Analytics Service latency</CardTitle>
        <Select value={String(hours)} onValueChange={v => setHours(Number(v))}>
          <SelectTrigger className="h-8 w-32" aria-label="Latency period"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="1">Last hour</SelectItem><SelectItem value="24">Last 24 hours</SelectItem><SelectItem value="168">Last 7 days</SelectItem></SelectContent>
        </Select>
      </CardHeader>
      <CardContent>
        {error ? <p role="alert" className="text-sm text-destructive">{(error as Error).message}</p>
          : isLoading ? <p className="text-sm text-muted-foreground">Loading…</p>
          : calls === 0 ? <p className="text-sm text-muted-foreground">No calls recorded in this period.</p>
          : <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm md:grid-cols-4">{cells.map(([l, v]) => <div key={l}><dt className="text-xs text-muted-foreground">{l}</dt><dd className="font-medium">{v}</dd></div>)}</dl>}
      </CardContent>
    </Card>
  );
}
