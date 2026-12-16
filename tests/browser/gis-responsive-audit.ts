import { chromium } from '@playwright/test';
import { fixture } from './support/sessionFixture';
// Screenshots the GIS map toolbar at phone, tablet and desktop widths and reports overlapping controls.
const base = process.argv[2] || 'http://127.0.0.1:4173';
const sizes = { 'phone-360': { width: 360, height: 780 }, 'phone-412': { width: 412, height: 915 }, tablet: { width: 820, height: 1180 }, desktop: { width: 1440, height: 900 } };
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
for (const [name, viewport] of Object.entries(sizes)) {
  const mobile = viewport.width < 600;
  const context = await browser.newContext({ viewport, serviceWorkers: 'block', isMobile: mobile, hasTouch: mobile, deviceScaleFactor: 1 });
  const page = await context.newPage();
  await page.addInitScript('window.__name=(f)=>f;');
  await fixture(page, 'admin');
  await page.goto(`${base}/gis`);
  const map = page.locator('[data-gis-print-container]').first();
  await map.waitFor({ timeout: 30000 });
  await map.scrollIntoViewIfNeeded();
  await page.waitForTimeout(800);
  const report = await map.evaluate(root => {
    const box = root.getBoundingClientRect();
    const controls = [...root.querySelectorAll('button, input, label, [role=status]')].filter(el => {
      const r = el.getBoundingClientRect(); const s = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && !el.closest('.leaflet-pane, .leaflet-control-container');
    });
    const rects = controls.map(el => ({ el, r: el.getBoundingClientRect(), name: (el.getAttribute('aria-label') || el.textContent || el.tagName).trim().slice(0, 30) }));
    const overlaps: string[] = [];
    for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i], b = rects[j];
      if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
      const x = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left), y = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
      if (x > 2 && y > 2) overlaps.push(`${a.name} × ${b.name}`);
    }
    const outside = rects.filter(({ r }) => r.left < box.left - 1 || r.right > box.right + 1).map(({ name }) => name);
    const oversized = rects.filter(({ el, r }) => el.tagName === 'BUTTON' && r.height > 44).map(({ name, r }) => `${name} ${Math.round(r.height)}px`);
    return { overlaps, outside, oversized, pageScroll: document.documentElement.scrollWidth > innerWidth + 1 };
  });
  console.log(name, JSON.stringify(report));
  await map.screenshot({ path: `/home/claude/bk/gis-${name}.png` });
  await page.getByRole('button', { name: 'Filters' }).first().click();
  await page.waitForTimeout(300);
  await map.screenshot({ path: `/home/claude/bk/gis-${name}-filters.png` });
  await context.close();
}
await browser.close();
