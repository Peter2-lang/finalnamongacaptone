/**
 * Click audit: on every route a role can open, clicks each visible, enabled button in the page
 * and records what happened (DOM change, API request, navigation, print, download, dialog, error).
 * Buttons with no observable effect, and clicks that throw, are reported for manual review.
 * window.confirm is stubbed to return false, so destructive actions are cancelled.
 *
 *   node --import tsx tests/browser/click-audit.ts [outDir] [--roles=super_admin] [--routes=/records]
 */
import { chromium, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fixture } from './support/sessionFixture';
import { routeTabs, canAccessTab } from '../../src/utils/appRoutes';
import { OFFICIAL_BARANGAYS } from '../../src/data/barangays';

const BASE = process.env.AUDIT_BASE || 'http://127.0.0.1:4173';
const outDir = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'test-results/click-audit';
const arg = (name: string) => process.argv.find(a => a.startsWith(`--${name}=`))?.split('=')[1];
const roles = (arg('roles') || 'super_admin').split(',');
const onlyRoutes = arg('routes')?.split(',');
const MAX_BUTTONS = Number(arg('max') || 45);
fs.mkdirSync(outDir, { recursive: true });

const sample = Array.from({ length: 4 }, (_, i) => ({
  id: `00000000-0000-4000-8000-00000000020${i}`, pigIdTag: `HIN-2026-010${i}`, earTagNo: `ET-${200 + i}`, farmerId: `farmer-${i % 2}`,
  farmerName: ['Juan Dela Cruz', 'Maria Santos', 'Juan Dela Cruz', 'Maria Santos'][i], farmerContact: '09171234567', farmerAddress: 'Purok 3',
  barangay: 'Ambacon', farmType: 'backyard', swineType: i % 2 ? 'sow' : 'fattener', breed: 'Large White', ageWeeks: 14 + i, weightKg: 45 + i * 8,
  gender: i % 2 ? 'female' : 'male', latitude: 10.39 + i * 0.003, longitude: 125.19, status: 'active', readyToSell: i % 2 === 0, isArchived: false,
  createdAt: `2026-11-0${i + 1}T08:00:00Z`, registeredAt: `2026-11-0${i + 1}`,
}));

type Result = { role: string; route: string; button: string; effect: string; detail?: string };
const results: Result[] = [];
const SKIP = /^(log ?out|sign out)$/i;

async function instrument(page: Page) {
  await page.addInitScript(() => {
    (window as any).__name = (f: unknown) => f;
    (window as any).__audit = { print: 0, dialogs: [] as string[], mutations: 0 };
    window.print = () => { (window as any).__audit.print++; };
    window.alert = (m?: unknown) => { (window as any).__audit.dialogs.push('alert: ' + String(m)); };
    window.confirm = (m?: unknown) => { (window as any).__audit.dialogs.push('confirm: ' + String(m)); return false; };
    window.prompt = (m?: unknown) => { (window as any).__audit.dialogs.push('prompt: ' + String(m)); return null; };
    const open = window.open; window.open = (...a: any[]) => { (window as any).__audit.dialogs.push('window.open ' + a[0]); return null as any; };
    void open;
    new MutationObserver(list => { (window as any).__audit.mutations += list.length; })
      .observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  });
}

