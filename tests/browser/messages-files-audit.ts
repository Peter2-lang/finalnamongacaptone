import { chromium } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { fixture } from './support/sessionFixture';
// Messages: attach files and send, open a received file, delete for me / for everyone;
// landing page CMS sections are a dropdown.
const base = process.argv[2] || 'http://127.0.0.1:4173';
const out = process.argv[3] || '/tmp/printcheck';
writeFileSync('/tmp/printcheck/memo.pdf', '%PDF-1.4\n% test\n');
writeFileSync('/tmp/printcheck/photo.png', Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'));
writeFileSync('/tmp/printcheck/tool.exe', 'MZ');
const me = '00000000-0000-4000-8000-000000000001';
let messages: any[] = [
  { id: 'm-other', senderId: 'someone-else', senderName: 'Brgy. Bugho Focal', senderRole: 'focal', targetBarangay: 'Bugho', recipientBarangay: 'Bugho', subject: 'Inventory report', title: 'Inventory report', body: 'Attached is our report.', content: 'Attached is our report.', priority: 'normal', readBy: [], isRead: false, timestamp: '2026-12-18T02:00:00Z', createdAt: '2026-12-18T02:00:00Z', attachments: [{ id: 'f1', name: 'bugho-inventory.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', size: 24576, path: 'message-files/someone-else/u-bugho-inventory.xlsx' }] },
];
const posted: any[] = []; const deleted: string[] = []; let fileUrlAsked = '';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1366, height: 900 } });
const page = await context.newPage();
await page.addInitScript('window.__name=(f)=>f;');
const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
await fixture(page, 'admin', { records: [] });
await page.route(/\/api\/storage\/upload-url$/, async r => { const b = r.request().postDataJSON(); await r.fulfill({ json: { success: true, bucket: 'documents', filePath: `message-files/${me}/uuid-${b.fileName}`, token: 't' } }); });
await page.route(/\/api\/messages\/[^/]+\/files\/[^/]+$/, async r => { fileUrlAsked = new URL(r.request().url()).pathname; await r.fulfill({ json: { success: true, data: { url: `${base}/icon.svg`, name: 'bugho-inventory.xlsx' } } }); });
await page.route(/\/api\/messages(\/[^/?]+)?(\?.*)?$/, async r => {
  const req = r.request(); const url = new URL(req.url());
  if (req.method() === 'GET') return r.fulfill({ json: { success: true, data: messages } });
  if (req.method() === 'POST') { const body = req.postDataJSON(); posted.push(body); const saved = { ...body, id: 'm-mine', senderId: me, readBy: [] }; messages = [saved, ...messages]; return r.fulfill({ status: 201, json: { success: true, data: saved } }); }
  if (req.method() === 'DELETE') { deleted.push(url.pathname + url.search); return r.fulfill({ json: { success: true } }); }
  return r.fulfill({ json: { success: true } });
});
await page.goto(base + '/messages'); await page.waitForTimeout(4500);

// attach (one refused), send
await page.locator('#message-file-input').setInputFiles(['/tmp/printcheck/memo.pdf', '/tmp/printcheck/photo.png', '/tmp/printcheck/tool.exe']);
console.log('files listed:', await page.getByRole('list', { name: 'Files to send' }).locator('li').count(), '| refusal shown:', await page.getByText(/tool\.exe" is not a supported file/).count() > 0);
await page.getByPlaceholder(/ASF Biosecurity Advisory/).fill('Files for review');
await page.getByRole('button', { name: /Send Dispatch/ }).click(); await page.waitForTimeout(1500);
const sent = posted[0];
console.log('sent attachments:', JSON.stringify(sent?.attachments?.map((f: any) => [f.name, f.mimeType, f.path])));
console.log('compose cleared:', await page.getByRole('list', { name: 'Files to send' }).count() === 0);
await page.screenshot({ path: `${out}/messages-sent.png` });

// my message: both delete buttons
console.log('my message delete buttons:', await page.getByRole('button', { name: 'Delete for me' }).count(), await page.getByRole('button', { name: 'Delete for everyone' }).count());
await page.getByRole('button', { name: 'Delete for everyone' }).click();
await page.getByRole('button', { name: 'Delete', exact: true }).click(); await page.waitForTimeout(800);

// received message: open file, delete for me
await page.getByText('Inventory report').first().click(); await page.waitForTimeout(500);
console.log('received files shown:', await page.getByText('bugho-inventory.xlsx').count() > 0, '| delete for everyone offered (admin):', await page.getByRole('button', { name: 'Delete for everyone' }).count());
const [popup] = await Promise.all([context.waitForEvent('page', { timeout: 5000 }).catch(() => null), page.getByRole('button', { name: /^Open$/ }).first().click()]);
await page.waitForTimeout(500);
console.log('file link requested:', fileUrlAsked, '| opened:', Boolean(popup));
await page.getByRole('button', { name: 'Delete for me' }).click();
await page.getByRole('button', { name: 'Delete', exact: true }).click(); await page.waitForTimeout(800);
console.log('delete calls:', deleted, '| inbox now empty:', await page.getByText('No dispatches found.').count() > 0);

// CMS dropdown
await page.goto(base + '/landing_settings'); await page.waitForTimeout(4000);
const section = page.getByLabel('Landing page section');
console.log('cms dropdown:', await section.count(), '| options:', await section.locator('option').count());
if (await section.count()) { await section.selectOption('hero'); await page.waitForTimeout(400); console.log('hero chosen:', await section.inputValue()); }
console.log('errors:', errors.filter(e => !/auditfixture|websocket/i.test(e)).slice(0, 3));
await browser.close();
