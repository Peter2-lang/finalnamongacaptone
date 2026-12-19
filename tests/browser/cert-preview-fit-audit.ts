import { chromium } from '@playwright/test';
import { fixture } from './support/sessionFixture';
import { INITIAL_CERTIFICATE_TEMPLATES, BARANGAY_SALE_TRANSPORT_TEMPLATES } from '../../src/data/certificateTemplates';
// The certificate editor's live preview shows the whole page without scrolling, on laptop and phone screens,
// typing stays live, and the PDF export still captures the page at full size.
const base = process.argv[2] || 'http://127.0.0.1:4173';
const out = process.argv[3] || '/tmp/printcheck';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const errors: string[] = [];
for (const [width, height] of [[1600, 823], [1366, 768], [390, 844]]) {
  const page = await (await browser.newContext({ serviceWorkers: 'block', viewport: { width, height } })).newPage();
  await page.addInitScript('window.__name=(f)=>f;');
  page.on('pageerror', e => errors.push(e.message));
  await fixture(page, 'admin', { records: [] });
  await page.route(/\/api\/module-data\/certificate_templates/, r => r.fulfill({ json: { success: true, data: [...BARANGAY_SALE_TRANSPORT_TEMPLATES, ...INITIAL_CERTIFICATE_TEMPLATES] } }));
  await page.goto(base + '/certificate'); await page.waitForTimeout(4500);
  await page.getByLabel('Document', { exact: true }).selectOption('barangay_certification'); await page.waitForTimeout(1200);
  await page.getByRole('button', { name: /Edit Layout/i }).first().click(); await page.waitForTimeout(1500);
  const measure = () => page.evaluate(() => {
    const panel = document.querySelector('[data-preview-fit]') as HTMLElement;
    const paper = panel.querySelector('.printable-certificate-container') as HTMLElement;
    const p = panel.getBoundingClientRect(), c = paper.getBoundingClientRect();
    return { mode: panel.dataset.previewFit, panel: [Math.round(p.width), Math.round(p.height)], paper: [Math.round(c.width), Math.round(c.height)],
      inside: c.top >= p.top - 1 && c.bottom <= p.bottom + 1 && c.left >= p.left - 1 && c.right <= p.right + 1,
      scrolls: panel.scrollHeight > panel.clientHeight + 1 || panel.scrollWidth > panel.clientWidth + 1 };
  });
  if (width < 1024) await page.locator('[data-preview-fit]').scrollIntoViewIfNeeded();
  console.log(`${width}x${height} whole page:`, JSON.stringify(await measure()));
  // live typing reaches the preview
  const field = page.getByRole('dialog').getByPlaceholder(/OFFICE OF THE PUNONG BARANGAY/).first();
  if (await field.count()) {
    await field.fill('OFFICE OF THE TEST PUNONG');
    await page.waitForTimeout(400);
    console.log('  live edit shown:', await page.locator('[data-preview-fit]').getByText('OFFICE OF THE TEST PUNONG').count() > 0);
  }
  await page.getByRole('button', { name: '100%' }).click(); await page.waitForTimeout(300);
  console.log('  100%:', JSON.stringify(await measure()));
  await page.getByRole('button', { name: 'Whole page' }).click(); await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/editor-fit-${width}.png` });
  if (width === 1600) {
    const [download] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.getByRole('button', { name: /Download A4 PDF/ }).click()]);
    const file = `${out}/editor-export.pdf`; await download.saveAs(file); console.log('  pdf saved');
  }
  await page.context().close();
}
console.log('errors:', errors.filter(e => !/auditfixture|websocket/i.test(e)).slice(0, 5));
await browser.close();
