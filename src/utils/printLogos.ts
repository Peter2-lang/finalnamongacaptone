/**
 * Logos printed on official documents (reports, masterlists, transmittals, gate passes,
 * record printouts). Managed by administrators; stored in the shared
 * `official_reports_config` setting so every user and device prints the same logos.
 */
export type PrintLogoPosition = 'left' | 'center' | 'right';

export interface PrintLogo {
  id: string;
  name: string;
  /** data:image/... (resized in the browser) or an https:// / same-site image URL */
  imageUrl: string;
  position: PrintLogoPosition;
  enabled: boolean;
}

export interface OfficialReportsConfig {
  printLogos?: PrintLogo[];
  updatedAt?: string;
}

export const MAX_PRINT_LOGOS = 8;
const POSITIONS: PrintLogoPosition[] = ['left', 'center', 'right'];

function safeImageUrl(value: unknown): string {
  const url = String(value ?? '').trim();
  if (/^data:image\/(png|jpe?g|webp|gif|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(url)) return url;
  if (/^https:\/\/[^\s"'<>]+$/.test(url)) return url;
  if (/^\/[A-Za-z0-9._\-/]+$/.test(url)) return url;
  return '';
}

/** Validates stored logos: drops broken entries, keeps order, limits the count. */
export function normalizePrintLogos(value: unknown): PrintLogo[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: PrintLogo[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const imageUrl = safeImageUrl(item.imageUrl);
    if (!imageUrl) continue;
    let id = String(item.id ?? '').trim().slice(0, 64) || `logo-${out.length + 1}`;
    if (seen.has(id)) id = `${id}-${out.length + 1}`;
    seen.add(id);
    out.push({
      id,
      name: String(item.name ?? '').trim().slice(0, 80) || 'Logo',
      imageUrl,
      position: POSITIONS.includes(item.position as PrintLogoPosition) ? item.position as PrintLogoPosition : 'left',
      enabled: item.enabled !== false,
    });
    if (out.length >= MAX_PRINT_LOGOS) break;
  }
  return out;
}

/** Enabled logos for one side of a header, in the configured order. */
export function logosAt(logos: PrintLogo[], position: PrintLogoPosition): PrintLogo[] {
  return logos.filter(logo => logo.enabled && logo.position === position);
}

/** All enabled logos ordered left → center → right (for centred logo rows). */
export function orderedEnabledLogos(logos: PrintLogo[]): PrintLogo[] {
  return POSITIONS.flatMap(position => logosAt(logos, position));
}

/** True when an administrator has configured at least one enabled logo. */
export function hasConfiguredLogos(logos: PrintLogo[]): boolean {
  return logos.some(logo => logo.enabled);
}
