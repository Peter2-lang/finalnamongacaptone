import { chromium } from '@playwright/test';
import { fixture } from './support/sessionFixture';
// Same farmer saved with different farmer IDs must appear once (dropdown of all swine);
// the horizontal scrollbar stays visible at the bottom of the screen while scrolling down.
const base = process.argv[2] || 'http://127.0.0.1:4173';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const page = await (await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1280, height: 800 } })).newPage();
await page.addInitScript('window.__name=(f)=>f;');
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const pig = (n: number, name: string, extra: Record<string, unknown> = {}) => ({ id: id(n), farmerId: id(5000 + n), pigIdTag: `HIN-2026-${String(n).padStart(4, '0')}`, farmerName: name, farmerContact: '', barangay: 'Otama', farmScale: 'BACKYARD', swineType: 'grower', breed: 'Large White Cross', gender: 'castrated', status: 'healthy', isArchived: false, birthDate: '2026-07-22', registeredAt: '2026-12-16T00:00:00Z', ...extra });
const records = [
  ...Array.from({ length: 21 }, (_, i) => pig(i + 1, i % 2 ? 'MARILYN M. MONTON' : 'Marilyn M Monton')),
  ...Array.from({ length: 30 }, (_, i) => pig(100 + i, `Farmer ${i}`)),
  pig(200, 'Juan Cruz', { farmerContact: '09171234567' }), pig(201, 'Juan Cruz', { farmerContact: '09998887777' }),
];
await fixture(page, 'admin', { records });
const errors: string[] = [];
page.on('pageerror', e => errors.push(e.message));
await page.goto(`${base}/records`);
await page.locator('.desktop-record-table table').waitFor({ timeout: 30000 });
await page.waitForTimeout(800);
const rowsText = await page.locator('.desktop-record-table tbody').innerText();
const montonRows = (rowsText.match(/MARILYN M\.? MONTON/gi) || []).length;
console.log('Monton shown rows:', montonRows, '| swine count label:', rowsText.match(/21\s*swine/i)?.[0] || 'missing');
console.log('Juan Cruz rows (2 numbers = 2 people):', (rowsText.match(/Juan Cruz/g) || []).length);
const bar = page.locator('[data-sticky-scroll-x]');
const main = page.locator('main');
await main.evaluate(el => el.scrollTo(0, el.scrollHeight / 2));
await page.waitForTimeout(300);
const box = await bar.boundingBox();
console.log('sticky bar visible:', await bar.isVisible(), '| bar bottom vs viewport:', box ? Math.round(box.y + box.height) : null, '/ 800');
await page.getByRole('button', { name: 'Scroll right' }).click();
await page.waitForTimeout(700);
const thumb = page.locator('[data-sticky-scroll-thumb]');
const t = await thumb.boundingBox();
if (t) { await page.mouse.move(t.x + t.width / 2, t.y + 5); await page.mouse.down(); await page.mouse.move(t.x + t.width / 2 + 60, t.y + 5, { steps: 5 }); await page.mouse.up(); }
await page.waitForTimeout(200);
console.log('table scrolled with bar:', await page.locator('.sticky-scroll-x-content').evaluate(el => el.scrollLeft));
await page.screenshot({ path: '/home/claude/bk/records-sticky.png' });
const monton = page.locator('.desktop-record-table tbody tr', { hasText: /MONTON/i }).first();
await monton.getByRole('button', { expanded: false }).first().click();
await page.waitForTimeout(500);
const expanded = await page.locator('.desktop-record-table tbody').innerText();
console.log('dropdown lists Monton tags:', (expanded.match(/HIN-2026-00(0[1-9]|1\d|2[01])/g) || []).length);
await page.screenshot({ path: '/home/claude/bk/records-dropdown.png' });
console.log('errors:', errors.filter(e => !/auditfixture|websocket/i.test(e)));
await browser.close();
