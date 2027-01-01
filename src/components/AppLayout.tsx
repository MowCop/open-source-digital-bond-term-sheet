import { Link, useLocation, useNavigate } from 'react-router-dom';
import { FileText, Bell as BellIcon, Shield, ClipboardList, Bell, ChevronDown, User, Users, PenSquare, Inbox, LogOut, Settings, Menu, Sparkles, Bot, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { useState } from 'react';
import { useApp, resetDemoData } from '@/context/AppContext';
import CopilotFocusHost from '@/components/CopilotFocusHost';
import CopilotGeneral from '@/components/CopilotGeneral';
import CopilotLauncher from '@/components/CopilotLauncher';
import DealCheckerIndicator from '@/components/DealCheckerIndicator';
import { useCopilotFocus } from '@/lib/copilot/focus';
import ReminderWatcher from '@/components/ReminderWatcher';
import { useAuth } from '@/context/AuthContext';
import { Badge } from '@/components/ui/badge';
import { RoleBadge } from '@/components/RoleBadge';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Button } from '@/components/ui/button';
import { Sheet, SheetClose, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import GlobalSearch from '@/components/GlobalSearch';
import AgentBrowserTools from '@/components/AgentBrowserTools';

const navItems: { path: string; label: string; icon: typeof Settings; adminOnly?: boolean; masterOnly?: boolean }[] = [
  { path: '/messages', label: 'My New Issues', icon: BellIcon },
  { path: '/deals', label: 'Digital Term Sheet', icon: FileText },
  // My Deal Chats hidden from the menu (page still reachable at /inbox).
  { path: '/settings', label: 'Settings', icon: Sparkles },
  
];

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [navOpen, setNavOpenState] = useState(() => localStorage.getItem('ddr-nav-open') !== '0');
  const setNavOpen = (v: boolean) => { localStorage.setItem('ddr-nav-open', v ? '1' : '0'); setNavOpenState(v); };
  const location = useLocation();
  const copilotFocus = useCopilotFocus();
  const copilotFocusLabel = ((location.pathname === '/messages' && copilotFocus?.kind === 'update') || (location.pathname === '/deals' && copilotFocus?.kind === 'deal') ? copilotFocus.label : '') || navItems.find(n => location.pathname.startsWith(n.path))?.label || 'General';
  const navigate = useNavigate();
  const { currentUser, setCurrentUser, users, notifications, markNotificationRead } = useApp();
  const { signOut, guest, profileName, isAdmin, isMaster } = useAuth();
  const myUnread = notifications.filter(n => !n.read && n.userId === currentUser.id);
  const unreadCount = myUnread.length;
  const hasChatInvite = myUnread.some(n => n.type === 'chat_invite');

  const handleBellClick = () => {
    // Going to My Deal Chats — mark chat-invite notifications as read.
    myUnread.filter(n => n.type === 'chat_invite').forEach(n => markNotificationRead(n.id));
    navigate('/inbox');
  };

  // Guests get a heavily restricted nav
  const visibleNav = guest
    ? navItems.filter(n => n.path === '/messages' || n.path === '/inbox')
    : navItems;

  return (
    <div className="flex h-screen overflow-hidden">
      <AgentBrowserTools />
      {/* Sidebar */}
      {!navOpen && <Button size="icon" variant="ghost" aria-label="Open main menu" title="Open main menu" onClick={() => setNavOpen(true)} className="hidden md:inline-flex fixed top-1.5 left-1.5 z-50 h-9 w-9"><PanelLeftOpen className="h-5 w-5" /></Button>}
      <aside className={`${navOpen ? 'md:flex' : ''} hidden w-60 bg-sidebar text-sidebar-foreground flex-col shrink-0 relative`}>
        <Button size="icon" variant="ghost" aria-label="Close main menu" title="Close main menu" onClick={() => setNavOpen(false)} className="absolute top-8 right-2 -translate-y-1/2 h-8 w-8 text-sidebar-foreground hover:bg-sidebar-accent"><PanelLeftClose className="h-4 w-4" /></Button>
        <div className="flex h-16 shrink-0 items-center border-b border-border px-4">
          <div className="flex items-center gap-2">
            <div className="flex items-center justify-center w-8 h-8 bg-emerald-500 rounded-sm shrink-0">
              <div className="w-3.5 h-3.5 bg-sidebar rotate-45" />
            </div>
            <div className="flex items-baseline gap-1.5">
              <span className="text-lg font-bold tracking-tight text-slate-100">Issue</span>
              <span className="text-lg font-normal tracking-tight text-slate-400">Port</span>
            </div>
          </div>
        </div>
        <nav className={`flex-1 p-2 space-y-1 ${location.pathname === '/messages' ? 'pt-6' : ''}`}>

          {visibleNav.map(item => {
            const isActive = location.pathname === item.path || (item.path === '/settings' && ['/bond-console','/audit-log','/master-admin','/admin'].includes(location.pathname));
            const Icon = item.icon;
            const visible = item.masterOnly ? isMaster : item.adminOnly ? isAdmin : true;
            if (!visible) return null;
            return (
              <Link key={item.path} to={item.path}
                className={`flex items-center gap-3 px-3 py-2 rounded-md text-sm text-white text-glow transition-colors ${isActive ? 'bg-sidebar-accent font-bold' : 'hover:bg-sidebar-accent/50'}`}>
                <Icon className="h-4 w-4" />
                {item.label}
              </Link>
            );
          })}
        </nav>
        {/* User switcher */}
        <div className="p-3 border-t border-sidebar-border">
          {guest ? (
            <div className="text-xs">
              <div className="font-medium">{guest.name || guest.email}</div>
              <div className="text-sidebar-foreground/60">Guest · read-only</div>
              <Button variant="ghost" size="sm" onClick={signOut} className="w-full mt-2 justify-start h-7 text-xs">
                <LogOut className="h-3 w-3 mr-2" /> Log out
              </Button>
            </div>
          ) : (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" className="w-full justify-between text-sidebar-foreground hover:bg-sidebar-accent text-xs h-auto py-2">
                <div className="text-left">
                  <RoleBadge role={currentUser.role} className="text-[10px] px-1.5 py-0" />

                </div>
                <ChevronDown className="h-3 w-3" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-56">
              <DropdownMenuItem disabled>
                <div>
                  <div className="font-medium">{profileName || currentUser.name}</div>
                  <div className="text-xs text-muted-foreground">{currentUser.organization}</div>
                  <RoleBadge role={currentUser.role} className="mt-1 text-[10px] px-1.5 py-0" />
                </div>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={signOut}>
                <LogOut className="h-4 w-4 mr-2" /> Log out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          )}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => { if (confirm('Reset all demo data to seeded mock data? This will reload the page.')) resetDemoData(); }}
            className="w-full mt-2 text-xs text-sidebar-foreground/60 hover:bg-sidebar-accent justify-start h-7"
          >
            Reset demo data
          </Button>
        </div>
      </aside>
      {/* Main */}
      <div className="min-w-0 flex-1 flex flex-col overflow-hidden">
        <header aria-label="App toolbar" className={`relative z-40 min-h-16 md:h-16 border-b border-border grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto] items-center gap-2 px-2 sm:px-4 bg-sidebar shrink-0 ${navOpen ? '' : 'md:pl-12'}`}>
          <div className="flex min-w-0 items-center gap-2">
          <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="md:hidden h-9 w-9 shrink-0" aria-label="Open navigation menu">
                <Menu className="h-5 w-5" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-[min(86vw,20rem)] bg-sidebar text-sidebar-foreground border-sidebar-border p-0 flex flex-col gap-0">
              <SheetHeader className="border-b border-sidebar-border px-4 py-5 text-left">
                <SheetTitle className="flex items-center gap-2 text-sidebar-foreground">
                  <span className="flex items-center justify-center w-8 h-8 bg-emerald-500 rounded-sm shrink-0" aria-hidden="true">
                    <span className="w-3.5 h-3.5 bg-sidebar rotate-45" />
                  </span>
                  <span><strong>Issue</strong> <span className="text-sidebar-foreground/70 font-normal">Port</span></span>
                </SheetTitle>
              </SheetHeader>
              <nav className="flex-1 overflow-y-auto p-2 pt-4 space-y-1">
                {visibleNav.map(item => {
                  const isActive = location.pathname === item.path || (item.path === '/settings' && ['/bond-console','/audit-log','/master-admin','/admin'].includes(location.pathname));
                  const Icon = item.icon;
                  const visible = item.masterOnly ? isMaster : item.adminOnly ? isAdmin : true;
                  if (!visible) return null;
                  return (
                    <SheetClose asChild key={item.path}>
                      <Link
                        to={item.path}
                        className={`flex items-center gap-3 px-3 py-3 rounded-md text-sm text-sidebar-foreground transition-colors ${isActive ? 'bg-sidebar-accent font-bold' : 'hover:bg-sidebar-accent/50'}`}
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        {item.label}
                      </Link>
                    </SheetClose>
                  );
                })}
              </nav>
              <div className="p-3 border-t border-sidebar-border">
                <div className="mb-2 text-xs text-sidebar-foreground/70">
                  <div className="font-medium text-sidebar-foreground">{guest ? (guest.name || guest.email) : (profileName || currentUser.name)}</div>
                  <div>{guest ? 'Guest · read-only' : currentUser.organization}</div>
                </div>
                <Button variant="ghost" size="sm" onClick={signOut} className="w-full justify-start text-sidebar-foreground hover:bg-sidebar-accent">
                  <LogOut className="h-4 w-4 mr-2" /> Log out
                </Button>
              </div>
            </SheetContent>
          </Sheet>
            <GlobalSearch />
          </div>
          <div className="min-w-0 flex items-center justify-center gap-1 sm:gap-2">
            <button type="button" onClick={handleBellClick}
              className="relative inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md hover:bg-accent/50 transition-colors"
              title={hasChatInvite ? 'Pending chat invite — open My Deal Chats' : 'Notifications'} aria-label="Notifications">
              <Bell className={`h-5 w-5 ${hasChatInvite ? 'text-primary animate-pulse' : 'text-muted-foreground'}`} />
              {unreadCount > 0 && <Badge className="absolute top-1 right-1 h-4 w-4 p-0 flex items-center justify-center text-[10px] bg-destructive">{unreadCount}</Badge>}
            </button>
            <CopilotLauncher focus={copilotFocusLabel} align="center">
              <div id="copilot-slot" className="peer min-w-0 empty:hidden"><CopilotFocusHost /></div>
              {/* General mode whenever nothing is focused (slot empty). */}
              <div className="hidden peer-empty:block min-w-0"><CopilotGeneral /></div>
            </CopilotLauncher>
            <DealCheckerIndicator />
            <ReminderWatcher />
          </div>
          <div className="col-span-2 sm:col-span-1 flex min-w-0 items-center justify-end gap-1 sm:gap-2">
            <Button asChild variant="ghost" size="icon" className="h-11 w-11 shrink-0 text-muted-foreground">
              <Link to="/settings" aria-label="Personal Profile settings" title="Personal Profile settings"><User className="h-5 w-5" /></Link>
            </Button>
            <div id="deal-actions-slot" className="flex shrink-0 items-center gap-2 empty:hidden" />
          </div>
        </header>
        <main className="min-w-0 flex-1 overflow-auto p-3 sm:p-6">{children}</main>
      </div>
    </div>
  );
}
