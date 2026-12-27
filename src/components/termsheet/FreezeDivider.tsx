import { useRef } from 'react';
import { frozenFromPosition } from '@/lib/trancheColumns';

/**
 * The freeze line: drag it, or use Left/Right when focused, to freeze or release added fields one column at a time.
 * While dragging only the preview moves; the count is set on release and Escape cancels.
 */
export default function FreezeDivider({ left, frozen, max, lastLabel, short, getScroller, onPreview, onCommit }: {
  left: number; frozen: number; max: number;
  /** Heading of the last frozen column. */
  lastLabel: string;
  /** Only as tall as the header, so an opened tranche below stays clickable. */
  short: boolean;
  getScroller: () => HTMLElement | null;
  onPreview: (count: number | null) => void; onCommit: (count: number) => void;
}) {
  const drag = useRef<{ id: number; from: number; at: number; startX: number; moved: boolean } | null>(null);
  const stop = () => { drag.current = null; onPreview(null); };
  return (
    <div className={`tranche-freeze ${short ? 'tranche-freeze-short' : ''}`} style={{ left }}>
      <div role="separator" tabIndex={0} aria-orientation="vertical" aria-label="Freeze line" aria-valuemin={0} aria-valuemax={max} aria-valuenow={frozen} aria-valuetext={`Frozen up to ${lastLabel}`}
        className="tranche-freeze-handle"
        onPointerDown={e => {
          if (e.button !== 0) return;
          e.preventDefault(); e.currentTarget.focus();
          e.currentTarget.setPointerCapture?.(e.pointerId);
          drag.current = { id: e.pointerId, from: frozen, at: frozen, startX: e.clientX, moved: false };
        }}
        onPointerMove={e => {
          const d = drag.current; const el = getScroller();
          if (!d || d.id !== e.pointerId || !el) return;
          if (!d.moved) {
            if (Math.abs(e.clientX - d.startX) < 3) return;
            d.moved = true; el.scrollLeft = 0; // the line crosses the fields in their saved order
          }
          const at = frozenFromPosition(e.clientX - el.getBoundingClientRect().left, max);
          if (at !== d.at) { d.at = at; onPreview(at); }
        }}
        onPointerUp={e => {
          const d = drag.current;
          if (!d || d.id !== e.pointerId) return;
          stop();
          if (d.at !== d.from) onCommit(d.at);
        }}
        onPointerCancel={stop}
        onKeyDown={e => {
          if (e.key === 'Escape' && drag.current) { e.preventDefault(); e.stopPropagation(); stop(); return; }
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
          e.preventDefault();
          if (drag.current) return;
          const next = Math.min(Math.max(frozen + (e.key === 'ArrowRight' ? 1 : -1), 0), max);
          if (next !== frozen) onCommit(next);
        }} />
    </div>
  );
}
