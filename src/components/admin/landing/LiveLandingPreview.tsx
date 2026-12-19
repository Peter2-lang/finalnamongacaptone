import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { LandingCmsConfig } from '../../../types/landingCms';
import { UserAccount } from '../../../types';
import {
  LANDING_PREVIEW_QUERY,
  LANDING_PREVIEW_SOURCE,
  PREVIEW_DEVICE_WIDTHS,
  type LandingPreviewMessage,
} from './landingPreviewProtocol';

interface LiveLandingPreviewProps {
  config: LandingCmsConfig;
  deviceMode?: 'desktop' | 'tablet' | 'mobile';
  onSelectRole?: (role: string, user?: UserAccount) => void;
  onOpenLogin?: () => void;
}

const DEVICE_LABEL = { desktop: 'Desktop', tablet: 'Tablet', mobile: 'Mobile' } as const;

/**
 * Live preview of the public landing page. The page runs in a same-origin frame that is exactly
 * the chosen device's width, so its responsive layout matches a real desktop, tablet or phone.
 * The frame is then scaled down to fit this panel, and every draft change is sent to it at once.
 */
export const LiveLandingPreview: React.FC<LiveLandingPreviewProps> = ({ config, deviceMode = 'desktop' }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const configRef = useRef(config);
  configRef.current = config;
  const [containerWidth, setContainerWidth] = useState(0);
  const [contentHeight, setContentHeight] = useState(900);
  const [ready, setReady] = useState(false);

  const deviceWidth = PREVIEW_DEVICE_WIDTHS[deviceMode];
  const scale = containerWidth > 0 ? Math.min(1, containerWidth / deviceWidth) : 1;
  const frameSrc = `/?${LANDING_PREVIEW_QUERY}=1`;

  const sendConfig = useCallback(() => {
    const target = frameRef.current?.contentWindow;
    if (!target) return;
    const message: LandingPreviewMessage = { source: LANDING_PREVIEW_SOURCE, type: 'config', config: configRef.current };
    target.postMessage(message, window.location.origin);
  }, []);

  useLayoutEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const measure = () => setContainerWidth(element.clientWidth);
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== frameRef.current?.contentWindow) return;
      const data = event.data as LandingPreviewMessage;
      if (data?.source !== LANDING_PREVIEW_SOURCE) return;
      if (data.type === 'ready') {
        setReady(true);
        sendConfig();
      } else if (data.type === 'height' && Number.isFinite(data.height) && data.height > 0) {
        setContentHeight(Math.min(data.height, 40000));
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [sendConfig]);

  // Every draft change (background, text, colours, photos…) goes to the preview immediately.
  useEffect(() => {
    if (ready) sendConfig();
  }, [config, ready, sendConfig]);

  const framed = deviceMode !== 'desktop';
  return (
    <div ref={containerRef} className="w-full" data-testid="landing-live-preview" data-device={deviceMode}>
      <div className="mb-1.5 flex items-center justify-between gap-2 px-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
        <span>{DEVICE_LABEL[deviceMode]} · {deviceWidth}px</span>
        <span>{Math.round(scale * 100)}%</span>
      </div>
      <div
        className={`relative mx-auto overflow-hidden bg-white ${framed ? 'rounded-2xl ring-4 ring-stone-800' : 'rounded-xl ring-1 ring-stone-200'}`}
        style={{ width: deviceWidth * scale, height: contentHeight * scale }}
      >
        <iframe
          ref={frameRef}
          src={frameSrc}
          title={`Landing page preview (${DEVICE_LABEL[deviceMode]})`}
          onLoad={() => sendConfig()}
          scrolling="no"
          style={{
            width: deviceWidth,
            height: contentHeight,
            border: 0,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
            display: 'block',
          }}
        />
        {!ready && (
          <div className="absolute inset-0 flex items-center justify-center bg-white text-xs font-semibold text-slate-500">
            Loading preview…
          </div>
        )}
      </div>
    </div>
  );
};
