import { chromium } from '@playwright/test';
import { fixture } from './support/sessionFixture';
// GIS on a phone: layers start unchecked; picking one barangay draws only that boundary;
// a page whose code file disappeared (old build) reloads into the current build.
const base = process.argv[2] || 'http://127.0.0.1:4173';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const context = await browser.newContext({ viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
const page = await context.newPage();
await page.addInitScript('window.__name=(f)=>f;');
await fixture(page, 'admin');
// Old build: requests for the records page code fail as if the file was removed by a deployment
// (the first is the background prefetch, the second the actual page open).
let failed = 0;
await page.route(/\/(src\/components\/records\/PigsRecords|assets\/PigsRecords-)[^/]*$/, route => (failed++ < Number(process.env.STALE_FAILS || 1) ? route.abort() : route.continue()));
let reloads = 0;
page.on('load', () => { reloads++; });
const errors: string[] = [];
page.on('pageerror', error => errors.push(error.message));
await page.goto(`${base}/gis`);
const map = page.locator('[data-gis-print-container]').first();
await map.waitFor({ timeout: 30000 });
await page.waitForTimeout(1500);
const polygons = () => page.locator('.leaflet-overlay-pane path.leaflet-interactive').count();
console.log('initial polygons:', await polygons(), '| swine markers:', await page.locator('.leaflet-marker-pane .leaflet-marker-icon').count());
await page.getByRole('button', { name: 'Filters' }).first().click();
const boxes = await page.locator('[aria-label="GIS layer and record filters"] input[type=checkbox]').evaluateAll(inputs => inputs.map(i => (i as HTMLInputElement).checked));
console.log('checkboxes checked:', JSON.stringify(boxes));
await page.screenshot({ path: '/home/claude/bk/scope-filters.png' });
await page.locator('[aria-label="GIS layer and record filters"] select').first().selectOption({ label: 'Nava' }).catch(async () => {
  const options = await page.locator('[aria-label="GIS layer and record filters"] select').first().locator('option').allTextContents();
  await page.locator('[aria-label="GIS layer and record filters"] select').first().selectOption({ label: options.find(o => /Nava/.test(o))! });
});
await page.getByRole('button', { name: 'Close filters' }).click();
await page.waitForTimeout(1500);
console.log('polygons with Nava selected:', await polygons());
await map.screenshot({ path: '/home/claude/bk/scope-nava.png' });
await page.getByRole('button', { name: 'Filters' }).first().click();
await page.locator('[aria-label="GIS layer and record filters"] input[type=checkbox]').nth(1).check().catch(() => {});
const labels = page.locator('[aria-label="GIS layer and record filters"] label');
await labels.filter({ hasText: 'Barangay Polygons' }).locator('input').check();
await page.waitForTimeout(800);
console.log('polygons with Nava + polygons layer on (still only Nava):', await polygons());
await page.locator('[aria-label="GIS layer and record filters"] select').first().selectOption({ index: 0 });
await page.waitForTimeout(1200);
console.log('polygons with all barangays + layer on:', await polygons());
await page.getByRole('button', { name: 'Close filters' }).click();
await map.screenshot({ path: '/home/claude/bk/scope-all.png' });

await page.evaluate(() => { history.pushState({}, '', '/records'); dispatchEvent(new PopStateEvent('popstate')); });
await page.getByText('Swine Records Registry').waitFor({ timeout: 30000 }).then(() => console.log('records page opened after stale file; full page loads:', reloads, '(1 = initial only, 2 = recovered by reload); blocked requests:', failed)).catch(() => console.log('records page did NOT open; reloads:', reloads));
console.log('errors:', errors.filter(e => !/auditfixture|websocket/i.test(e)));
await browser.close();
