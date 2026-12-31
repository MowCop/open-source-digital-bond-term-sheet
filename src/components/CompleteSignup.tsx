import { useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';

export default function CompleteSignup() {
  const { profileName, authUser, completeMicrosoftSignup, signOut } = useAuth();
  const known = authUser?.user_metadata?.full_name ?? authUser?.user_metadata?.name;
  const [name, setName] = useState(known || (profileName !== authUser?.email ? profileName : '') || '');
  const [organization, setOrganization] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return <div className="min-h-screen flex items-center justify-center p-6"><Card className="w-full max-w-md"><CardContent className="p-8 space-y-4">
    <h1 className="text-xl font-semibold">Complete your profile</h1>
    <form className="space-y-4" onSubmit={async e => { e.preventDefault(); setBusy(true); setError(''); const result = await completeMicrosoftSignup(name, organization); setBusy(false); if (result.error) setError(result.error); }}>
      <div><Label htmlFor="microsoft-name">Full name</Label><Input id="microsoft-name" value={name} onChange={e => setName(e.target.value)} required maxLength={200} disabled={busy} /></div>
      <div><Label htmlFor="microsoft-organization">Organization</Label><Input id="microsoft-organization" value={organization} onChange={e => setOrganization(e.target.value)} required maxLength={200} disabled={busy} /></div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" className="w-full" disabled={busy || !name.trim() || !organization.trim()}>{busy ? 'Saving…' : 'Continue'}</Button>
    </form>
    <Button variant="outline" onClick={signOut} disabled={busy}>Log out</Button>
  </CardContent></Card></div>;
}
