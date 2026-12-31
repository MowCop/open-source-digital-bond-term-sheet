import { useEffect, useState } from 'react';
import { Pencil } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableRow } from '@/components/ui/table';
import { useToast } from '@/hooks/use-toast';
import { primaryRole } from '@/lib/userAccess';
import RoleBadge from '@/components/RoleBadge';

interface ApprovedProfile {
  user_id: string;
  email: string;
  name: string | null;
  organization: string | null;
  created_at: string;
  status: string;
}

interface Props {
  onOpenProfile?: (email: string, name?: string, organization?: string) => void;
  reloadKey?: number;
}

export default function ApprovedUsersSection({
  onOpenProfile,
  reloadKey = 0,
}: Props) {
  const { toast } = useToast();
  const [rows, setRows] = useState<ApprovedProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [roleByUser, setRoleByUser] = useState<Record<string, string>>({});

  const load = async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('profiles')
      .select('user_id, email, name, organization, created_at, status')
      .in('status', ['approved', 'pending'])
      .order('name', { ascending: true, nullsFirst: false });
    if (error) toast({ title: 'Failed', description: error.message, variant: 'destructive' });
    const profiles = (data as any[]) ?? [];
    setRows(profiles as any);
    const ids = profiles.map((p: any) => p.user_id);
    if (ids.length) {
      const { data: roleRows } = await supabase
        .from('user_roles')
        .select('user_id, role')
        .in('user_id', ids);
      setRoleByUser(Object.fromEntries(ids.map(id => [id, primaryRole((roleRows ?? []).filter(r => r.user_id === id).map(r => r.role)) ?? ''])));
    } else {
      setRoleByUser({});
    }
    setLoading(false);
  };

  useEffect(() => { load(); }, [reloadKey]);

  return (
    <div className="space-y-4">
      <Table>
        <TableBody>
          {loading && <TableRow><TableCell colSpan={4} className="text-center text-muted-foreground">Loading…</TableCell></TableRow>}
          {!loading && rows.length === 0 && <TableRow><TableCell colSpan={4} className="text-center text-muted-foreground">No registered users yet.</TableCell></TableRow>}
          {rows.map(p => (
            <TableRow key={p.user_id}>
              <TableCell>
                <div className="flex items-center gap-2">
                  <span className="font-medium">{p.name || '—'}</span>
                  {p.status === 'pending' && (
                    <span
                      title="Awaiting approval"
                      aria-label="Awaiting approval"
                      className="inline-block h-2.5 w-2.5 rounded-full bg-orange-500"
                    />
                  )}
                </div>
                <div className="text-xs text-muted-foreground">{p.email}</div>
              </TableCell>
              <TableCell className="text-center">
                <div className="inline-flex items-center gap-1.5">
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Open profile for ${p.email}`}
                    onClick={() => onOpenProfile?.(p.email, p.name, p.organization ?? undefined)}
                  >
                    <Pencil className="h-4 w-4" />
                  </Button>
                  {p.status === 'pending' && (
                    <span className="inline-block h-2.5 w-2.5 rounded-full bg-orange-500" title="Awaiting approval" />
                  )}
                </div>
              </TableCell>
              <TableCell>{p.organization || '—'}</TableCell>
              <TableCell>
                {roleByUser[p.user_id] ? <RoleBadge role={roleByUser[p.user_id]} /> : '—'}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

    </div>
  );
}