const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
for (const role of roles) {
  const context = await browser.newContext({ viewport: { width: 1366, height: 900 }, serviceWorkers: 'block', acceptDownloads: true });
  const page = await context.newPage();
  await instrument(page);
  await fixture(page as any, role, { records: sample });
  // Richer fixture data so list pages render rows and their row actions.
  const accounts = [
    { id: '00000000-0000-4000-8000-000000000011', authUserId: '00000000-0000-4000-8000-000000000011', username: 'focal.ambacon', email: 'focal@example.invalid', name: 'Rolando Santos', role: 'focal', assignedBarangay: 'Ambacon', active: true, isActive: true, status: 'active', permissions: [] },
    { id: '00000000-0000-4000-8000-000000000012', authUserId: '00000000-0000-4000-8000-000000000012', username: 'agent.one', email: 'agent@example.invalid', name: 'Liza Trader', role: 'agent', assignedBarangay: '', active: true, isActive: true, status: 'active', permissions: [] },
  ];
  const messages = [{ id: 'msg-1', senderId: accounts[0].id, senderName: 'Rolando Santos', senderRole: 'focal', targetBarangay: 'all', title: 'Monthly report', content: 'Monthly swine count submitted.', priority: 'normal', createdAt: '2026-12-01T08:00:00Z' }];
  await page.route('**/api/barangays', r => r.fulfill({ json: { success: true, data: OFFICIAL_BARANGAYS.map((b, i) => ({ ...b, id: b.id || `brgy-${i}` })) } }));
  await page.route('**/api/accounts', r => r.request().method() === 'GET' ? r.fulfill({ json: { success: true, data: accounts } }) : r.fallback());
  await page.route('**/api/messages', r => r.request().method() === 'GET' ? r.fulfill({ json: { success: true, data: messages } }) : r.fallback());
  let apiCalls: string[] = [];
  page.on('request', r => { const u = new URL(r.url()); if (u.pathname.startsWith('/api/')) apiCalls.push(`${r.method()} ${u.pathname}`); });
  let errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message.slice(0, 160)));
  let downloads = 0; page.on('download', () => { downloads++; });

  const routes = new Map<string, string>();
  for (const [p, tab] of Object.entries(routeTabs)) if (canAccessTab(role, tab) && !routes.has(tab) && !p.startsWith('/admin/')) routes.set(tab, p);
  for (const [tab, route] of routes) {
    if (onlyRoutes && !onlyRoutes.includes(route)) continue;
    const load = async () => {
      await page.goto(BASE + route);
      await page.locator(`main#main-content[data-page="${tab}"]`).waitFor({ timeout: 25000 });
      await page.waitForTimeout(1200);
    };
    try { await load(); } catch { results.push({ role, route, button: '(page)', effect: 'page-did-not-load' }); continue; }
    // Tag every visible button with a stable key ("label#n") so it can be found again after a reload.
    const tagButtons = () => page.evaluate(() => {
      const seen = new Map<string, number>();
      return Array.from(document.querySelectorAll<HTMLButtonElement>('main#main-content button:not([disabled])'))
        .filter(b => { const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(b).visibility !== 'hidden'; })
        .map(b => {
          const label = (b.getAttribute('aria-label') || b.title || b.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 60) || '(icon button)';
          const n = (seen.get(label) || 0) + 1; seen.set(label, n);
          b.dataset.auditKey = `${label}#${n}`;
          return `${label}#${n}`;
        });
    });
    const labels: string[] = await tagButtons();
    const unique = labels.filter(l => l.endsWith('#1') && !l.startsWith('(icon button)')).slice(0, MAX_BUTTONS);
    for (const key of unique) {
      const label = key.replace(/#1$/, '');
      if (SKIP.test(label)) continue;
      await tagButtons();
      const button = page.locator(`[data-audit-key="${key.replace(/"/g, '\\"')}"]`).first();
      if (!(await button.count())) continue;
      await page.evaluate(() => { const a = (window as any).__audit; a.print = 0; a.dialogs = []; a.mutations = 0; });
      apiCalls = []; errors = []; downloads = 0;
      const urlBefore = page.url();
      let clickError = '';
      try { await button.click({ timeout: 3000 }); } catch (e) { clickError = String((e as Error).message).split('\n')[0]; }
      await page.waitForTimeout(700);
      const audit = await page.evaluate(() => (window as any).__audit);
      const effects: string[] = [];
      if (clickError) effects.push('click-failed');
      if (errors.length) effects.push('js-error');
      if (page.url() !== urlBefore) effects.push('navigated');
      if (audit.print) effects.push('print');
      if (downloads) effects.push('download');
      if (audit.dialogs.length) effects.push('dialog');
      if (apiCalls.length) effects.push('api');
      if (audit.mutations > 0) effects.push('dom');
      results.push({ role, route, button: label, effect: effects.join('+') || 'NO-EFFECT',
        detail: [clickError, ...errors, ...audit.dialogs, ...apiCalls.slice(0, 3)].filter(Boolean).join(' | ').slice(0, 300) });
      // Reset state when the click navigated, opened an overlay or errored.
      const overlay = await page.locator('[role="dialog"], [aria-modal="true"], .fixed.inset-0').filter({ visible: true }).count();
      if (page.url() !== urlBefore || overlay || errors.length || clickError) { try { await load(); } catch { break; } }
    }
    console.log(role, route, unique.length, 'buttons');
  }
  await context.close();
}
await browser.close();
fs.writeFileSync(path.join(outDir, 'clicks.json'), JSON.stringify(results, null, 1));
const bad = results.filter(r => /NO-EFFECT|js-error|click-failed|page-did-not-load/.test(r.effect));
console.log(`${results.length} buttons clicked, ${bad.length} need review → ${outDir}/clicks.json`);
