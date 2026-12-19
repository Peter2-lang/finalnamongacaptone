import type { LandingCmsConfig } from '../../../types/landingCms';

/** Messages between the Landing Page CMS editor and its live-preview frame (same origin only). */
export const LANDING_PREVIEW_SOURCE = 'landing-cms-preview';
export const LANDING_PREVIEW_QUERY = 'cms_preview';

export type LandingPreviewMessage =
  | { source: typeof LANDING_PREVIEW_SOURCE; type: 'ready' }
  | { source: typeof LANDING_PREVIEW_SOURCE; type: 'height'; height: number }
  | { source: typeof LANDING_PREVIEW_SOURCE; type: 'config'; config: LandingCmsConfig };

/** Device widths the preview lays the page out at (CSS pixels). */
export const PREVIEW_DEVICE_WIDTHS = { desktop: 1280, tablet: 768, mobile: 390 } as const;

export function isLandingPreviewFrameUrl(search: string): boolean {
  return new URLSearchParams(search).get(LANDING_PREVIEW_QUERY) === '1';
}
