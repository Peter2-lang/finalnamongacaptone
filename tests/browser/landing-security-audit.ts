import { chromium } from '@playwright/test';
import { fixture } from './support/sessionFixture';
// 1) With a live session, "Open registry" on the public page must ask for credentials, not open the dashboard.
// 2) Landing Page CMS: visible/usable for admin, hidden + 403 for focal.
const base = process.argv[2] || 'http://127.0.0.1:4173';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const errors: string[] = [];
async function session(role: string) {
  const page = await (await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1280, height: 900 } })).newPage();
  await page.addInitScript('window.__name=(f)=>f;');
  page.on('pageerror', e => errors.push(`${role}: ${e.message}`));
  await fixture(page, role, { records: [] });
  return page;
}
const admin = await session('admin');
await admin.goto(`${base}/`);
const open = admin.getByRole('button', { name: /Open registry/ }).first();
await open.waitFor({ timeout: 30000 });
await open.click();
await admin.waitForTimeout(1200);
console.log('open registry -> path:', new URL(admin.url()).pathname, '| password field visible:', await admin.locator('input[type="password"]').first().isVisible().catch(() => false));
await admin.screenshot({ path: '/home/claude/bk/open-registry.png' });

await admin.goto(`${base}/dashboard`);
const cmsButton = admin.getByRole('button', { name: /Landing Page CMS/ }).first();
await cmsButton.waitFor({ timeout: 30000 });
await cmsButton.click();
await admin.waitForTimeout(2500);
const adminText = await admin.locator('main').innerText();
console.log('admin CMS path:', new URL(admin.url()).pathname, '| denied:', /403|Access Denied|do not have permission/i.test(adminText), '| editor loaded:', /Publish|Draft|Hero/i.test(adminText));
await admin.screenshot({ path: '/home/claude/bk/admin-cms.png' });

const focal = await session('focal');
await focal.goto(`${base}/dashboard`);
await focal.waitForTimeout(4000);
console.log('focal sees CMS item:', await focal.getByRole('button', { name: /Landing Page CMS/ }).count());
await focal.goto(`${base}/landing_settings`);
await focal.waitForTimeout(3000);
console.log('focal direct URL denied:', /403|Access Denied|not authorized|do not have/i.test(await focal.locator('main').innerText()));
console.log('errors:', errors.filter(e => !/auditfixture|websocket/i.test(e)));
await browser.close();
