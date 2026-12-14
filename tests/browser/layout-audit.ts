/**
 * Layout & pop-up audit. Visits every route a role can open at three screen sizes against the
 * mocked API fixture, then opens every pop-up trigger on each page and checks that nothing is
 * cut off, covered by the sidebar/header, or overflowing the screen.
 *
 * Run (dev server on :4173 with the fixture env vars from playwright.config.ts):
 *   node --import tsx tests/browser/layout-audit.ts [outDir] [--routes=/gis,/records] [--sizes=desktop]
 */
import { chromium, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fixture } from './support/sessionFixture';
import { routeTabs, canAccessTab } from '../../src/utils/appRoutes';

const BASE = process.env.AUDIT_BASE || 'http://127.0.0.1:4173';
const outDir = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'test-results/layout-audit';
const arg = (name: string) => process.argv.find(a => a.startsWith(`--${name}=`))?.split('=')[1];
const onlyRoutes = arg('routes')?.split(',');
const onlySizes = arg('sizes')?.split(',');
const roles = (arg('roles') || 'super_admin').split(',');
const popups = !process.argv.includes('--no-popups');
fs.mkdirSync(outDir, { recursive: true });

const SIZES = { desktop: { width: 1366, height: 768 }, tablet: { width: 1024, height: 768 }, mobile: { width: 390, height: 844 } } as const;

const sample = Array.from({ length: 6 }, (_, i) => ({
  id: `00000000-0000-4000-8000-00000000010${i}`, pigIdTag: `HIN-2026-000${i + 1}`, earTagNo: `ET-${100 + i}`,
  farmerName: ['Juan Dela Cruz', 'Maria Santos-Villanueva', 'Pedro Bautista', 'Ana Reyes', 'Jose Rizal Mercado y Alonso Realonda', 'Liza Soberano'][i],
  farmerContact: '09171234567', farmerAddress: 'Purok 3', barangay: ['Ambacon', 'Bugho', 'Ambacon', 'Canipaan', 'Ambacon', 'Bugho'][i],
  farmType: 'backyard', swineType: i % 2 ? 'sow' : 'fattener', breed: 'Large White x Landrace', ageWeeks: 12 + i, weightKg: 40 + i * 9,
  gender: i % 2 ? 'female' : 'male', latitude: 10.39 + i * 0.004, longitude: 125.19 + i * 0.003, status: 'active', readyToSell: i % 2 === 0,
  isArchived: false, createdAt: '2026-11-0' + (i + 1) + 'T08:00:00Z', registeredAt: '2026-11-0' + (i + 1),
}));

type Issue = { role: string; size: string; route: string; popup?: string; kind: string; detail: string };
const issues: Issue[] = [];
const add = (i: Issue) => { issues.push(i); };

