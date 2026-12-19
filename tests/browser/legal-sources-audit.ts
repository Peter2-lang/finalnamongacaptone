import { chromium } from '@playwright/test';
import { fixture } from './support/sessionFixture';
import { ALL_ASF_REGULATIONS } from '../../src/data/asfRegulationsData';
// ASF Legal Decrees: the three scanned documents are listed as verified, and the original-source
// viewer shows the scanned page next to its transcribed sections.
const base = process.argv[2] || 'http://127.0.0.1:4173';
const out = process.argv[3] || '/tmp/printcheck';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const page = await (await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1440, height: 900 } })).newPage();
await page.addInitScript('window.__name=(f)=>f;');
const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
const failed: string[] = []; page.on('requestfailed', r => { if (r.url().includes('legal-sources')) failed.push(r.url()); });
await fixture(page, 'admin', { records: [] });
await page.route(/\/api\/legal-documents(\?|$)/, r => r.fulfill({ json: { success: true, count: ALL_ASF_REGULATIONS.length, data: ALL_ASF_REGULATIONS } }));
await page.goto(base + '/asf-ordinance'); await page.waitForTimeout(5000);
for (const label of [/Municipal Ordinances \(1\)/, /Resolutions \(1\)/, /Provincial ASF Ordinances \(1\)/]) console.log(`listed ${label}:`, await page.getByRole('button', { name: label }).count() > 0);
await page.getByText(/Ordinance No\. 2025-59/).first().click(); await page.waitForTimeout(800);
console.log('sections shown:', await page.getByText(/Baboyang Walang Amoy/).count() > 0, '| 100 m rule:', await page.getByText(/100 meters away from officially designated/).count() > 0);
await page.getByRole('button', { name: /View Original Source/ }).first().click(); await page.waitForTimeout(1500);
const img = page.locator('img[alt^="Scanned page 1 of 8"]');
console.log('page 1 image loaded:', await img.evaluate(el => (el as HTMLImageElement).complete && (el as HTMLImageElement).naturalWidth > 0).catch(() => false));
console.log('page 1 text has Section 1:', await page.getByText(/Piggery and Poultry Regulation Ordinance" in the Municipality/).count() > 0);
await page.screenshot({ path: `${out}/legal-viewer-p1.png` });
for (let i = 0; i < 7; i++) await page.locator('button:has(svg.lucide-chevron-right)').first().click();
await page.waitForTimeout(800);
console.log('page 8 image:', await page.locator('img[alt^="Scanned page 8 of 8"]').evaluate(el => (el as HTMLImageElement).naturalWidth > 0).catch(() => false), '| approval text:', await page.getByText(/Date: 05\/27\/25/).count() > 0);
await page.screenshot({ path: `${out}/legal-viewer-p8.png` });
console.log('failed requests:', failed, '| errors:', errors.filter(e => !/auditfixture|websocket/i.test(e)).slice(0, 3));
await browser.close();
