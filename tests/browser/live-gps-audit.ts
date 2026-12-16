import { chromium } from '@playwright/test';
import { fixture } from './support/sessionFixture';
// Simulates a phone moving through Poblacion, Hinunangan: the map must pin and follow the live position.
const base = process.argv[2] || 'http://127.0.0.1:4173';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1280, height: 860 }, geolocation: { latitude: 10.3965, longitude: 125.2010, accuracy: 12 }, permissions: ['geolocation'] });
const page = await context.newPage();
await page.addInitScript('window.__name=(f)=>f;');
await fixture(page, 'admin');
const errors: string[] = [];
page.on('pageerror', error => errors.push(error.message));
await page.goto(`${base}/gis`);
const status = page.getByRole('status').filter({ hasText: 'Live GPS' });
await status.waitFor({ timeout: 30000 });   // auto-starts because permission is already granted
console.log('auto-start:', (await status.innerText()).replace(/\s+/g, ' '));
const dot = page.locator('path.live-gps-dot');
console.log('dot drawn:', await dot.count());
const offCentre = async () => {
  const [d, m] = [await dot.boundingBox(), await page.locator('.leaflet-container').first().boundingBox()];
  return d && m ? Math.round(Math.hypot(d.x + d.width / 2 - (m.x + m.width / 2), d.y + d.height / 2 - (m.y + m.height / 2))) : -1;
};
await page.waitForTimeout(1200);
console.log('dot distance from map centre (px):', await offCentre());
await page.screenshot({ path: '/home/claude/bk/gps-1.png' });
await context.setGeolocation({ latitude: 10.3990, longitude: 125.2035, accuracy: 8 });
await page.getByRole('status').filter({ hasText: '10.399000' }).waitFor({ timeout: 15000 });
console.log('updated:', (await status.innerText()).replace(/\s+/g, ' '));
await page.waitForTimeout(1200);
console.log('after moving, dot distance from map centre (px):', await offCentre());
await page.screenshot({ path: '/home/claude/bk/gps-2.png' });
await page.getByRole('button', { name: 'Stop live GPS' }).click();
console.log('dot removed after stop:', (await dot.count()) === 0);
// Registration form: the map picker offers "Pin farm at my location" and fills the coordinates.
await page.goto(`${base}/add_swine`);
const pinButton = page.getByRole('button', { name: 'Pin farm at my location' });
await pinButton.waitFor({ timeout: 30000 });
await pinButton.click();
await page.waitForTimeout(500);
const values = await page.locator('input').evaluateAll(inputs => inputs.map(input => (input as HTMLInputElement).value).filter(value => /^10\.399/.test(value) || /^125\.2035/.test(value)));
console.log('coordinates filled from GPS:', values);
console.log('errors:', errors);
await browser.close();
