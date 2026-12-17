/**
 * Google Maps Platform pins a "quota reached" / "can't load Google Maps" banner to the top of
 * <body> when the API key is over quota or rejected. The banner is not tied to the map and
 * stays on every page afterwards (including the public landing page), so it is removed
 * app-wide and the failure is remembered for the session; the GIS page then uses the
 * offline (Leaflet) map.
 */
export const GOOGLE_UNAVAILABLE_KEY = 'da_google_maps_unavailable';
export const GOOGLE_QUOTA_BANNER_PATTERN = /^\W{0,3}(Google Maps Platform (quota|rejected|billing)|This page can'?t load Google Maps correctly)/i;

export function isGoogleQuotaBannerText(text: string): boolean {
  const value = text.replace(/\s+/g, ' ').trim();
  // The banner is one short notice; never treat a whole page/region as the banner.
  return value.length < 400 && GOOGLE_QUOTA_BANNER_PATTERN.test(value);
}

export function markGoogleMapsUnavailable(): void {
  try { sessionStorage.setItem(GOOGLE_UNAVAILABLE_KEY, '1'); } catch { /* storage optional */ }
}

export function googleMapsUnavailable(): boolean {
  try { return sessionStorage.getItem(GOOGLE_UNAVAILABLE_KEY) === '1'; } catch { return false; }
}

/** Removes Google's quota banner from <body>; returns how many elements were removed. */
export function removeGoogleQuotaBanner(root: ParentNode = document.body): number {
  let removed = 0;
  for (const element of Array.from(root.children)) {
    if (element.id === 'root' || element.matches('script,style,[role="dialog"]') || element.querySelector('#root,[data-gis-print-container]')) continue;
    if (isGoogleQuotaBannerText(element.textContent || '')) { element.remove(); removed += 1; }
  }
  if (removed) markGoogleMapsUnavailable();
  return removed;
}

let installed = false;
/** Installs one body observer for the whole app (idempotent). */
export function installGoogleQuotaBannerGuard(): void {
  if (installed || typeof document === 'undefined' || !document.body) return;
  installed = true;
  removeGoogleQuotaBanner();
  // Google inserts the banner first and fills its text a moment later, so check again shortly
  // after every <body> change, plus a cheap periodic sweep (only <body>'s few direct children).
  new MutationObserver(() => {
    removeGoogleQuotaBanner();
    setTimeout(removeGoogleQuotaBanner, 300);
    setTimeout(removeGoogleQuotaBanner, 1500);
  }).observe(document.body, { childList: true });
  window.setInterval(removeGoogleQuotaBanner, 3000);
}
