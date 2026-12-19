import { chromium } from '@playwright/test';
import { fixture } from './support/sessionFixture';
// Masterlist settings: barangay scope, cropping season, paper, orientation, margins and density drive the
// on-screen list and the printed page.
const base = process.argv[2] || 'http://127.0.0.1:4173';
const out = process.argv[3] || '/tmp/printcheck';
const brgys = ['Ambacon', 'Balagawan', 'Otama'];
const records = Array.from({ length: 40 }, (_, i) => ({ id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`, pigIdTag: `HIN-2026-${String(i + 1).padStart(4, '0')}`, farmerName: `FARMER ${i % 9}`, barangay: brgys[i % 3], breed: 'Large White', gender: 'female', swineType: 'grower', status: 'healthy', isArchived: false, birthDate: '2026-07-01', registeredAt: '2026-12-16T00:00:00Z' }));
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const page = await (await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1311, height: 900 } })).newPage();
await page.addInitScript('window.__name=(f)=>f;');
const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
await fixture(page, 'admin', { records });
await page.goto(base + '/certificate'); await page.waitForTimeout(4500);
await page.getByRole('button', { name: /Masterlist Registry/ }).first().click().catch(() => page.getByRole('tab', { name: /Masterlist/ }).first().click()); await page.waitForTimeout(1200);
const panel = page.getByRole('region', { name: 'Masterlist settings' });
console.log('panel shown:', await panel.count(), '| subtitle:', await page.getByText(/registered swine • prints on/).first().innerText());
const scope = panel.locator('select').nth(0);
console.log('scope options:', (await scope.locator('option').allInnerTexts()).join(' / '));
await scope.selectOption('Balagawan'); await page.waitForTimeout(500);
const rows = await page.locator('[data-print-document="masterlist"] tbody tr').count();
console.log('Balagawan rows:', rows, '| header:', (await page.locator('[data-print-document="masterlist"]').getByText(/Cropping Season/).innerText()));
await panel.locator('select').nth(1).selectOption({ index: 0 }); await page.waitForTimeout(300);
console.log('season header now:', await page.locator('[data-print-document="masterlist"]').getByText(/Cropping Season/).innerText());
const rowHeight = async () => page.locator('[data-print-document="masterlist"] tbody tr').first().evaluate(el => Math.round(el.getBoundingClientRect().height));
const heights: Record<string, number> = {};
for (const d of ['compact', 'standard', 'spacious']) { await page.getByLabel('Row density').selectOption(d); await page.waitForTimeout(200); heights[d] = await rowHeight(); }
console.log('row heights:', JSON.stringify(heights));
async function pdf(file: string) {
  await page.evaluate(() => { (window as any).print = () => {}; });
  await page.getByRole('button', { name: /^Print$/ }).first().click(); await page.waitForTimeout(300);
  await page.emulateMedia({ media: 'print' });
  await page.pdf({ path: `${out}/${file}`, preferCSSPageSize: true, printBackground: true });
  await page.emulateMedia({ media: 'screen' });
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
}
await page.getByLabel('Row density').selectOption('standard');
await pdf('ml-folio-landscape.pdf');
await panel.locator('select').nth(2).selectOption('a4'); await panel.locator('select').nth(3).selectOption('portrait'); await page.getByLabel('Margins').selectOption('wide');
await pdf('ml-a4-portrait-wide.pdf');
await page.reload(); await page.waitForTimeout(4500);
console.log('kept after reload:', await page.getByText(/registered swine • prints on/).first().innerText());
await page.screenshot({ path: `${out}/ml-settings.png` });
console.log('errors:', errors.filter(e => !/auditfixture|websocket/i.test(e)).slice(0, 3));
await browser.close();
