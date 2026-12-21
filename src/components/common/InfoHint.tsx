import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Info } from 'lucide-react';

interface InfoHintProps {
  children: React.ReactNode;
  /** Accessible name of the icon button. */
  label?: string;
  className?: string;
}

/**
 * A small ⓘ icon that reveals a section's long description on hover, keyboard focus or tap.
 * Keeps headers clean while the explanation stays one interaction away.
 */
export const InfoHint: React.FC<InfoHintProps> = ({ children, label = 'More information', className = '' }) => {
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const tipId = useId();

  const close = useCallback(() => { setOpen(false); setPinned(false); }, []);

  const position = useCallback(() => {
    const button = buttonRef.current;
    const tip = tipRef.current;
    if (!button || !tip) return;
    const rect = button.getBoundingClientRect();
    const margin = 8;
    const width = Math.min(320, window.innerWidth - margin * 2);
    tip.style.width = `${width}px`;
    const left = Math.min(Math.max(margin, rect.left + rect.width / 2 - width / 2), window.innerWidth - width - margin);
    const below = rect.bottom + 6;
    const fitsBelow = below + tip.offsetHeight <= window.innerHeight - margin;
    const top = fitsBelow ? below : Math.max(margin, rect.top - 6 - tip.offsetHeight);
    tip.style.left = `${left}px`;
    tip.style.top = `${top}px`;
  }, []);

  useLayoutEffect(() => { if (open) position(); }, [open, position]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') { close(); buttonRef.current?.focus(); } };
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target && (buttonRef.current?.contains(target) || tipRef.current?.contains(target))) return;
      close();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onPointer, true);
    window.addEventListener('scroll', position, true);
    window.addEventListener('resize', position);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPointer, true);
      window.removeEventListener('scroll', position, true);
      window.removeEventListener('resize', position);
    };
  }, [open, close, position]);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-describedby={open ? tipId : undefined}
        title={open ? undefined : label}
        onClick={event => {
          event.stopPropagation();
          if (pinned) close();
          else { setPinned(true); setOpen(true); }
        }}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => { if (!pinned) setOpen(false); }}
        onFocus={() => setOpen(true)}
        onBlur={() => { if (!pinned) setOpen(false); }}
        className={`info-hint print:hidden inline-flex shrink-0 items-center justify-center rounded-full p-0.5 opacity-60 hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 cursor-pointer transition ${className}`}
      >
        <Info className="w-4 h-4" aria-hidden="true" />
      </button>
      {open && typeof document !== 'undefined' && createPortal(
        <div
          ref={tipRef}
          id={tipId}
          role="tooltip"
          onMouseEnter={() => setOpen(true)}
          onMouseLeave={() => { if (!pinned) setOpen(false); }}
          className="fixed z-[2147483000] rounded-xl bg-slate-900 px-3 py-2 text-left text-xs font-medium normal-case leading-relaxed tracking-normal text-white shadow-xl"
          style={{ top: -9999, left: -9999 }}
        >
          {children}
        </div>,
        document.body,
      )}
    </>
  );
};

export default InfoHint;
