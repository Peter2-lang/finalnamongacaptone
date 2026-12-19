import { chromium } from '@playwright/test';
import { fixture } from './support/sessionFixture';
// Every report (Masterlist, Raisers Directory, Biosecurity, Swine Records print): fits each paper size,
// column switches change the report, Word/Excel exports carry the paper, printed PDF has the paper size.
const base = process.argv[2] || 'http://127.0.0.1:4173';
const out = process.argv[3] || '/tmp/printcheck';
const brgys = ['Ambacon', 'Balagawan', 'Otama'];
const records = Array.from({ length: 60 }, (_, i) => ({ id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`, pigIdTag: `HIN-2026-${String(i + 1).padStart(4, '0')}`, farmerName: `FARMER NUMBER ${i % 12}`, barangay: brgys[i % 3], breed: i % 2 ? 'Large White' : 'Duroc', gender: 'female', swineType: 'grower', status: 'healthy', isArchived: false, birthDate: '2026-07-01', weightKg: 60, latitude: 10.3 + i / 1000, longitude: 125.2, registeredAt: '2026-12-16T00:00:00Z', biosecurityStatus: i % 4 ? 'COMPLIANT' : 'NON_COMPLIANT' }));
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1366, height: 900 }, acceptDownloads: true });
const page = await context.newPage();
await page.addInitScript('window.__name=(f)=>f;');
const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
await fixture(page, 'admin', { records });
await page.goto(base + '/certificate'); await page.waitForTimeout(4500);

async function printPdf(file: string, button = page.getByRole('button', { name: /^Print$/ })) {
  await page.evaluate(() => { (window as any).print = () => {}; });
  await button.first().click(); await page.waitForTimeout(300);
  await page.emulateMedia({ media: 'print' });
  await page.pdf({ path: `${out}/${file}`, preferCSSPageSize: true, printBackground: true });
  await page.emulateMedia({ media: 'screen' }); await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
}
async function download(name: RegExp, file: string) {
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.getByRole('button', { name }).first().click()]);
  await d.saveAs(`${out}/${file}`); return d.suggestedFilename();
}

for (const [value, target] of [['masterlist', 'masterlist'], ['directory', 'raisers-directory'], ['biosecurity_report', 'biosecurity-report']] as const) {
  await page.getByLabel('Document', { exact: true }).selectOption(value); await page.waitForTimeout(1000);
  const doc = page.locator(`[data-print-document="${target}"]`);
  const fits: string[] = [];
  for (const paper of ['folio', 'letter', 'a4', 'legal']) for (const orientation of ['landscape', 'portrait']) {
    await page.getByLabel('Paper size').selectOption(paper); await page.getByLabel('Orientation').selectOption(orientation); await page.waitForTimeout(150);
    const m = await doc.evaluate(el => ({ w: (el as HTMLElement).offsetWidth, t: (el.querySelector('table') as HTMLElement).scrollWidth }));
    fits.push(`${paper[0]}${orientation[0]}:${m.t <= m.w ? 'ok' : 'OVERFLOW'}`);
  }
  const before = await doc.locator('thead th').count();
  await page.getByRole('button', { name: /Columns \(/ }).click();
  const box = page.getByRole('dialog', { name: 'Report columns' }).locator('input[type=checkbox]');
  const firstUnchecked = await box.evaluateAll(list => list.findIndex(i => !(i as HTMLInputElement).checked));
  if (firstUnchecked >= 0) await box.nth(firstUnchecked).check(); else await box.last().uncheck();
  const after = await doc.locator('thead th').count();
  await page.getByRole('dialog', { name: 'Report columns' }).getByLabel('Close').click();
  console.log(`${target}: fits ${fits.join(' ')} | columns ${before} -> ${after} | rows ${await doc.locator('tbody tr').count()}`);
  await page.getByLabel('Paper size').selectOption('folio'); await page.getByLabel('Orientation').selectOption(value === 'directory' ? 'portrait' : 'landscape');
  await printPdf(`${target}.pdf`);
  console.log('  word:', await download(/^Word$/, `${target}.docx`), '| excel:', await download(/^Excel$/, `${target}.xlsx`));
}

// Swine Records print window
await page.goto(base + '/records'); await page.waitForTimeout(4500);
await page.evaluate(() => document.querySelectorAll('details').forEach(d => (d as HTMLDetailsElement).open = true));
await page.getByRole('button', { name: /Print current records/ }).first().click(); await page.waitForTimeout(1200);
const reg = page.locator('[data-print-document="registry-report"]');
if (await reg.count()) {
  for (const [paper, orientation] of [['a4', 'portrait'], ['folio', 'landscape']]) {
    await page.getByLabel('Paper size').selectOption(paper); await page.getByLabel('Orientation').selectOption(orientation); await page.waitForTimeout(200);
    const m = await reg.evaluate(el => { const sheet = el.querySelector('.report-sheet') as HTMLElement; return { sheet: sheet.offsetWidth, table: (sheet.querySelector('table') as HTMLElement).scrollWidth, content: (sheet.querySelector('table') as HTMLElement).offsetWidth }; });
    console.log(`registry ${paper}/${orientation}: sheet ${m.sheet}px table ${m.table}/${m.content}px ${m.table <= m.content ? 'ok' : 'OVERFLOW'}`);
  }
  await printPdf('registry-folio.pdf', page.getByRole('button', { name: /Print Now/ }));
  console.log('  word:', await download(/^Word$/, 'registry.docx'), '| excel:', await download(/^Excel$/, 'registry.xlsx'));
} else console.log('registry print window not opened');
console.log('errors:', errors.filter(e => !/auditfixture|websocket/i.test(e)).slice(0, 5));
await browser.close();
