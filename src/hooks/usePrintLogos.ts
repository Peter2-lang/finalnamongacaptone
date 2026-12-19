import { useEffect, useState } from 'react';
import { moduleDataApi } from '../services/api';
import { normalizePrintLogos, type OfficialReportsConfig, type PrintLogo } from '../utils/printLogos';

const CACHE_KEY = 'da_print_logos_v1';
const EVENT = 'da_print_logos_change';
let current: PrintLogo[] | null = null;
let loading: Promise<void> | null = null;

function readCache(): PrintLogo[] {
  try { return normalizePrintLogos(JSON.parse(localStorage.getItem(CACHE_KEY) || '[]')); } catch { return []; }
}
function publish(logos: PrintLogo[]) {
  current = logos;
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(logos)); } catch { /* storage optional */ }
  window.dispatchEvent(new CustomEvent(EVENT, { detail: logos }));
}

/** Loads the shared print logos once per session (cached for offline printing). */
export function loadPrintLogos(force = false): Promise<void> {
  if (loading && !force) return loading;
  loading = moduleDataApi.get<OfficialReportsConfig>('official_reports_config')
    .then(config => publish(normalizePrintLogos(config?.printLogos)))
    .catch(() => { if (current === null) current = readCache(); })
    .finally(() => { loading = null; });
  return loading;
}

/** Saves the logo list for everyone (administrators only; the server enforces it). */
export async function savePrintLogos(logos: PrintLogo[]): Promise<PrintLogo[]> {
  const clean = normalizePrintLogos(logos);
  const existing = await moduleDataApi.get<OfficialReportsConfig>('official_reports_config').catch(() => ({} as OfficialReportsConfig));
  await moduleDataApi.save<OfficialReportsConfig>('official_reports_config', { ...(existing || {}), printLogos: clean, updatedAt: new Date().toISOString() });
  publish(clean);
  return clean;
}

export function usePrintLogos(): PrintLogo[] {
  const [logos, setLogos] = useState<PrintLogo[]>(() => current ?? readCache());
  useEffect(() => {
    const onChange = (event: Event) => setLogos((event as CustomEvent<PrintLogo[]>).detail);
    window.addEventListener(EVENT, onChange);
    if (current === null || !loading) void loadPrintLogos();
    return () => window.removeEventListener(EVENT, onChange);
  }, []);
  return logos;
}
