import React, { useEffect, useRef, useState } from 'react';
import { LandingPage } from '../../landing/LandingPage';
import { storageService } from '../../../services/storageService';
import { LandingCmsConfig } from '../../../types/landingCms';
import { LANDING_PREVIEW_SOURCE, type LandingPreviewMessage } from './landingPreviewProtocol';

/**
 * The landing page as rendered inside the CMS live-preview frame (/?cms_preview=1). The frame has
 * its own viewport, so the page lays out exactly as on a desktop, tablet or phone of that width.
 * It shows the unsaved draft sent by the CMS editor (same origin only) and reports its height.
 */
export function LandingPreviewFrame() {
  const [config, setConfig] = useState<LandingCmsConfig | null>(null);
  const pageRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const parentWindow = window.parent !== window ? window.parent : null;
    const post = (message: LandingPreviewMessage) => parentWindow?.postMessage(message, window.location.origin);
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== parentWindow) return;
      const data = event.data as LandingPreviewMessage;
      if (data?.source === LANDING_PREVIEW_SOURCE && data.type === 'config' && data.config) setConfig(data.config);
    };
    window.addEventListener('message', onMessage);
    post({ source: LANDING_PREVIEW_SOURCE, type: 'ready' });

    let frame = 0;
    const reportHeight = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        // Measure the page itself, not the frame's viewport, so the preview can also shrink.
        const height = pageRef.current?.getBoundingClientRect().height || 0;
        if (height > 0) post({ source: LANDING_PREVIEW_SOURCE, type: 'height', height: Math.ceil(height) });
      });
    };
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(reportHeight);
    observer?.observe(document.body);
    window.addEventListener('load', reportHeight);
    reportHeight();
    return () => {
      window.removeEventListener('message', onMessage);
      window.removeEventListener('load', reportHeight);
      observer?.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);

  // Once the page is on screen, follow its own size too (it can shrink below the frame height).
  const hasConfig = config !== null;
  useEffect(() => {
    const page = pageRef.current;
    if (!hasConfig || !page || typeof ResizeObserver === 'undefined') return;
    const report = () => window.parent?.postMessage(
      { source: LANDING_PREVIEW_SOURCE, type: 'height', height: Math.ceil(page.getBoundingClientRect().height) } satisfies LandingPreviewMessage,
      window.location.origin,
    );
    const observer = new ResizeObserver(report);
    observer.observe(page);
    report();
    return () => observer.disconnect();
  }, [hasConfig]);

  if (!config) {
    return <div className="flex min-h-[60vh] items-center justify-center text-sm font-semibold text-stone-500">Loading preview…</div>;
  }
  return (
    <div ref={pageRef}>
    <LandingPage
      swineList={storageService.getSwineRecords()}
      barangays={storageService.getBarangays()}
      config={storageService.getLandingConfig()}
      accounts={storageService.getAccounts()}
      overrideCmsConfig={config}
      isEmbeddedPreview
      onSelectRole={() => {}}
      onOpenLogin={() => {}}
    />
    </div>
  );
}
