import { useState, useEffect } from 'react';
import { useApp, useScopedApp } from '@/context/AppContext';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Checkbox } from '@/components/ui/checkbox';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { UserRole, UserCategory, User, DistributionList } from '@/types/bond';
import { useToast } from '@/hooks/use-toast';
import { Pencil, Trash2, ArrowLeft, Users, ListTree, UserPlus, ListPlus, MessageSquare, Activity } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { useAuth } from '@/context/AuthContext';
import { KeyRound } from 'lucide-react';
import GuestsTab from '@/components/GuestsTab';
import ApprovedUsersSection from '@/components/ApprovedUsersSection';
import RoleBadge, { ROLE_LABELS } from '@/components/RoleBadge';
import { approveUser, ASSIGNABLE_ROLES, assignableRole, LOWEST_ROLE, primaryRole, removeAccess, setUserRole } from '@/lib/userAccess';


// Centralised editable UI labels for User Management.
const UM_LABELS = {
  pageTitle: 'Address Book & User Admin',
  pageSubtitle: 'Manage users, roles, and distribution lists.',
  addUser: 'Add User',
  createList: 'Create List',
  tabLists: 'Distribution Lists',
  tabUsers: 'Users',
  colCreated: 'Created Details',
  colActions: 'Actions',
};

interface LoginProfile { user_id: string; status: string; role?: UserRole }
const roleItems = ASSIGNABLE_ROLES.map(r => <SelectItem key={r} value={r}>{ROLE_LABELS[r]}</SelectItem>);
/** Read Only is shared by banks and vendors, so the category decides which one a new contact is. */
const organizationType = (category: UserCategory): 'vendor' | 'bank' => category === 'Vendor' ? 'vendor' : 'bank';

const categoryOptions: UserCategory[] = ['Vendor', 'Syndicate', 'Buy Side', 'Legal', 'Guest', 'DCM', 'Sales'];

