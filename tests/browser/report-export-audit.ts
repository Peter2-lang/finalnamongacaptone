import { chromium } from '@playwright/test';
import { fixture } from './support/sessionFixture';
// Checks that every Print Official Reports tab has working Print and Download actions.
const base = process.argv[2] || 'http://127.0.0.1:4173';
const records = ['Canipaan', 'Canipaan', 'Bangcas A'].map((barangay, index) => ({
  id: `00000000-0000-4000-8000-00000000010${index}`, pigIdTag: `HIN-2026-000${index + 1}`, earTagNo: `HIN-2026-000${index + 1}`,
  farmerName: index < 2 ? 'CHYNNA BAG-AO' : 'ROB PETER ESCALERA MADAJE', farmerContact: '', farmerAddress: '', barangay,
  farmType: 'backyard', farmScale: 'BACKYARD', swineType: 'grower', breed: 'Landrace x Large White', ageWeeks: 12, weightKg: 60,
  gender: 'female', latitude: 0, longitude: 0, status: 'healthy', readyToSell: index === 0, isArchived: false,
  birthDate: '2026-09-11', registeredAt: '2026-09-12T00:00:00Z', biosecurity: {},
}));
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1440, height: 900 }, acceptDownloads: true });
const page = await context.newPage();
await page.addInitScript('window.__name=(f)=>f; window.print=()=>{window.__printed=(window.__printed||0)+1; dispatchEvent(new Event("afterprint"));};');
await fixture(page, 'admin', { records });
const errors: string[] = [];
page.on('pageerror', error => errors.push(error.message));
await page.goto(`${base}/certificate`);
await page.getByLabel('Document', { exact: true }).waitFor({ timeout: 30000 });
const tabs = ['Barangay Certification', 'Issued Archive', 'Masterlist Registry', 'Transmittal Letter', 'Raisers Directory', 'Biosecurity Report', 'Official Reports'];
for (const name of tabs) {
  await page.getByLabel('Document', { exact: true }).selectOption({ label: new RegExp(name) as any }).catch(async () => { const opt = await page.getByLabel('Document', { exact: true }).locator('option', { hasText: new RegExp(name) }).first().getAttribute('value'); await page.getByLabel('Document', { exact: true }).selectOption(opt!); });
  await page.waitForTimeout(600);
  const main = page.locator('main');
  const print = main.getByRole('button', { name: /^(Print|Print Report|Print Document|Print Letter)/ }).first();
  const pdf = main.getByRole('button', { name: /Download (Official )?PDF|Download PDF/ }).first();
  const row = { tab: name, print: await print.count() ? (await print.isEnabled() ? 'enabled' : 'disabled') : 'MISSING', pdf: await pdf.count() ? (await pdf.isEnabled() ? 'enabled' : 'disabled') : 'MISSING', downloaded: '' };
  if (['Masterlist Registry', 'Raisers Directory'].includes(name)) {
    await print.click();
    const [download] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), pdf.click()]);
    row.downloaded = download.suggestedFilename();
    const csv = main.getByRole('button', { name: 'Export CSV' }).first();
    const [csvDownload] = await Promise.all([page.waitForEvent('download'), csv.click()]);
    row.downloaded += ` + ${csvDownload.suggestedFilename()}`;
    await page.screenshot({ path: `/home/claude/bk/tab-${name.replace(/\s+/g, '-')}.png` });
  }
  console.log(JSON.stringify(row));
}
console.log('prints:', await page.evaluate(() => (window as any).__printed), 'errors:', errors);
await browser.close();
