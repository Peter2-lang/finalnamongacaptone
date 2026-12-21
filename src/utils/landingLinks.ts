// Public landing page link and media safety helpers.
//
// Published CMS content (stored in the database) still carries some legacy anchors and media
// placeholders from the original template. These helpers keep those links working and stop
// broken or placeholder media from reaching public visitors, without rewriting stored content.

export type LandingAnchorAction =
  | { type: 'scroll'; id: string }
  | { type: 'top' }
  | { type: 'login' }
  | { type: 'none' };

// Legacy anchors used by published CMS links -> section ids that actually exist on the page.
export const LANDING_ANCHOR_ALIASES: Readonly<Record<string, string>> = {
  hero: 'top',
  home: 'top',
  'main-content': 'top',
  statistics: 'barangays',
  stats: 'barangays',
  explore: 'barangays',
  records: 'barangays',
  market: 'barangays',
  'gis-map': 'biosecurity-map',
  gis: 'biosecurity-map',
  biosecurity: 'biosecurity-map',
  legal: 'ordinances',
  'legal-documents': 'ordinances',
  admin: 'login',
  focal: 'login',
  agent: 'login',
  login: 'login',
};

/** Decide what clicking an in-page `#hash` link on the landing page should do. */
export function resolveLandingAnchor(href: string | null | undefined, existingIds: ReadonlySet<string>): LandingAnchorAction | null {
  if (typeof href !== 'string' || !href.startsWith('#')) return null;
  let raw = href.slice(1).trim();
  try { raw = decodeURIComponent(raw); } catch { /* keep the raw value */ }
  if (!raw) return { type: 'none' };
  if (existingIds.has(raw) && !(raw in LANDING_ANCHOR_ALIASES && LANDING_ANCHOR_ALIASES[raw] === 'login')) {
    return { type: 'scroll', id: raw };
  }
  const target = LANDING_ANCHOR_ALIASES[raw.toLowerCase()];
  if (target === 'login') return { type: 'login' };
  if (target === 'top') return { type: 'top' };
  if (target && existingIds.has(target)) return { type: 'scroll', id: target };
  return { type: 'none' };
}

// Unsplash photos that no longer exist (HTTP 404) but are still referenced by stored CMS content.
export const DEAD_LANDING_IMAGE_IDS: readonly string[] = [
  'photo-1541888946425-d0fbb186c5f7',
  'photo-1523050854058-8df90110c9f1',
];
export const LANDING_IMAGE_FALLBACK_ID = 'photo-1604848698030-c434ba08ece1';
export const LANDING_IMAGE_FALLBACK_URL = `https://images.unsplash.com/${LANDING_IMAGE_FALLBACK_ID}?auto=format&fit=crop&w=800&q=80`;

/** Replace references to known-dead stock photos with a working fallback, anywhere in a config object. */
export function replaceDeadLandingImages<T>(config: T): T {
  if (!config || typeof config !== 'object') return config;
  const serialized = JSON.stringify(config);
  if (!DEAD_LANDING_IMAGE_IDS.some(id => serialized.includes(id))) return config;
  let next = serialized;
  for (const id of DEAD_LANDING_IMAGE_IDS) next = next.split(id).join(LANDING_IMAGE_FALLBACK_ID);
  return JSON.parse(next) as T;
}

// Template placeholder videos that must never be presented as official content.
export const PLACEHOLDER_VIDEO_IDS: readonly string[] = ['dQw4w9WgXcQ'];

export function isPlaceholderVideoUrl(url: string | null | undefined): boolean {
  if (!url || !url.trim()) return true;
  return PLACEHOLDER_VIDEO_IDS.some(id => url.includes(id));
}
