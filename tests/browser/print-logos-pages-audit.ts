import { chromium } from '@playwright/test';
import { fixture } from './support/sessionFixture';
import { INITIAL_CERTIFICATE_TEMPLATES, BARANGAY_SALE_TRANSPORT_TEMPLATES } from '../../src/data/certificateTemplates';
// Print logos (add/save/print), records print split into pages with a barangay filter,
// certificate editor as a pop-up, and printed page sizes (PDF).
const base = process.argv[2] || 'http://127.0.0.1:4173';
const out = process.argv[3] || '/tmp/printcheck';
const brgys = ['Ambacon', 'Bugho', 'Otama'];
const records = Array.from({ length: 53 }, (_, i) => ({ id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`, farmerId: `f${i % 9}`, pigIdTag: `HIN-2026-${String(i + 1).padStart(4, '0')}`, farmerName: `FARMER ${i % 9}`, farmerContact: '', barangay: brgys[i % 3], breed: 'Large White', gender: 'female', swineType: 'grower', status: 'healthy', isArchived: false, birthDate: '2026-07-01', registeredAt: '2026-12-16T00:00:00Z' }));
let reportsConfig: any = {};
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const errors: string[] = [];
async function open(path: string, width = 1366, height = 900) {
  const page = await (await browser.newContext({ serviceWorkers: 'block', viewport: { width, height } })).newPage();
  await page.addInitScript('window.__name=(f)=>f;');
  page.on('pageerror', e => errors.push(e.message));
  page.on('dialog', d => d.accept());
  await fixture(page, 'admin', { records });
  await page.route(/\/api\/module-data\/official_reports_config/, async r => {
    if (r.request().method() === 'PUT') reportsConfig = JSON.parse(r.request().postData() || '{}').data;
    return r.fulfill({ json: { success: true, data: reportsConfig } });
  });
  await page.route(/\/api\/module-data\/certificate_templates/, r => r.fulfill({ json: { success: true, data: [...BARANGAY_SALE_TRANSPORT_TEMPLATES, ...INITIAL_CERTIFICATE_TEMPLATES] } }));
  await page.goto(base + path); await page.waitForTimeout(4500);
  return page;
}
/** Clicks the app's own Print button (window.print stubbed), then saves what the printer would get. */
async function pdf(page: any, clickPrint: () => Promise<void>, file: string) {
  await page.evaluate(() => { (window as any).print = () => {}; });
  await clickPrint();
  await page.waitForTimeout(300);
  await page.emulateMedia({ media: 'print' });
  await page.pdf({ path: `${out}/${file}`, preferCSSPageSize: true, printBackground: true });
  await page.emulateMedia({ media: 'screen' });
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
}

// 1) Records print: add a logo, save it, filter by barangay, count pages, make a PDF
const rec = await open('/records');
await rec.evaluate(() => document.querySelectorAll('details').forEach(d => (d as HTMLDetailsElement).open = true));
await rec.getByRole('button', { name: /Print current records/ }).first().click();
await rec.waitForTimeout(800);
const opened = await rec.locator('[data-print-document="registry-report"]').count();
console.log('records print window open:', opened > 0);
if (opened) {
  const lb = rec.getByRole('button', { name: /^Logos$/ });
  console.log('logos buttons:', await lb.count(), await lb.first().isVisible().catch(() => 'x'), await lb.first().boundingBox().catch(() => null));
  await rec.screenshot({ path: `${out}/printwin.png` });
  await lb.first().click({ timeout: 5000 });
  await rec.locator('input[type=file]').first().setInputFiles('/tmp/printcheck/test-logo.png');
  await rec.waitForTimeout(500);
  await rec.getByRole('button', { name: /Save logos/ }).click(); await rec.waitForTimeout(800);
  console.log('saved logos:', (reportsConfig.printLogos || []).map((l: any) => `${l.name}@${l.position}`), '| status:', await rec.getByRole('status').filter({ hasText: /Saved/ }).count());
  await rec.getByRole('button', { name: /^Close$/ }).last().click();
  await rec.waitForTimeout(400);
  const sheets = rec.locator('[data-print-document="registry-report"] .report-sheet');
  const logoImgs = await rec.locator('[data-print-document="registry-report"] .report-sheet').first().locator('img[alt="test-logo"]').count();
  console.log('ALL: pages', await sheets.count(), '| status:', await rec.getByRole('status').filter({ hasText: /page/ }).first().innerText(), '| custom logo in header:', logoImgs);
  await pdf(rec, () => rec.getByRole('button', { name: /Print Now/ }).first().click(), 'records-all.pdf');
  await rec.locator('select').filter({ hasText: /All barangays/ }).selectOption('Otama'); await rec.waitForTimeout(400);
  const t = await rec.locator('[data-print-document="registry-report"]').innerText();
  console.log('OTAMA: pages', await sheets.count(), '| other barangays in table:', /Ambacon|Bugho/.test(t.replace(/Barangay: \w+/g, '')));
  await pdf(rec, () => rec.getByRole('button', { name: /Print Now/ }).first().click(), 'records-otama.pdf');
}
// 2) Official report masterlist uses the logo
const cert = await open('/certificate');
await cert.getByLabel('Document', { exact: true }).selectOption('masterlist'); await cert.waitForTimeout(1200);
console.log('masterlist custom logo:', await cert.locator('[data-print-document="masterlist"] img[alt="test-logo"]').count());
await pdf(cert, () => cert.getByRole('button', { name: /^Print$/ }).first().click(), 'masterlist.pdf');
// 3) Certificate editor opens as a pop-up that fits the screen
await cert.getByLabel('Document', { exact: true }).selectOption('barangay_certification'); await cert.waitForTimeout(1500);
await cert.getByRole('button', { name: /Edit Layout/i }).first().click(); await cert.waitForTimeout(1500);
const dlg = cert.getByRole('dialog', { name: /Edit certificate template/ });
const box = await dlg.boundingBox();
await pdf(cert, () => cert.getByRole('dialog', { name: /Edit certificate template/ }).getByRole('button', { name: /Print/ }).first().click(), 'certificate-editor.pdf');
const scrollY = await cert.evaluate(() => [window.scrollY, document.body.style.overflow, document.querySelector('main')?.scrollTop]);
console.log('editor pop-up:', !!box, box && `${Math.round(box.width)}x${Math.round(box.height)} at ${Math.round(box.y)}`, '| page scroll/body overflow/main scroll:', scrollY);
await cert.screenshot({ path: `${out}/editor.png` });
console.log('errors:', errors.filter(e => !/auditfixture|websocket/i.test(e)).slice(0, 5));
await browser.close();
