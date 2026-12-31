import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { mountWorldClock } from '@/lib/worldClock';
import './worldClock.css';

export type AuthMode = 'login' | 'signup' | 'guest';

/** Someone sent here by a link into the app, or coming back from a sign-in provider, goes straight to the form. */
export function shouldOpenPanel(search: string, hash: string) {
  const query = new URLSearchParams(search);
  return query.has('next') || query.has('error') || new URLSearchParams(hash.replace(/^#/, '')).has('error');
}

export default function WorldClockFront({ onSelect, children }: { onSelect: (mode: AuthMode) => void; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(() => shouldOpenPanel(window.location.search, window.location.hash));
  useEffect(() => (root.current ? mountWorldClock(root.current) : undefined), []);
  const show = (mode: AuthMode) => { onSelect(mode); setOpen(true); };

  return (
    <div ref={root} className="wc">
      <canvas data-wc="map" className="wc-map" role="img" aria-label="World map showing where it is day and night now" />
      <div className="wc-veil" />
      <div data-wc="pins" className="wc-pins"><div data-wc="sun" className="wc-sun" /></div>
      <div data-wc="hours" className="wc-hours" role="slider" tabIndex={0} aria-label="Time of day, UTC" aria-valuemin={0} aria-valuemax={24} aria-valuenow={0} />
      <header>
        <div className="wc-logo">IssuePort</div>
        <nav aria-label="Account">
          <button type="button" onClick={() => show('guest')}>Guest</button>
          <button type="button" onClick={() => show('signup')}>Sign up</button>
          <button type="button" className="wc-go" onClick={() => show('login')}>Log in</button>
        </nav>
      </header>
      <footer>
        <h1>Digital Term Sheet workspace for new bond issues</h1>
        <div className="wc-clock"><span data-wc="utc" className="wc-utc" /><span data-wc="date" className="wc-date" /><span className="wc-credit">Imagery: NASA Earth Observatory</span></div>
      </footer>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="wc-panel max-w-md max-h-[92dvh] overflow-y-auto bg-card px-2 pb-4 pt-10">
          <DialogTitle className="sr-only">IssuePort account</DialogTitle>
          <DialogDescription className="sr-only">Log in, sign up or enter as a guest</DialogDescription>
          {children}
        </DialogContent>
      </Dialog>
    </div>
  );
}