async function layoutProblems(page: Page, scope: 'page' | 'dialog') {
  return page.evaluate((scope) => {
    const out: { kind: string; detail: string }[] = [];
    const vw = window.innerWidth, vh = window.innerHeight;
    const desc = (el: Element) => {
      const h = el as HTMLElement;
      const label = (h.getAttribute('aria-label') || h.innerText || h.getAttribute('placeholder') || '').trim().replace(/\s+/g, ' ').slice(0, 50);
      return `<${el.tagName.toLowerCase()}${h.id ? '#' + h.id : ''} class="${String(h.className || '').slice(0, 70)}"> ${label}`;
    };
    const visible = (el: Element) => {
      const s = getComputedStyle(el); const r = el.getBoundingClientRect();
      if (!(s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05 && r.width > 1 && r.height > 1)) return false;
      const closed = el.closest('details:not([open])'); if (closed && !el.closest('summary')) return false;
      // Hidden by a clipping/scrolling ancestor (scrolled out of view) is not a layout bug.
      for (let p = el.parentElement; p && p !== document.documentElement; p = p.parentElement) {
        const ps = getComputedStyle(p); if (Number(ps.opacity) < 0.05) return false;
        if (/(hidden|auto|scroll|clip)/.test(ps.overflowX + ps.overflowY)) {
          const pr = p.getBoundingClientRect();
          if (r.bottom <= pr.top + 1 || r.top >= pr.bottom - 1 || r.right <= pr.left + 1 || r.left >= pr.right - 1) return false;
        }
      }
      return true;
    };
    // Elements whose box is clipped by any scrolling/hidden-overflow ancestor are fine if that ancestor scrolls.
    const scrollsInside = (el: Element) => {
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        const s = getComputedStyle(p);
        if (/(auto|scroll)/.test(s.overflowX + s.overflowY)) return true;
      }
      return false;
    };
    if (scope === 'page') {
      if (document.documentElement.scrollWidth > vw + 1) out.push({ kind: 'page-horizontal-scroll', detail: `document is ${document.documentElement.scrollWidth}px wide in a ${vw}px viewport` });
      const main = document.querySelector('main#main-content') as HTMLElement | null;
      const aside = document.querySelector('.workspace-shell aside') as HTMLElement | null;
      const header = document.querySelector('.app-header') as HTMLElement | null;
      if (main && aside && visible(aside)) {
        const a = aside.getBoundingClientRect(), m = main.getBoundingClientRect();
        if (m.left < a.right - 1) out.push({ kind: 'main-under-sidebar', detail: `main starts at ${m.left}px, sidebar ends at ${a.right}px` });
      }
      if (main && header) {
        const h = header.getBoundingClientRect(), m = main.getBoundingClientRect();
        if (m.top < h.bottom - 1) out.push({ kind: 'main-under-header', detail: `main top ${m.top}px < header bottom ${h.bottom}px` });
      }
      if (main) {
        const m = main.getBoundingClientRect();
        for (const el of Array.from(main.querySelectorAll('button, a, input, select, textarea, h1, h2, h3, table, [role="tab"]'))) {
          if (!visible(el)) continue; const r = el.getBoundingClientRect();
          if ((r.right > m.right + 2 || r.left < m.left - 2) && !scrollsInside(el)) out.push({ kind: 'cut-off-right', detail: desc(el) + ` (x ${Math.round(r.left)}–${Math.round(r.right)}, main ${Math.round(m.left)}–${Math.round(m.right)})` });
        }
      }
    }
    const root: ParentNode = scope === 'dialog'
      ? (Array.from(document.querySelectorAll('[role="dialog"], [aria-modal="true"], .fixed.inset-0')).filter(visible).pop() as HTMLElement) || document
      : (document.querySelector('main#main-content') || document);
    // Buttons/inputs covered by something else (sidebar, header, another layer) at their centre.
    for (const el of Array.from(root.querySelectorAll('button, input:not([type=hidden]):not([type=file]):not([type=checkbox]):not([type=radio]), select, textarea, a[href]'))) {
      if (!visible(el)) continue; const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      if (cx < 0 || cy < 0 || cx > vw || cy > vh) {
        if (scope === 'dialog' && !scrollsInside(el)) out.push({ kind: 'dialog-control-offscreen', detail: desc(el) });
        continue;
      }
      const hit = document.elementFromPoint(cx, cy);
      if (hit && hit !== el && !el.contains(hit) && !hit.contains(el)) {
        const lbl = hit.closest('label'); if (lbl && (lbl.contains(el) || (lbl as HTMLLabelElement).control === el)) continue;
        let layer: Element | null = null;
        for (let p: Element | null = hit; p && p !== document.body; p = p.parentElement) {
          const pos = getComputedStyle(p).position;
          if (pos === 'fixed' || p.matches('aside, .app-header, [role="dialog"]')) { layer = p; break; }
        }
        if (!layer || layer.contains(el)) continue; // same layer: normal sticky table columns etc.
        out.push({ kind: 'covered', detail: `${desc(el)}  ← covered by ${desc(layer)}` });
      }
    }
    if (scope === 'dialog' && root !== document) {
      const panel = Array.from((root as HTMLElement).querySelectorAll('*')).find(e => { const r = e.getBoundingClientRect(); return visible(e) && r.width < vw - 1 && r.width > 200 && r.height > 80; }) as HTMLElement | undefined;
      if (panel) {
        const r = panel.getBoundingClientRect();
        if (r.left < -1 || r.right > vw + 1) out.push({ kind: 'dialog-wider-than-screen', detail: `${Math.round(r.width)}px panel in ${vw}px screen` });
        if (r.top < -1 && !scrollsInside(panel)) out.push({ kind: 'dialog-top-cut-off', detail: `panel top ${Math.round(r.top)}px` });
        const aside = document.querySelector('.workspace-shell aside') as HTMLElement | null; const header = document.querySelector('.app-header') as HTMLElement | null;
        // A modal's backdrop must cover the sidebar and header; otherwise they stay bright and clickable behind it.
        for (const [name, bar] of [['sidebar', aside], ['header', header]] as const) {
          if (!bar || !visible(bar)) continue; const b = bar.getBoundingClientRect();
          const hit = document.elementFromPoint(b.left + b.width / 2, b.top + Math.min(b.height / 2, 30));
          if (hit && bar.contains(hit)) out.push({ kind: `dialog-backdrop-misses-${name}`, detail: `${name} stays uncovered and clickable while the pop-up is open` });
        }
        for (const [name, bar] of [['sidebar', aside], ['header', header]] as const) {
          if (!bar || !visible(bar)) continue; const b = bar.getBoundingClientRect();
          const px = Math.min(Math.max(b.left + b.width / 2, r.left + 5), r.right - 5), py = Math.min(Math.max(b.top + b.height / 2, r.top + 5), r.bottom - 5);
          const overlapsBar = !(b.right <= r.left || b.left >= r.right || b.bottom <= r.top || b.top >= r.bottom);
          if (overlapsBar) { const hit = document.elementFromPoint(px, py); if (hit && bar.contains(hit)) out.push({ kind: `dialog-under-${name}`, detail: `${name} is drawn on top of the pop-up` }); }
        }
      }
    }
    // Text too small to read.
    let tiny = 0; for (const el of Array.from(root.querySelectorAll<HTMLElement>('*'))) { if (el.children.length || !visible(el) || !(el as HTMLElement).innerText?.trim()) continue; if (parseFloat(getComputedStyle(el).fontSize) < 10) tiny++; }
    if (tiny > 0) out.push({ kind: 'text-under-10px', detail: `${tiny} text elements smaller than 10px` });
    return out;
  }, scope);
}

