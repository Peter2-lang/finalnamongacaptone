import { chromium } from '@playwright/test';
import { fixture } from './support/sessionFixture';
// Official Reports: fits every paper/orientation, columns switch live, preview = print, rows can be
// edited/deleted/added for the report, Word/Excel exports use the chosen paper.
const base = process.argv[2] || 'http://127.0.0.1:4173';
const out = process.argv[3] || '/tmp/printcheck';
const brgys = ['Ambacon', 'Bugho', 'Otama'];
const certificates = Array.from({ length: 30 }, (_, i) => ({
  id: `cert-${i + 1}`, certificateNo: `BC-2026-${String(i + 1).padStart(4, '0')}`, controlNumber: `BC-2026-${String(i + 1).padStart(4, '0')}`,
  issueDate: `2026-12-${String((i % 18) + 1).padStart(2, '0')}`, certificateType: 'Barangay Certification of Live Pig Sale',
  farmerName: `JUAN DELA CRUZ ${i + 1}`, farmerBarangay: brgys[i % 3], numberOfHeads: (i % 4) + 1,
  buyerName: 'MARIA SANTOS TRADING', destinationMunicipality: 'Sogod, Southern Leyte', orNumber: `OR-${9000 + i}`, amountPaid: 50,
  punongBarangay: 'HON. PEDRO REYES', status: 'issued',
}));
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1366, height: 900 }, acceptDownloads: true });
const page = await context.newPage();
await page.addInitScript('window.__name=(f)=>f;');
const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
await fixture(page, 'admin', { records: [] });
await page.route(/\/api\/certificates(\?|$)/, r => r.fulfill({ json: { success: true, data: certificates } }));
await page.goto(base + '/certificate'); await page.waitForTimeout(4500);
await page.getByLabel('Document', { exact: true }).selectOption('official_reports'); await page.waitForTimeout(1200);
const doc = page.locator('[data-print-document="official-report"]');

const fits: string[] = [];
for (const paper of ['folio', 'letter', 'a4', 'legal']) for (const orientation of ['landscape', 'portrait']) {
  await page.getByLabel('Paper size').selectOption(paper); await page.getByLabel('Orientation').selectOption(orientation); await page.waitForTimeout(250);
  const m = await doc.evaluate(el => ({ width: (el as HTMLElement).offsetWidth, table: (el.querySelector('table') as HTMLElement).scrollWidth, font: el.querySelector('table')!.getAttribute('data-report-font') }));
  fits.push(`${paper}/${orientation}: doc ${m.width}px table ${m.table}px font ${m.font}px ${m.table <= m.width ? 'OK' : 'OVERFLOW'}`);
}
console.log(fits.join('\n'));
await page.getByLabel('Paper size').selectOption('folio'); await page.getByLabel('Orientation').selectOption('landscape');

const headers = () => doc.locator('thead th').allInnerTexts();
console.log('columns before:', (await headers()).length);
await page.getByRole('button', { name: /Columns \(/ }).click();
await page.getByRole('dialog', { name: 'Report columns' }).getByLabel('Buyer / Recipient').uncheck();
await page.getByRole('dialog', { name: 'Report columns' }).getByLabel('Status').check();
const after = await headers();
console.log('columns after (Buyer off, Status on):', after.length, after.some(h => /buyer/i.test(h)) ? 'BUYER STILL SHOWN' : 'buyer hidden', after.some(h => /status/i.test(h)) ? 'status shown' : 'STATUS MISSING');
await page.getByRole('dialog', { name: 'Report columns' }).getByLabel('Close').click();

await page.getByRole('button', { name: 'Edit rows' }).click();
await doc.locator('tbody tr').first().click();
const editor = page.getByRole('dialog', { name: 'Edit report row' });
await editor.getByLabel('Hog Raiser / Farmer').fill('EDITED FARMER NAME');
await editor.getByLabel('Heads').fill('10');
await editor.getByRole('button', { name: 'Save changes' }).click();
await doc.locator('tbody tr').nth(1).click();
await page.getByRole('dialog', { name: 'Edit report row' }).getByRole('button', { name: 'Delete row' }).click();
await page.getByRole('dialog', { name: 'Edit report row' }).getByRole('button', { name: 'Delete', exact: true }).click();
await page.getByRole('button', { name: 'Add row' }).click();
const adder = page.getByRole('dialog', { name: 'Add report row' });
await adder.getByLabel('Certificate No.').fill('MANUAL-001'); await adder.getByLabel('Hog Raiser / Farmer').fill('ADDED BY HAND'); await adder.getByLabel('Heads').fill('3');
await adder.getByRole('button', { name: 'Add row' }).click();
await page.getByRole('button', { name: 'Done editing' }).click();
const bodyRows = await doc.locator('tbody tr').count();
const firstRow = await doc.locator('tbody tr').first().innerText();
const totalRow = await doc.locator('tbody tr').last().innerText();
console.log('rows (30 -1 deleted +1 added + total):', bodyRows, '| first:', firstRow.replace(/\s+/g, ' ').slice(0, 60), '| total row:', totalRow.replace(/\s+/g, ' '));
console.log('added row shown:', await doc.getByText('ADDED BY HAND').count(), '| summary:', (await doc.locator('.grid').first().innerText()).replace(/\s+/g, ' '));

// print = preview
await page.evaluate(() => { (window as any).print = () => {}; });
await page.getByRole('button', { name: /^Print$/ }).click(); await page.waitForTimeout(300);
await page.emulateMedia({ media: 'print' });
await page.pdf({ path: `${out}/official-folio-landscape.pdf`, preferCSSPageSize: true, printBackground: true });
await page.emulateMedia({ media: 'screen' }); await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
await page.getByLabel('Paper size').selectOption('a4'); await page.getByLabel('Orientation').selectOption('portrait');
await page.getByRole('button', { name: /^Print$/ }).click(); await page.waitForTimeout(300);
await page.emulateMedia({ media: 'print' });
await page.pdf({ path: `${out}/official-a4-portrait.pdf`, preferCSSPageSize: true, printBackground: true });
await page.emulateMedia({ media: 'screen' }); await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
console.log('preview pages (A4 portrait):', await page.locator('[data-report-pages]').getAttribute('data-report-pages'));
await page.screenshot({ path: `${out}/official-a4-portrait.png`, fullPage: false });

for (const [name, file] of [['Word', 'official.docx'], ['Excel', 'official.xlsx']] as const) {
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.getByRole('button', { name: new RegExp(`^${name}$`) }).click()]);
  await download.saveAs(`${out}/${file}`); console.log(`${name} saved as`, download.suggestedFilename());
}
await page.reload(); await page.waitForTimeout(4500);
console.log('after reload: paper', await page.getByLabel('Paper size').inputValue(), '| edits kept:', await page.locator('[data-print-document="official-report"]').getByText('ADDED BY HAND').count());
console.log('errors:', errors.filter(e => !/auditfixture|websocket/i.test(e)).slice(0, 5));
await browser.close();
