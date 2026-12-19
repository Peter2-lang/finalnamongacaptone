import React, { useLayoutEffect, useRef, useState } from 'react';

export type PreviewFitMode = 'page' | 'width' | 'actual';

/** Scale that shows a page of naturalWidth x naturalHeight inside the available box. Never enlarges. */
export function computePreviewScale(
  mode: PreviewFitMode,
  natural: { width: number; height: number },
  available: { width: number; height: number },
): number {
  if (mode === 'actual' || natural.width <= 0 || natural.height <= 0 || available.width <= 0) return 1;
  const byWidth = available.width / natural.width;
  const byHeight = available.height > 0 ? available.height / natural.height : byWidth;
  const scale = mode === 'width' ? byWidth : Math.min(byWidth, byHeight);
  return Math.max(0.1, Math.min(1, scale));
}

/**
 * Shows a fixed-size page (certificate) scaled to fit its box, so the whole page is visible
 * without scrolling. Layout size follows the scale, so nothing overflows or leaves gaps.
 * The page itself is untouched (print and PDF export use the real size).
 */
export function FitPagePreview({ mode, children, className = '' }: {
  mode: PreviewFitMode;
  children: React.ReactNode;
  className?: string;
}) {
  const outerRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ scale: 1, width: 0, height: 0 });

  useLayoutEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return;
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const style = getComputedStyle(outer);
        const available = {
          width: outer.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
          height: outer.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom),
        };
        // offsetWidth/Height are the unscaled layout size of the page.
        const natural = { width: inner.offsetWidth, height: inner.offsetHeight };
        const scale = computePreviewScale(mode, natural, available);
        setBox(previous => (
          Math.abs(previous.scale - scale) < 0.002 && previous.width === natural.width && previous.height === natural.height
            ? previous
            : { scale, width: natural.width, height: natural.height }
        ));
      });
    };
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    observer?.observe(outer);
    observer?.observe(inner);
    window.addEventListener('resize', update);
    update();
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [mode]);

  return (
    <div ref={outerRef} className={`overflow-auto ${className}`} data-preview-fit={mode}>
      <div
        className="mx-auto"
        style={box.width ? { width: box.width * box.scale, height: box.height * box.scale } : undefined}
      >
        <div
          ref={innerRef}
          className="w-max origin-top-left"
          style={{ transform: box.scale === 1 ? undefined : `scale(${box.scale})` }}
        >
          {children}
        </div>
      </div>
    </div>
  );
}
