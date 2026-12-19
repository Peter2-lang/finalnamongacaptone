import { chromium } from '@playwright/test';
import { fixture } from './support/sessionFixture';
// The GIS map opens in satellite view (imagery + place-name labels); street stays one click away.
const base = process.argv[2] || 'http://127.0.0.1:4173';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const page = await (await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1280, height: 860 } })).newPage();
await page.addInitScript('window.__name=(f)=>f;');
await fixture(page, 'admin', { records: [] });
const tiles = new Set<string>();
await page.route(/arcgisonline|tile\.openstreetmap/, r => { const u = r.request().url(); tiles.add(u.includes('World_Imagery') ? 'satellite' : u.includes('World_Boundaries_and_Places') ? 'labels' : u.includes('openstreetmap') ? 'street' : 'other'); return r.abort(); });
const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
await page.goto(`${base}/gis`); await page.waitForTimeout(6000);
console.log('on open, tiles requested:', [...tiles].sort(), '| Satellite button pressed:', await page.getByRole('button', { name: /^Satellite$/i }).first().getAttribute('aria-pressed'));
tiles.clear();
await page.getByRole('button', { name: /^Street$/i }).first().click(); await page.waitForTimeout(1500);
console.log('after Street click:', [...tiles].sort());
console.log('errors:', errors.filter(e => !/auditfixture|websocket/i.test(e)));
await browser.close();