export default function UserManagementPage() {
  const { users, currentUser, deals, messages, distributionLists, chatChannels, addUser, deleteUser, updateUser, addDistributionList, updateDistributionList, deleteDistributionList } = useScopedApp();
  const { toast } = useToast();
  const { isAdmin, isMaster, authUser } = useAuth();

  const [activeTab, setActiveTab] = useState('users');
  const [showAddUser, setShowAddUser] = useState(false);
  const [showCreateList, setShowCreateList] = useState(false);
  const [editingList, setEditingList] = useState<DistributionList | null>(null);
  const [justAddedEmail, setJustAddedEmail] = useState<string | null>(null);

  // Login activity (Option A — derived from auth.users)
  const [loginStats, setLoginStats] = useState<Record<string, { lastSignInAt: string | null; confirmedAt: string | null }>>({});
  const [loginStatsLoading, setLoginStatsLoading] = useState(false);

  useEffect(() => {
    if (!isAdmin && currentUser.role !== 'master_admin') return;
    let cancelled = false;
    const load = async () => {
      setLoginStatsLoading(true);
      const { data, error } = await supabase.rpc('get_user_login_stats');
      if (!cancelled && !error && Array.isArray(data)) {
        const map: Record<string, { lastSignInAt: string | null; confirmedAt: string | null }> = {};
        for (const row of data as any[]) {
          if (row?.email) {
            map[String(row.email).toLowerCase()] = {
              lastSignInAt: row.last_sign_in_at ?? null,
              confirmedAt: row.confirmed_at ?? null,
            };
          }
        }
        setLoginStats(map);
      }
      if (!cancelled) setLoginStatsLoading(false);
    };
    load();
    return () => { cancelled = true; };
  }, [isAdmin, currentUser.role]);

  const formatRelative = (iso: string | null): string => {
    if (!iso) return 'Never';
    const then = new Date(iso).getTime();
    const diffMs = Date.now() - then;
    const m = Math.floor(diffMs / 60000);
    if (m < 1) return 'just now';
    if (m < 60) return `${m}m ago`;
    const h = Math.floor(m / 60);
    if (h < 24) return `${h}h ago`;
    const d = Math.floor(h / 24);
    if (d < 30) return `${d}d ago`;
    const mo = Math.floor(d / 30);
    return `${mo}mo ago`;
  };

  const loginStatusFor = (email: string): { label: string; tone: 'active' | 'dormant' | 'never' | 'unconfirmed'; lastIso: string | null } => {
    const stats = loginStats[email.toLowerCase()];
    if (!stats) return { label: 'Never', tone: 'never', lastIso: null };
    if (!stats.confirmedAt) return { label: 'Unconfirmed', tone: 'unconfirmed', lastIso: stats.lastSignInAt };
    if (!stats.lastSignInAt) return { label: 'Never', tone: 'never', lastIso: null };
    const ageDays = (Date.now() - new Date(stats.lastSignInAt).getTime()) / 86400000;
    if (ageDays > 30) return { label: 'Dormant', tone: 'dormant', lastIso: stats.lastSignInAt };
    return { label: 'Active', tone: 'active', lastIso: stats.lastSignInAt };
  };


  const formatFullTimestamp = (iso: string | null) =>
    iso ? new Date(iso).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }) : 'Never signed in';

  // Add User form state
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newOrg, setNewOrg] = useState('');
  const [newRole, setNewRole] = useState<UserRole>(LOWEST_ROLE);
  const [newCategory, setNewCategory] = useState<UserCategory>('Syndicate');

  // Edit User state
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [revoking, setRevoking] = useState(false);
  const [loginProfiles, setLoginProfiles] = useState<Record<string, LoginProfile>>({});
  const [usersReloadKey, setUsersReloadKey] = useState(0);
  const [approving, setApproving] = useState(false);
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editOrg, setEditOrg] = useState('');
  const [editRole, setEditRole] = useState<UserRole>(LOWEST_ROLE);
  const [editCategory, setEditCategory] = useState<UserCategory>('Syndicate');

  // Create List form state
  const [listName, setListName] = useState('');
  const [selectedMembers, setSelectedMembers] = useState<string[]>([]);
  const [memberFilter, setMemberFilter] = useState<'all' | 'vendors' | 'syndicate'>('all');

  // Edit list state
  const [editListName, setEditListName] = useState('');
  const [editMembers, setEditMembers] = useState<string[]>([]);

  const handleCreateUser = (keepOpen = false) => {
    if (!newName || !newEmail || !newOrg) {
      toast({ title: 'Error', description: 'Please fill in all required fields', variant: 'destructive' });
      return;
    }
    addUser({ name: newName, email: newEmail, phone: newPhone, role: newRole, organization: newOrg, organizationType: organizationType(newCategory), category: newCategory });
    toast({ title: keepOpen ? 'Profile Saved' : 'User Created', description: `${newName} added to the Address Book (top of the list).` });
    setJustAddedEmail(newEmail.toLowerCase());
    setTimeout(() => setJustAddedEmail(null), 3500);
    if (keepOpen) return;
    setShowAddUser(false);
    setNewName(''); setNewEmail(''); setNewPhone(''); setNewOrg('');
    setTimeout(() => window.scrollTo({ top: 0, behavior: 'smooth' }), 0);
  };

  const openEditUser = (u: User) => {
    setEditingUser(u);
    setEditName(u.name);
    setEditEmail(u.email);
    setEditPhone(u.phone || '');
    setEditOrg(u.organization);
    const login = loginProfiles[u.email.toLowerCase()];
    setEditRole(login ? assignableRole(login.status === 'approved' ? login.role : LOWEST_ROLE) : assignableRole(u.role));
    setEditCategory(u.category || 'Syndicate');
  };

  const editingLogin = editingUser ? loginProfiles[editingUser.email.toLowerCase()] : undefined;
  const mayChangeRole = !editingLogin || (isMaster && editingLogin.user_id !== authUser?.id && editingLogin.role !== 'master_admin');

  const handleSaveEditUser = async () => {
    if (!editingUser) return;
    if (!editName || !editEmail || !editOrg) {
      toast({ title: 'Error', description: 'Please fill in all required fields', variant: 'destructive' });
      return;
    }
    if (editingLogin?.status === 'approved' && mayChangeRole && editRole !== editingLogin.role) {
      setApproving(true);
      try {
        await setUserRole(editingLogin.user_id, assignableRole(editRole));
      } catch (e) {
        return toast({ title: 'Role not changed', description: (e as Error).message, variant: 'destructive' });
      } finally {
        setApproving(false);
      }
    }
    updateUser(editingUser.id, {
      name: editName, email: editEmail, phone: editPhone, organization: editOrg,
      organizationType: editCategory === editingUser.category ? editingUser.organizationType : organizationType(editCategory),
      // A login's role is set only through approval or the role change above.
      ...(mayChangeRole && editingLogin?.status !== 'pending' ? { role: editRole } : {}), category: editCategory,
    });
    toast({ title: 'User Updated', description: `${editName} has been saved` });
    setEditingUser(null);
    setUsersReloadKey(k => k + 1);
  };

  const handleDeleteUser = (u: User) => {
    deleteUser(u.id);
    toast({ title: 'User Deleted', description: `${u.name} has been removed` });
  };

  const handleRevokeAccess = async (u: User) => {
    if (!confirm(`Revoke login access for ${u.email}? They will move back to Pending Approvals.`)) return;
    setRevoking(true);
    const entry = loginProfiles[u.email.toLowerCase()];
    try {
      if (!entry) throw new Error('No login account for this email.');
      await removeAccess(entry.user_id);
      toast({ title: 'Access revoked', description: `${u.email} moved back to Pending Approvals.` });
    } catch (e) {
      toast({ title: 'Failed', description: (e as Error).message, variant: 'destructive' });
    }
    setRevoking(false);
    setUsersReloadKey(k => k + 1);
  };

  const loadLoginProfiles = async () => {
    const [{ data }, { data: roleRows }] = await Promise.all([
      supabase.from('profiles').select('user_id, email, status'),
      supabase.from('user_roles').select('user_id, role'),
    ]);
    const map: Record<string, LoginProfile> = {};
    (data ?? []).forEach(p => {
      map[p.email.toLowerCase()] = { user_id: p.user_id, status: p.status, role: primaryRole((roleRows ?? []).filter(r => r.user_id === p.user_id).map(r => r.role)) };
    });
    setLoginProfiles(map);
  };

  const canManageUsers = isAdmin || currentUser.role === 'master_admin';

  useEffect(() => {
    if (canManageUsers) loadLoginProfiles();
  }, [usersReloadKey, canManageUsers]);

  // All hooks above this line: React requires the same hook order on every render.
  if (!canManageUsers) {
    return (
      <div className="flex items-center justify-center h-64">
        <Card><CardContent className="p-6 text-center">
          <p className="text-muted-foreground">Access restricted to administrators</p>
        </CardContent></Card>
      </div>
    );
  }


  const setRegistrationStatus = async (u: User, status: 'approved' | 'rejected') => {
    const entry = loginProfiles[u.email.toLowerCase()];
    if (!entry) return toast({ title: 'Not found', description: 'No registration for this email.', variant: 'destructive' });
    setApproving(true);
    try {
      if (status === 'approved') {
        await approveUser(entry.user_id, assignableRole(editRole));
        updateUser(u.id, { role: editRole });
      } else await removeAccess(entry.user_id);
      toast({ title: status === 'approved' ? 'User approved' : 'Registration rejected', description: u.email });
    } catch (e) {
      toast({ title: 'Failed', description: (e as Error).message, variant: 'destructive' });
    }
    setApproving(false);
    setUsersReloadKey(k => k + 1);
  };

  const handleSaveList = () => {
    if (!listName) {
      toast({ title: 'Error', description: 'Please enter a list name', variant: 'destructive' });
      return;
    }
    const vendorIds = selectedMembers.filter(id => users.find(u => u.id === id)?.organizationType === 'vendor');
    addDistributionList({ name: listName, memberIds: selectedMembers, vendorIds, createdBy: currentUser.id });
    toast({ title: 'List Created', description: `${listName} has been created` });
    setShowCreateList(false);
    setListName(''); setSelectedMembers([]);
  };

  const handleUpdateList = () => {
    if (!editingList) return;
    const vendorIds = editMembers.filter(id => users.find(u => u.id === id)?.organizationType === 'vendor');
    updateDistributionList(editingList.id, { name: editListName, memberIds: editMembers, vendorIds });
    toast({ title: 'List Updated', description: `${editListName} has been saved` });
    setEditingList(null);
  };

  const handleDeleteList = (dl: DistributionList) => {
    deleteDistributionList(dl.id);
    toast({ title: 'List Deleted', description: `${dl.name} has been removed` });
  };

  const openEditList = (dl: DistributionList) => {
    setEditingList(dl);
    setEditListName(dl.name);
    setEditMembers([...dl.memberIds]);
  };

  const toggleMember = (id: string, list: string[], setList: (v: string[]) => void) => {
    setList(list.includes(id) ? list.filter(x => x !== id) : [...list, id]);
  };

  const filteredUsersForList = users.filter(u => {
    if (memberFilter === 'vendors') return u.organizationType === 'vendor';
    if (memberFilter === 'syndicate') return u.organizationType === 'bank';
    return true;
  });

  const allVendors = users.filter(u => u.organizationType === 'vendor');
  const allVendorIds = allVendors.map(u => u.id);
  const allSelected = allVendorIds.every(id => selectedMembers.includes(id));

  const formatDate = (d?: Date) => d ? new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';

  const creatorName = (id: string) => {
    if (id === 'System') return 'System';
    return users.find(u => u.id === id)?.name || 'Unknown';
  };

  // Compute authorised deals per user:
  // - bank users: deals where their org is creator or a bookrunner
  // - all users: deals where they are a recipient on any sent message
  const norm = (s?: string | null) => (s ?? '').trim().toLowerCase();
  const dealsForUser = (u: User) => {
    const ids = new Set<string>();
    const org = norm(u.organization);
    if (u.organizationType === 'bank' && org) {
      for (const d of deals) {
        if (norm(d.createdByOrg) === org || (d.bookrunners ?? []).some(b => norm(b.name) === org)) {
          ids.add(d.id);
        }
      }
    }
    for (const m of messages) {
      if ((m.recipients ?? []).includes(u.id)) {
        for (const did of (m.dealIds ?? [])) ids.add(did);
      }
    }
    return deals.filter(d => ids.has(d.id));
  };

  // Split a user's authorised deals into active (manage/edit) and passive (read-only).
  // Active: the user's org created the deal, or is listed as an "active" bookrunner.
  // Passive: everything else they have access to (passive bookrunner, or recipient-only).
  const splitDealsForUser = (u: User) => {
    const all = dealsForUser(u);
    const org = norm(u.organization);
    const active: typeof all = [];
    const passive: typeof all = [];
    for (const d of all) {
      const br = (d.bookrunners ?? []).find(b => norm(b.name) === org);
      const isActive =
        (u.organizationType === 'bank' && !!org && norm(d.createdByOrg) === org) ||
        (br && br.role === 'active');
      if (isActive) active.push(d);
      else passive.push(d);
    }
    return { active, passive };
  };

  // Editing a distribution list view
  if (editingList) {
    return (
      <div className="space-y-6">
        <button onClick={() => setEditingList(null)} className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors">
          <ArrowLeft className="h-4 w-4" /> Back to Lists
        </button>
        <Card className="border-border">
          <CardContent className="p-6 space-y-6">
            <div>
              <Label className="text-xs uppercase tracking-wider text-muted-foreground">Distribution List Name</Label>
              <Input value={editListName} onChange={e => setEditListName(e.target.value)} className="mt-2 bg-background border-border" />
            </div>
            <div>
              <Label className="text-xs uppercase tracking-wider text-muted-foreground">Members ({editMembers.length})</Label>
              <div className="mt-3 space-y-1">
                {users.map(u => (
                  <div key={u.id} className={`flex items-center justify-between p-3 rounded-md border border-border ${editMembers.includes(u.id) ? 'bg-primary/10 border-primary/30' : 'bg-card'}`}>
                    <div>
                      <div className="font-medium text-sm">{u.name}</div>
                      <div className="text-xs text-muted-foreground">{u.email}</div>
                      <div className="text-xs text-muted-foreground">{u.organization} · {u.category?.toLowerCase() || u.role.replace('_', ' ')}</div>
                    </div>
                    <Checkbox checked={editMembers.includes(u.id)} onCheckedChange={() => toggleMember(u.id, editMembers, setEditMembers)} />
                  </div>
                ))}
              </div>
            </div>
            <div className="flex justify-end gap-3 pt-4">
              <Button variant="outline" onClick={() => setEditingList(null)}>Cancel</Button>
              <Button onClick={handleUpdateList}>Save Changes</Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">{UM_LABELS.pageTitle}</h1>
          <p className="text-muted-foreground text-sm">Manage users, roles, and distribution lists.</p>
        </div>
        <div className="flex gap-3">
          <Button variant="outline" onClick={() => { setShowAddUser(true); setActiveTab('users'); setTimeout(() => window.scrollTo({ top: 0, behavior: 'smooth' }), 0); }}>
            <UserPlus className="h-4 w-4 mr-2" /> Add User
          </Button>
          <Button onClick={() => { setShowCreateList(true); setActiveTab('lists'); }}>
            <ListPlus className="h-4 w-4 mr-2" /> Create List
          </Button>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="bg-transparent border-b border-border rounded-none w-full justify-start gap-6 h-auto pb-0">
          <TabsTrigger value="users" className="data-[state=active]:border-b-2 data-[state=active]:border-primary data-[state=active]:text-primary rounded-none pb-2 bg-transparent data-[state=active]:bg-transparent data-[state=active]:shadow-none">
            <Users className="h-4 w-4 mr-2" /> Users
          </TabsTrigger>
          <TabsTrigger value="lists" className="data-[state=active]:border-b-2 data-[state=active]:border-primary data-[state=active]:text-primary rounded-none pb-2 bg-transparent data-[state=active]:bg-transparent data-[state=active]:shadow-none">
            <ListTree className="h-4 w-4 mr-2" /> Distribution Lists
          </TabsTrigger>
          <TabsTrigger value="guests" className="data-[state=active]:border-b-2 data-[state=active]:border-primary data-[state=active]:text-primary rounded-none pb-2 bg-transparent data-[state=active]:bg-transparent data-[state=active]:shadow-none">
            <KeyRound className="h-4 w-4 mr-2" /> Guests
          </TabsTrigger>
        </TabsList>

        {/* Distribution Lists Tab */}
        <TabsContent value="lists" className="mt-6">
          {showCreateList ? (
            <Card className="border-border max-w-2xl">
              <CardContent className="p-6 space-y-5">
                <h2 className="text-lg font-semibold">Create New Distribution List</h2>
                <div>
                  <Label className="text-xs uppercase tracking-wider text-muted-foreground">List Name</Label>
                  <Input value={listName} onChange={e => setListName(e.target.value)} placeholder="e.g. Tier 1 European Accounts" className="mt-2 bg-background border-border" />
                </div>
                <div>
                  <Tabs value={memberFilter} onValueChange={v => setMemberFilter(v as any)}>
                    <TabsList className="bg-card border border-border">
                      <TabsTrigger value="all">All</TabsTrigger>
                      <TabsTrigger value="vendors">Vendors</TabsTrigger>
                      <TabsTrigger value="syndicate">Syndicate Users</TabsTrigger>
                    </TabsList>
                  </Tabs>
                  <div className="mt-3 space-y-1">
                    {memberFilter === 'vendors' && (
                      <div className="flex items-center justify-between p-3 rounded-md border border-border bg-card font-medium text-sm">
                        Select All Vendors
                        <Checkbox
                          checked={allSelected}
                          onCheckedChange={() => {
                            if (allSelected) setSelectedMembers(selectedMembers.filter(id => !allVendorIds.includes(id)));
                            else setSelectedMembers([...new Set([...selectedMembers, ...allVendorIds])]);
                          }}
                        />
                      </div>
                    )}
                    {filteredUsersForList.map(u => (
                      <div key={u.id} className="flex items-center justify-between p-3 rounded-md border border-border bg-card text-sm">
                        <span>{u.organization || u.name}</span>
                        <Checkbox checked={selectedMembers.includes(u.id)} onCheckedChange={() => toggleMember(u.id, selectedMembers, setSelectedMembers)} />
                      </div>
                    ))}
                  </div>
                </div>
                <div className="flex justify-end gap-3 pt-2">
                  <Button variant="outline" onClick={() => { setShowCreateList(false); setListName(''); setSelectedMembers([]); }}>Cancel</Button>
                  <Button onClick={handleSaveList}>Save List</Button>
                </div>
              </CardContent>
            </Card>
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="border-border">
                  <TableHead className="text-xs uppercase tracking-wider text-muted-foreground">Distribution List Name</TableHead>
                  <TableHead className="text-xs uppercase tracking-wider text-muted-foreground">Last Used</TableHead>
                  <TableHead className="text-xs uppercase tracking-wider text-muted-foreground text-center">Total Users</TableHead>
                  <TableHead className="text-xs uppercase tracking-wider text-muted-foreground text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {distributionLists.map(dl => (
                  <TableRow key={dl.id} className="border-border">
                    <TableCell className="font-medium">{dl.name}</TableCell>
                    <TableCell className="text-timestamp">{formatDate(dl.lastUsed)}</TableCell>
                    <TableCell className="text-center">
                      <Badge variant="outline" className="px-3">{dl.memberIds.length}</Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-2">
                        <Button variant="ghost" size="icon" onClick={() => openEditList(dl)}><Pencil className="h-4 w-4" /></Button>
                        <Button variant="ghost" size="icon" onClick={() => handleDeleteList(dl)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </TabsContent>

        {/* Users Tab */}
        <TabsContent value="users" className="mt-6">
          {!showAddUser && isMaster && (
            <div className="mb-8">
              <ApprovedUsersSection
                reloadKey={usersReloadKey}
                onOpenProfile={(email, name, organization) => {
                  const u = users.find(x => x.email.toLowerCase() === email.toLowerCase());
                  if (u) {
                    openEditUser(u);
                    if (!u.organization && organization) setEditOrg(organization);
                  }
                  else {
                    // No Address Book record yet — open a blank "Profile" template pre-filled with the email
                    setNewName(name || '');
                    setNewEmail(email);
                    setNewPhone('');
                    setNewOrg(organization || '');
                    setNewRole(LOWEST_ROLE);
                    setNewCategory('Syndicate');
                    setShowAddUser(true);
                    toast({ title: 'No Address Book entry', description: `Complete the blank profile below to add ${email}.` });
                    setTimeout(() => window.scrollTo({ top: 0, behavior: 'smooth' }), 0);
                  }
                }}
              />
            </div>
          )}
          {showAddUser ? (
            <Card className="border-border max-w-2xl">
              <CardContent className="p-6 space-y-5">
                <h2 className="text-lg font-semibold">Profile</h2>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label className="text-xs uppercase tracking-wider text-muted-foreground">Full Name</Label>
                    <Input value={newName} onChange={e => setNewName(e.target.value)} placeholder="Enter full name" className="mt-2 bg-background border-border" />
                  </div>
                  <div>
                    <Label className="text-xs uppercase tracking-wider text-muted-foreground">Work Email</Label>
                    <Input value={newEmail} onChange={e => setNewEmail(e.target.value)} placeholder="Enter work email" className="mt-2 bg-background border-border" />
                  </div>
                  <div>
                    <Label className="text-xs uppercase tracking-wider text-muted-foreground">Phone Number</Label>
                    <Input value={newPhone} onChange={e => setNewPhone(e.target.value)} placeholder="Enter phone number" className="mt-2 bg-background border-border" />
                  </div>
                  <div>
                    <Label className="text-xs uppercase tracking-wider text-muted-foreground">Organization</Label>
                    <Input value={newOrg} onChange={e => setNewOrg(e.target.value)} placeholder="Enter organization" className="mt-2 bg-background border-border" />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label className="text-xs uppercase tracking-wider text-muted-foreground">User Role</Label>
                    <Select value={newRole} onValueChange={v => setNewRole(v as UserRole)}>
                      <SelectTrigger className="mt-2 bg-background border-border"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {roleItems}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label className="text-xs uppercase tracking-wider text-muted-foreground">Category</Label>
                    <Select value={newCategory} onValueChange={v => setNewCategory(v as UserCategory)}>
                      <SelectTrigger className="mt-2 bg-background border-border"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {categoryOptions.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="flex justify-end gap-3 pt-2">
                  <Button variant="outline" onClick={() => setShowAddUser(false)}>Cancel</Button>
                  <Button variant="outline" onClick={() => handleCreateUser(true)}>Save</Button>
                  <Button onClick={() => handleCreateUser()}>Create User</Button>
                </div>
              </CardContent>
            </Card>
          ) : (
            <>
            <Table>
              <TableBody>
                {[...users].sort((a, b) => {
                  const na = (a.name || '').toLowerCase();
                  const nb = (b.name || '').toLowerCase();
                  return na.localeCompare(nb);
                }).map(u => {
                  const isJustAdded = justAddedEmail && u.email.toLowerCase() === justAddedEmail;
                  return (
                  <TableRow key={u.id} className={`border-border ${isJustAdded ? 'bg-primary/10 animate-pulse' : ''}`}>
                    <TableCell>
                      <div className="font-medium">{u.name}</div>
                      <div className="text-xs text-muted-foreground">{u.email}</div>
                      {u.phone && <div className="text-xs text-muted-foreground">{u.phone}</div>}
                    </TableCell>
                    <TableCell className="text-center">
                       <div className="flex justify-center">
                         <Button variant="ghost" size="icon" onClick={() => openEditUser(u)}><Pencil className="h-4 w-4" /></Button>
                       </div>
                    </TableCell>
                    <TableCell>{u.organization}</TableCell>
                    <TableCell>
                      <RoleBadge role={u.role} />
                    </TableCell>
                  </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            </>
          )}
        </TabsContent>
        <TabsContent value="guests" className="mt-6">
          <GuestsTab />
        </TabsContent>
      </Tabs>

      {/* Edit User Dialog */}
      <Dialog open={!!editingUser} onOpenChange={(o) => !o && setEditingUser(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] p-0 overflow-hidden flex flex-col">
          <DialogHeader className="px-6 pt-6 pb-2">
            <DialogTitle>Profile</DialogTitle>
          </DialogHeader>
          {editingUser && (
            <div className="flex-1 overflow-y-auto px-6 pb-2 space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label className="text-xs uppercase tracking-wider text-muted-foreground">Full Name</Label>
                  <Input value={editName} onChange={e => setEditName(e.target.value)} className="mt-2 bg-background border-border" />
                </div>
                <div>
                  <Label className="text-xs uppercase tracking-wider text-muted-foreground">Work Email</Label>
                  <Input value={editEmail} onChange={e => setEditEmail(e.target.value)} className="mt-2 bg-background border-border" />
                </div>
                <div>
                  <Label className="text-xs uppercase tracking-wider text-muted-foreground">Phone Number</Label>
                  <Input value={editPhone} onChange={e => setEditPhone(e.target.value)} className="mt-2 bg-background border-border" />
                </div>
                <div>
                  <Label className="text-xs uppercase tracking-wider text-muted-foreground">Organization</Label>
                  <Input value={editOrg} onChange={e => setEditOrg(e.target.value)} className="mt-2 bg-background border-border" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label className="text-xs uppercase tracking-wider text-muted-foreground">User Role</Label>
                  {!mayChangeRole ? <div className="mt-3"><RoleBadge role={editingLogin?.role ?? editingUser.role} /></div> : <Select value={editRole} onValueChange={v => setEditRole(v as UserRole)}>
                    <SelectTrigger aria-label="User Role" className="mt-2 bg-background border-border"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {roleItems}
                    </SelectContent>
                  </Select>}
                </div>
                <div>
                  <Label className="text-xs uppercase tracking-wider text-muted-foreground">Category</Label>
                  <Select value={editCategory} onValueChange={v => setEditCategory(v as UserCategory)}>
                    <SelectTrigger className="mt-2 bg-background border-border"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {categoryOptions.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-0 border border-border rounded-md overflow-hidden">
                {(() => {
                  const status = loginStatusFor(editingUser.email);
                  const dotClass =
                    status.tone === 'active' ? 'bg-green-500' :
                    status.tone === 'dormant' ? 'bg-amber-500' :
                    status.tone === 'unconfirmed' ? 'bg-blue-500' :
                    'bg-muted-foreground/40';
                  return (
                    <div className="px-3 py-3 border-r border-border">
                      <div className="text-xs uppercase tracking-wider text-muted-foreground flex items-center gap-1.5 mb-2">
                        <Activity className="h-3 w-3" /> Login Activity
                      </div>
                      <div className="flex items-center gap-2">
                        <span className={`h-2.5 w-2.5 rounded-full ${dotClass}`} />
                        <span className="text-sm font-medium">{status.label}</span>
                      </div>
                      <div className="text-xs text-muted-foreground mt-1" title={formatFullTimestamp(status.lastIso)}>
                        {loginStatsLoading ? '…' : `Last: ${formatRelative(status.lastIso)}`}
                      </div>
                    </div>
                  );
                })()}
                <div className="px-3 py-3">
                  <div className="text-xs uppercase tracking-wider text-muted-foreground mb-2">Created Details</div>
                  <div className="text-sm font-medium">{formatDate(editingUser.createdAt)}</div>
                  <div className="text-xs text-muted-foreground mt-1">by {creatorName(editingUser.createdBy || 'System')}</div>
                </div>
              </div>
              {/* Authorised deals for this user */}
              {(() => {
                const userDeals = dealsForUser(editingUser);
                const { active: activeDeals, passive: passiveDeals } = splitDealsForUser(editingUser);
                return (
                  <div className="border border-border rounded-md">
                    <div className="p-3 border-b border-border">
                      <div className="text-xs uppercase tracking-wider text-muted-foreground">Authorised Deals</div>
                      <div className="text-sm font-medium">{editingUser.name} · {userDeals.length} deal{userDeals.length === 1 ? '' : 's'}</div>
                      <div className="text-[11px] text-muted-foreground mt-1">
                        {activeDeals.length} active (manage/edit) · {passiveDeals.length} passive (read-only)
                      </div>
                    </div>
                    <div className="max-h-48 overflow-y-auto">
                      {[
                        { label: 'Active — manage & edit', list: activeDeals, tone: 'default' as const, labelClass: 'font-bold text-green-500' },
                        { label: 'Passive — read only', list: passiveDeals, tone: 'outline' as const, labelClass: 'font-bold text-foreground' },
                      ].map(section => (
                        <div key={section.label}>
                          <div className="px-3 py-2 bg-muted/40 border-b border-border flex items-center justify-between">
                            <span className={`text-[11px] uppercase tracking-wider ${section.labelClass}`}>{section.label}</span>
                            <Badge variant={section.tone} className="text-[10px]">{section.list.length}</Badge>
                          </div>
                          {section.list.length === 0 ? (
                            <div className="px-3 py-2 text-xs text-muted-foreground">None</div>
                          ) : (
                            <div className="divide-y divide-border">
                              {section.list.map(d => (
                                <div key={d.id} className="p-3 text-sm">
                                  <div className="font-medium">{d.issuerName}</div>
                                  <div className="text-xs text-muted-foreground">
                                    {d.currency} {d.size} · {d.tenor} · {d.coupon}
                                  </div>
                                  <div className="flex items-center gap-2 mt-1">
                                    <Badge variant="outline" className="text-[10px]">{d.stage}</Badge>
                                    {d.createdByOrg && (
                                      <span className="text-[11px] text-muted-foreground">Created by {d.createdByOrg}</span>
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}
              {/* Deal Chats this user is invited into */}
              <div className="border border-border rounded-md">
                <div className="px-3 py-2 border-b border-border flex items-center gap-2">
                  <MessageSquare className="h-3.5 w-3.5 text-accent" />
                  <span className="text-xs uppercase tracking-wider text-muted-foreground">Deal Chats — invited</span>
                  <Badge variant="outline" className="ml-auto text-[10px]">
                    {chatChannels.filter(c => (c.participantIds ?? []).includes(editingUser.id)).length}
                  </Badge>
                </div>
                <div className="max-h-32 overflow-y-auto divide-y divide-border">
                  {(() => {
                    const myChannels = chatChannels.filter(c => (c.participantIds ?? []).includes(editingUser.id));
                    if (myChannels.length === 0) {
                      return <div className="px-3 py-3 text-xs text-muted-foreground">This user is not a participant in any New Issue chat.</div>;
                    }
                    return myChannels.map(ch => {
                      const d = deals.find(x => x.id === ch.dealId);
                      return (
                        <div key={ch.id} className="px-3 py-2 text-sm flex items-center gap-2">
                          <div className="flex-1 min-w-0">
                            <div className="font-medium truncate">{d ? d.issuerName : ch.label}</div>
                            <div className="text-[11px] text-muted-foreground truncate">
                              {d ? `${d.currency} ${d.size} · ${d.tenor}` : ch.label}
                            </div>
                          </div>
                          {d && <Badge variant="outline" className="text-[10px]">{d.stage}</Badge>}
                        </div>
                      );
                    });
                  })()}
                </div>
                <div className="px-3 py-2 border-t border-border text-[11px] text-muted-foreground">
                  Per-deal chat membership. Global User Role above is independent.
                </div>
              </div>
              <div className="flex items-center justify-between px-0 pb-2 pt-2 gap-3">
                <Button
                  variant="ghost"
                  size="icon"
                  title="Delete user"
                  disabled={editingUser.id === currentUser.id}
                  onClick={() => { const u = editingUser; setEditingUser(null); handleDeleteUser(u); }}
                >
                  <Trash2 className="h-4 w-4 text-destructive" />
                </Button>
                <div className="flex gap-2">
                  {isMaster && editingLogin?.status === 'pending' && (
                    <>
                      <Button
                        variant="outline"
                        className="border-orange-500 text-orange-400 hover:bg-orange-500/10"
                        disabled={approving}
                        onClick={() => setRegistrationStatus(editingUser, 'rejected')}
                      >
                        Reject
                      </Button>
                      <Button
                        disabled={approving}
                        onClick={() => setRegistrationStatus(editingUser, 'approved')}
                      >
                        Approve
                      </Button>
                    </>
                  )}
                  {isMaster && editingLogin?.status === 'approved' && (
                    <Button
                      variant="outline"
                      disabled={revoking || editingLogin.user_id === authUser?.id}
                      onClick={() => handleRevokeAccess(editingUser)}
                    >
                      Revoke access
                    </Button>
                  )}
                  <Button variant="outline" onClick={() => setEditingUser(null)}>Cancel</Button>
                  <Button disabled={approving} onClick={handleSaveEditUser}>Save Changes</Button>
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