const POPUP_TRIGGER = /(add|new|create|import|upload|register|issue|edit|compose|preview|print|export|view|details|configure|settings|filter|template|batch|matrix|history|backup|sync|bagong|idagdag|dugang)/i;
const SKIP = /(delete|remove|archive|logout|log out|sign out|reset|clear|restore|publish|save|submit|discard|permanently)/i;

async function openDialogs(page: Page, role: string, size: string, route: string) {
  const labels: string[] = await page.evaluate((src) => {
    const re = new RegExp(src[0], 'i'), skip = new RegExp(src[1], 'i');
    const main = document.querySelector('main#main-content'); if (!main) return [];
    const seen = new Set<string>();
    return Array.from(main.querySelectorAll<HTMLButtonElement>('button:not([disabled])')).map(b => (b.getAttribute('aria-label') || b.innerText || '').trim().replace(/\s+/g, ' '))
      .filter(t => t && t.length < 60 && re.test(t) && !skip.test(t) && !seen.has(t) && (seen.add(t), true)).slice(0, 8);
  }, [POPUP_TRIGGER.source, SKIP.source]);
  for (const label of labels) {
    await page.goto(BASE + route); await page.locator('main#main-content').waitFor({ timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(700);
    const before = await page.locator('[role="dialog"], [aria-modal="true"], .fixed.inset-0').filter({ visible: true }).count();
    const btn = page.locator('main#main-content button').filter({ hasText: label }).filter({ visible: true }).first();
    const alt = page.locator(`main#main-content button[aria-label="${label.replace(/"/g, '\\"')}"]`).filter({ visible: true }).first();
    const target = (await btn.count()) ? btn : alt;
    if (!(await target.count())) continue;
    try { await target.click({ timeout: 4000 }); } catch (e) { add({ role, size, route, popup: label, kind: 'button-not-clickable', detail: String((e as Error).message).split('\n')[0] }); continue; }
    await page.waitForTimeout(900);
    const after = await page.locator('[role="dialog"], [aria-modal="true"], .fixed.inset-0').filter({ visible: true }).count();
    if (after <= before) continue;
    const slug = `${role}-${size}-${route.replace(/\W+/g, '_')}-popup-${label.replace(/\W+/g, '_').slice(0, 30)}`;
    await page.screenshot({ path: path.join(outDir, slug + '.png') });
    for (const p of await layoutProblems(page, 'dialog')) add({ role, size, route, popup: label, ...p });
    // Pop-up must be dismissible with Escape or a close button.
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    const still = await page.locator('[role="dialog"], [aria-modal="true"], .fixed.inset-0').filter({ visible: true }).count();
    if (still >= after) {
      const close = page.locator('[role="dialog"] button, .fixed.inset-0 button').filter({ hasText: /^(close|cancel|×|x|isara)$/i }).first();
      const closeIcon = page.locator('[role="dialog"] button[aria-label*="lose" i], .fixed.inset-0 button[aria-label*="lose" i]').first();
      if (!(await close.count()) && !(await closeIcon.count())) add({ role, size, route, popup: label, kind: 'dialog-no-escape-or-close', detail: 'Escape does not close it and no Close/Cancel button was found' });
    }
  }
}

const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
for (const role of roles) {
  for (const [size, viewport] of Object.entries(SIZES)) {
    if (onlySizes && !onlySizes.includes(size)) continue;
    const context = await browser.newContext({ viewport, serviceWorkers: 'block', deviceScaleFactor: 1, isMobile: size === 'mobile', hasTouch: size === 'mobile' });
    const page = await context.newPage();
    // tsx keeps function names with an injected __name helper; define it in the page for page.evaluate bodies.
    await page.addInitScript('window.__name = (f) => f;');
    await fixture(page as any, role, { records: sample });
    let currentRoute = '';
    page.on('pageerror', e => add({ role, size, route: currentRoute, kind: 'js-error', detail: e.message.slice(0, 200) }));
    page.on('console', m => { if (m.type() === 'error' && !/favicon|Failed to load resource|ERR_|maps\.googleapis|tile/i.test(m.text())) add({ role, size, route: currentRoute, kind: 'console-error', detail: m.text().slice(0, 200) }); });
    const routes = new Map<string, string>();
    for (const [p, tab] of Object.entries(routeTabs)) if (canAccessTab(role, tab) && !routes.has(tab) && (!p.startsWith('/kamirani') || role === 'super_admin') && !p.startsWith('/admin/')) routes.set(tab, p);
    for (const [tab, route] of routes) {
      if (onlyRoutes && !onlyRoutes.includes(route)) continue;
      currentRoute = route;
      await page.goto(BASE + route);
      try { await page.locator(`main#main-content[data-page="${tab}"]`).waitFor({ timeout: 25000 }); } catch { add({ role, size, route, kind: 'page-did-not-load', detail: `main[data-page=${tab}] never appeared` }); continue; }
      await page.waitForTimeout(1500);
      await page.screenshot({ path: path.join(outDir, `${role}-${size}-${route.replace(/\W+/g, '_')}.png`), fullPage: false });
      if (await page.locator('[data-access-denied]').count()) add({ role, size, route, kind: 'access-denied-shown', detail: 'route allowed by canAccessTab shows Access Denied' });
      for (const p of await layoutProblems(page, 'page')) add({ role, size, route, ...p });
      if (popups) await openDialogs(page, role, size, route);
    }
    await context.close();
  }
}
await browser.close();
fs.writeFileSync(path.join(outDir, 'issues.json'), JSON.stringify(issues, null, 1));
const byKind = issues.reduce<Record<string, number>>((m, i) => ((m[i.kind] = (m[i.kind] || 0) + 1), m), {});
console.log(JSON.stringify(byKind, null, 1));
console.log(`${issues.length} issues → ${outDir}/issues.json`);
