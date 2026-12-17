import { chromium } from '@playwright/test';
import { fixture } from './support/sessionFixture';
import { HINUNANGAN_BARANGAYS } from '../../src/data/barangays';
// Density heatmap: renders from GPS points, legend reports peak and records without GPS.
const base = process.argv[2] || 'http://127.0.0.1:4173';
let n = 0;
const rand = (seed: number) => { const x = Math.sin(seed) * 10000; return x - Math.floor(x); };
const pig = (b: typeof HINUNANGAN_BARANGAYS[number], spread: number, extra: Record<string, unknown> = {}) => {
  n++;
  return { id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, pigIdTag: `HIN-2026-${String(n).padStart(4, '0')}`, farmerName: `Farmer ${n % 17}`, barangay: b.name, swineType: n % 9 === 0 ? 'boar' : 'grower', status: 'healthy', farmScale: 'BACKYARD', isArchived: false, readyToSell: n % 4 === 0, registeredAt: '2026-12-01T00:00:00Z', latitude: b.latitude + (rand(n) - 0.5) * spread, longitude: b.longitude + (rand(n * 7) - 0.5) * spread, ...extra };
};
const [a, b, c, ...rest] = HINUNANGAN_BARANGAYS;
const records = [
  ...Array.from({ length: 60 }, () => pig(a, 0.006)),
  ...Array.from({ length: 35 }, () => pig(b, 0.01)),
  ...Array.from({ length: 15 }, () => pig(c, 0.015)),
  ...rest.slice(0, 10).map(r => pig(r, 0.004)),
  ...Array.from({ length: 4 }, () => pig(a, 0, { latitude: 0, longitude: 0 })),
];
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
for (const [label, viewport] of [['desktop', { width: 1366, height: 900 }], ['phone', { width: 412, height: 915 }]] as const) {
  const page = await (await browser.newContext({ serviceWorkers: 'block', viewport, isMobile: label === 'phone', hasTouch: label === 'phone' })).newPage();
  await page.addInitScript('window.__name=(f)=>f;');
  await fixture(page, 'admin', { records });
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(`${base}/gis`);
  await page.locator('[data-gis-print-container]').first().waitFor({ timeout: 30000 });
  await page.getByRole('button', { name: 'Filters' }).first().click();
  await page.locator('[aria-label="GIS layer and record filters"] label').filter({ hasText: 'Livestock Heatmap' }).locator('input').check().catch(async () => {
    await page.locator('[aria-label="GIS layer and record filters"] input[type=checkbox]').first().check();
  });
  await page.waitForTimeout(400);
  const legend = await page.locator('[aria-label="GIS layer and record filters"]').innerText();
  console.log(label, 'legend:', legend.match(/\d+ heads? mapped[^\n]*/)?.[0]);
  await page.getByRole('button', { name: 'Close filters' }).click();
  await page.waitForTimeout(1200);
  const painted = await page.evaluate(() => {
    const canvas = document.querySelector('canvas.leaflet-density-heat') as HTMLCanvasElement | null;
    if (!canvas) return 'no canvas';
    const data = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
    let colored = 0, red = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i] > 40) { colored++; if (data[i - 3] > 200 && data[i - 2] < 90) red++; }
    return { colored, red };
  });
  console.log(label, 'canvas pixels:', JSON.stringify(painted));
  await page.locator('[data-gis-print-container]').first().screenshot({ path: `/home/claude/bk/heat-${label}.png` });
  console.log(label, 'errors:', errors.filter(e => !/auditfixture|websocket/i.test(e)));
}
await browser.close();
