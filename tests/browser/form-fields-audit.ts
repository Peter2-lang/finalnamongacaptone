import { chromium } from '@playwright/test';
import { fixture } from './support/sessionFixture';
import { INITIAL_REGISTRY_FORM_SCHEMA } from '../../src/data/initialFormSchema';
// One Breed / one Sex, no RSBSA, no locked ear-tag box in the entry form, no duplicate fields in record views.
const base = process.argv[2] || 'http://127.0.0.1:4173';
const saved = { ...INITIAL_REGISTRY_FORM_SCHEMA, sections: INITIAL_REGISTRY_FORM_SCHEMA.sections.map(s => ({ ...s, fields: s.fields.map(f =>
  f.id === 'fld_breed' ? { ...f, label: 'Swine Breed' } : f.id === 'fld_gender' ? { ...f, label: 'Gender / Castration Status' } : f.id === 'fld_rsbsa_id' ? { ...f, visible: true } : f) })) };
const id = '00000000-0000-4000-8000-000000000001';
const records = [{ id, farmerId: id, pigIdTag: 'HIN-2026-0001', earTagNo: 'HIN-2026-0001', farmerName: 'JUAN DELA CRUZ', farmerContact: '09171234567', rsbsaId: '08-64-08-001-000123', barangay: 'Otama', breed: 'Large White', gender: 'castrated', swineType: 'grower', status: 'healthy', isArchived: false, birthDate: '2026-07-01', registeredAt: '2026-12-16T00:00:00Z', latitude: 10.36, longitude: 125.2 }];
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
const errors: string[] = [];
async function open(path: string, width = 1280) {
  const page = await (await browser.newContext({ serviceWorkers: 'block', viewport: { width, height: 900 } })).newPage();
  await page.addInitScript('window.__name=(f)=>f;');
  await page.addInitScript(s => localStorage.setItem('da_hinunangan_registry_form_schema_v1', JSON.stringify(s)), saved);
  page.on('pageerror', e => errors.push(e.message));
  await fixture(page, 'admin', { records });
  await page.route(/\/api\/(registry-schema|admin\/registry-form-schema)/, r => r.fulfill({ json: { success: true, data: saved, schema: saved } }));
  await page.goto(base + path); await page.waitForTimeout(5000);
  return page;
}
const count = (text: string, re: RegExp) => (text.match(re) || []).length;
const form = await open('/add_swine');
const ft = await form.locator('main').innerText();
console.log('FORM  rsbsa:', count(ft, /RSBSA/gi), '| "Swine Breed":', count(ft, /Swine Breed/g), '| "Gender / Castration":', count(ft, /Gender \/ Castration/g), '| Breed labels:', count(ft, /^Breed\b/gm), '| Sex labels:', count(ft, /^Sex\b/gm), '| locked ear tag box:', count(ft, /Locked & Immutable/g));
const rec = await open(`/records?ui_record=${id}`);
const dt = await rec.locator('[role="dialog"]').last().innerText().catch(() => '');
await rec.screenshot({ path: '/tmp/details.png', fullPage: false });
console.log('DETAILS  rsbsa:', count(dt, /RSBSA/gi), '| Breed:', count(dt, /^(Swine )?Breed$/gim), '| Sex/Gender:', count(dt, /^(Sex|Gender \/ Castration Status)$/gim), '| Date of Birth / Birth Date:', count(dt, /^(Date of Birth|Estimated Farrowing \/ Birth Date)$/gim));
const phone = await open('/records', 390);
const summaries = phone.locator('details summary');
console.log('card details elements:', await summaries.count(), await summaries.allInnerTexts());
await phone.evaluate(() => document.querySelectorAll('details').forEach(d => (d as HTMLDetailsElement).open = true)); await phone.waitForTimeout(600);
const pt = await phone.locator('main').innerText();
console.log('CARD has "Swine type:"', pt.includes('Swine type:'));
console.log('CARD  rsbsa:', count(pt, /RSBSA/gi), '| "Date of birth" dup:', count(pt, /(Date of birth|Birth Date):/gi), '| contact dup:', count(pt, /(Farmer contact|Contact Number):/gi));
console.log('errors:', errors.filter(e => !/auditfixture|websocket/i.test(e)));
await browser.close();
