import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

/**
 * Horizontal scroller for wide tables whose scrollbar stays pinned to the bottom of the
 * screen while the page scrolls down. The bar is drawn by the app (not the browser's native
 * bar), so it stays visible on every device, including overlay-scrollbar systems (macOS,
 * phones). Drag the thumb, click the track, use the ◀ ▶ buttons, or scroll the table itself.
 */
function scrollParent(element: HTMLElement | null): HTMLElement | null {
  let node = element?.parentElement || null;
  while (node) {
    const style = getComputedStyle(node);
    if (/(auto|scroll)/.test(style.overflowY)) return node;
    node = node.parentElement;
  }
  return null;
}

export const StickyScrollX: React.FC<{ children: React.ReactNode; className?: string; label?: string }> = ({ children, className = '', label = 'Scroll table left or right' }) => {
  const contentRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ startX: number; startLeft: number } | null>(null);
  const [metrics, setMetrics] = useState({ scroll: 0, client: 0, left: 0, track: 0 });
  const [bottomOffset, setBottomOffset] = useState(0);

  const measure = useCallback(() => {
    const content = contentRef.current;
    const track = trackRef.current;
    if (!content) return;
    const next = { scroll: content.scrollWidth, client: content.clientWidth, left: content.scrollLeft, track: track?.clientWidth || 0 };
    setMetrics(prev => (prev.scroll === next.scroll && prev.client === next.client && prev.left === next.left && prev.track === next.track ? prev : next));
  }, []);

  useLayoutEffect(() => {
    const content = contentRef.current;
    if (!content) return;
    measure();
    // Sticky "bottom: 0" is measured inside the scroll container's padding; cancel that padding
    // so the bar sits on the real bottom edge of the screen.
    const parent = scrollParent(barRef.current);
    if (parent) setBottomOffset(parseFloat(getComputedStyle(parent).paddingBottom) || 0);
    const observer = new ResizeObserver(measure);
    observer.observe(content);
    if (content.firstElementChild) observer.observe(content.firstElementChild);
    if (trackRef.current) observer.observe(trackRef.current);
    content.addEventListener('scroll', measure, { passive: true });
    return () => { observer.disconnect(); content.removeEventListener('scroll', measure); };
  }, [measure]);

  const maxLeft = Math.max(0, metrics.scroll - metrics.client);
  const overflowing = maxLeft > 1;
  const thumbWidth = overflowing && metrics.track ? Math.max(48, (metrics.client / metrics.scroll) * metrics.track) : 0;
  const thumbLeft = overflowing && metrics.track ? (metrics.left / maxLeft) * (metrics.track - thumbWidth) : 0;

  const scrollTo = (left: number, smooth = false) => contentRef.current?.scrollTo({ left: Math.min(maxLeft, Math.max(0, left)), behavior: smooth ? 'smooth' : 'auto' });
  const step = (direction: -1 | 1) => scrollTo(metrics.left + direction * Math.max(200, metrics.client * 0.6), true);

  useEffect(() => {
    const move = (event: PointerEvent) => {
      if (!drag.current || !metrics.track) return;
      const ratio = maxLeft / Math.max(1, metrics.track - thumbWidth);
      scrollTo(drag.current.startLeft + (event.clientX - drag.current.startX) * ratio);
    };
    const up = () => { drag.current = null; document.body.style.userSelect = ''; };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
  });

  return (
    <>
      <div ref={contentRef} className={`overflow-x-auto sticky-scroll-x-content ${className}`}>{children}</div>
      <div
        ref={barRef}
        data-sticky-scroll-x
        className={`no-print sticky z-30 flex items-center gap-1 border-t border-stone-200 bg-white/95 px-1.5 py-1 backdrop-blur ${overflowing ? '' : 'hidden'}`}
        style={{ bottom: -bottomOffset }}
      >
        <button type="button" aria-label="Scroll left" onClick={() => step(-1)} disabled={metrics.left <= 0}
          className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-stone-600 hover:bg-stone-100 disabled:opacity-30">
          <ChevronLeft className="h-4 w-4" />
        </button>
        <div
          ref={trackRef}
          role="scrollbar"
          aria-orientation="horizontal"
          aria-label={label}
          aria-valuemin={0}
          aria-valuemax={Math.round(maxLeft)}
          aria-valuenow={Math.round(metrics.left)}
          tabIndex={0}
          onKeyDown={event => {
            if (event.key === 'ArrowLeft') { event.preventDefault(); scrollTo(metrics.left - 80); }
            if (event.key === 'ArrowRight') { event.preventDefault(); scrollTo(metrics.left + 80); }
            if (event.key === 'Home') { event.preventDefault(); scrollTo(0); }
            if (event.key === 'End') { event.preventDefault(); scrollTo(maxLeft); }
          }}
          onPointerDown={event => {
            if (event.target !== event.currentTarget) return;
            const rect = event.currentTarget.getBoundingClientRect();
            const ratio = (event.clientX - rect.left - thumbWidth / 2) / Math.max(1, rect.width - thumbWidth);
            scrollTo(ratio * maxLeft, true);
          }}
          className="relative h-3 flex-1 cursor-pointer rounded-full bg-stone-200/80 outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
        >
          <div
            data-sticky-scroll-thumb
            onPointerDown={event => {
              event.preventDefault();
              drag.current = { startX: event.clientX, startLeft: metrics.left };
              document.body.style.userSelect = 'none';
            }}
            className="absolute top-0 h-3 cursor-grab rounded-full bg-emerald-700/70 hover:bg-emerald-700 active:cursor-grabbing"
            style={{ width: thumbWidth, transform: `translateX(${thumbLeft}px)` }}
          />
        </div>
        <button type="button" aria-label="Scroll right" onClick={() => step(1)} disabled={metrics.left >= maxLeft - 1}
          className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-stone-600 hover:bg-stone-100 disabled:opacity-30">
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </>
  );
};
