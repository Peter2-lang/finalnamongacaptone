import React, { useLayoutEffect, useRef, useState } from 'react';
import { FitPagePreview } from '../certificate/FitPagePreview';
import { pageGeometry, type ReportPageSettings } from '../../utils/reportLayout';

/**
 * The report on a sheet of the chosen paper. The sheet is drawn at the real page size (margins
 * included) and scaled to the screen; the document inside is exactly the page's printable width,
 * which is also its width when printed, so the preview shows what the printer gets.
 * Dashed lines mark where pages break.
 */
export function ReportSheet({ target, settings, capturing = false, documentRef, children, className = '' }: {
  target: string;
  settings: ReportPageSettings;
  /** Render at 100% (used while a PDF is being captured). */
  capturing?: boolean;
  documentRef?: React.Ref<HTMLDivElement>;
  children: React.ReactNode;
  className?: string;
}) {
  const geometry = pageGeometry(settings);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const [contentHeight, setContentHeight] = useState(0);

  useLayoutEffect(() => {
    const node = innerRef.current;
    if (!node || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => setContentHeight(node.offsetHeight));
    observer.observe(node);
    setContentHeight(node.offsetHeight);
    return () => observer.disconnect();
  }, []);

  const pages = Math.max(1, Math.ceil(contentHeight / geometry.contentHeightPx));
  const setRef = (node: HTMLDivElement | null) => {
    innerRef.current = node;
    if (typeof documentRef === 'function') documentRef(node);
    else if (documentRef) (documentRef as React.MutableRefObject<HTMLDivElement | null>).current = node;
  };

  return (
    <div className={className}>
      <div className="no-print mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold text-stone-600">
        <span>Print preview · {geometry.label} · {geometry.pageWidthIn}" × {geometry.pageHeightIn}" · {settings.margins} margins</span>
        <span data-report-pages={pages}>≈ {pages} page{pages === 1 ? '' : 's'}</span>
      </div>
      <FitPagePreview mode={capturing ? 'actual' : 'width'} className="rounded-2xl bg-stone-300/70 p-3 sm:p-5">
        <div
          className="relative mx-auto bg-white shadow-lg ring-1 ring-stone-300"
          style={{ width: geometry.pageWidthPx, minHeight: pages * geometry.contentHeightPx + geometry.marginPx * 2, padding: geometry.marginPx }}
        >
          {/* page-break guides (screen only) */}
          {Array.from({ length: pages - 1 }, (_, index) => (
            <div
              key={index}
              aria-hidden="true"
              className="no-print pointer-events-none absolute left-0 right-0 border-t-2 border-dashed border-sky-400/80"
              style={{ top: geometry.marginPx + (index + 1) * geometry.contentHeightPx }}
            >
              <span className="absolute right-1 -top-4 rounded bg-sky-100 px-1.5 text-[9px] font-bold text-sky-800">Page {index + 2}</span>
            </div>
          ))}
          <div
            ref={setRef}
            data-print-document={target}
            className="report-document bg-white text-slate-900"
            style={{ width: geometry.contentWidthPx }}
          >
            {children}
          </div>
        </div>
      </FitPagePreview>
    </div>
  );
}
