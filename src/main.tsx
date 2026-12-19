import {StrictMode} from 'react';
import { installGoogleQuotaBannerGuard, markGoogleMapsUnavailable } from './utils/googleMapsQuota';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { LandingPreviewFrame } from './components/admin/landing/LandingPreviewFrame';
import { isLandingPreviewFrameUrl } from './components/admin/landing/landingPreviewProtocol';
import { LanguageProvider } from './context/LanguageContext';
import { OfflineProvider } from './context/OfflineContext';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { registerDynamicImportRecovery } from './utils/chunkLoadRecovery';
import { initializeBuildTracking, wasBuildUpdated, markBuildReloaded, APP_BUILD_ID } from './utils/buildMetadata';
import './index.css';

const buildUpdated=wasBuildUpdated();
initializeBuildTracking();
registerDynamicImportRecovery();
if (buildUpdated && markBuildReloaded()) {
  console.info('Detected a newer application build. Reloading once to load the current shell.', APP_BUILD_ID);
  window.location.reload();
}
// Retire authenticated responses cached by older service-worker releases.
if ('caches' in window) {
  void caches.delete('api-runtime-cache').catch(() => { /* Cache storage may be unavailable in private mode. */ });
}

// Global quota and auth error tap for Google Maps Platform
(window as any).gm_authFailure = () => {
  markGoogleMapsUnavailable();
  window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
};
// Google's quota banner sticks to <body> on every page (landing page too); remove it app-wide.
installGoogleQuotaBannerGuard();
const origError = console.error;
console.error = (...args: unknown[]) => {
  const msg = args.map((a) => String(a)).join(' ');
  // Ignore benign Vite HMR websocket connection messages in container preview environment
  if (
    msg.includes('failed to connect to websocket') ||
    msg.includes('vite-pwa-plugin') ||
    msg.includes('[vite]')
  ) {
    return;
  }
  origError.apply(console, args);
  if (msg.includes('OverQuotaMapError') || msg.includes('QuotaExceededError')) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }
};

const origWarn = console.warn;
console.warn = (...args: unknown[]) => {
  const msg = args.map((a) => String(a)).join(' ');
  if (msg.includes('[vite]') || msg.includes('websocket')) {
    return;
  }
  origWarn.apply(console, args);
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <LanguageProvider>
        <OfflineProvider>
          {isLandingPreviewFrameUrl(window.location.search) && window.parent !== window ? <LandingPreviewFrame /> : <App />}
        </OfflineProvider>
      </LanguageProvider>
    </ErrorBoundary>
  </StrictMode>,
);
