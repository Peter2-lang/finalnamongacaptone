import { expect, test, type Page } from '@playwright/test';

// 1x1 PNG
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

const template = {
  id: 'tpl-canipaan', name: 'Barangay Canipaan Certification of Live Pig Sale', barangay: 'Canipaan',
  documentType: 'Barangay Certification', documentTitle: 'BARANGAY CERTIFICATION', titleFont: 'serif_bold', language: 'english',
  pageSize: 'A4', orientation: 'portrait',
  header: { countryText: 'Republic of the Philippines', provinceText: 'Province of Southern Leyte', municipalityText: 'MUNICIPALITY OF HINUNANGAN', barangayText: 'BARANGAY CANIPAAN', borderStyle: 'single' },
  logos: [{ id: 'logo-1', type: 'barangay', position: 'left', barangayName: 'CANIPAAN', widthPx: 75, heightPx: 75, order: 1, visible: true }],
  watermark: { enabled: false, type: 'municipality', opacity: 0.12, position: 'center', size: 'large' },
  bodyTemplate: 'TO WHOM IT MAY CONCERN:\n\nTHIS IS TO CERTIFY that {{farmer_name}}, a resident of {{purok}}, Barangay Canipaan, Hinunangan.\n\nComm. Tax Cert. No.: {{ctc_number}}',
  signatories: [{ id: 's1', name: 'HON. FELMAR B. SISICAN', position: 'PUNONG BARANGAY', order: 1 }, { id: 's2', name: '', position: 'OWNER', order: 2 }],
  receipt: { showReceiptBox: true, formatStyle: 'standard' }, isActive: true, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
};

async function mountEditor(page: Page) {
  await page.route('**/api/module-data/certificate_templates', route => route.fulfill({ json: { success: true, data: [template] } }));
  // Storage cannot prepare uploads (the live failure).
  await page.route('**/api/storage/upload-url', route => route.fulfill({ status: 503, json: { success: false, error: 'Unable to prepare a Storage upload.' } }));
  await page.route('**/api/**', route => route.fallback());
  await page.route(/\/api\/(?!module-data\/certificate_templates|storage\/upload-url)/, route => route.fulfill({ json: { success: true, data: {}, settings: {} } }));
  await page.goto('/tests/browser/component-harness.html');
  await page.waitForFunction(() => Boolean((window as any).auditCreateRoot));
  await page.evaluate(async tpl => {
    const load = (p: string) => import(/* @vite-ignore */ p);
    const React = (window as any).auditReact;
    const { CertificateTemplateEditor } = await load('/src/components/certificate/CertificateTemplateEditor.tsx');
    const saved: any[] = [];
    (window as any).savedTemplates = saved;
    const host = document.createElement('div');
    host.style.height = '900px';
    document.body.replaceChildren(host);
    (window as any).auditCreateRoot(host).render(React.createElement(CertificateTemplateEditor, {
      initialTemplate: tpl, userRole: 'admin',
      onSave: async (t: any) => { saved.push(t); return { ...t, updatedAt: new Date().toISOString() }; },
    }));
  }, template);
  await expect(page.getByText('BARANGAY CANIPAAN').first()).toBeVisible({ timeout: 15000 });
}

test('logo upload still works when Storage is unavailable, and the template saves with it', async ({ page }, info) => {
  test.skip(info.project.name === 'mobile', 'Same component; covered on desktop.');
  await mountEditor(page);
  await page.getByRole('button', { name: '2. Header & Logos' }).click();
  // The barangay seal select matches the stored name regardless of letter case.
  await expect(page.locator('select:has(option:text("Same as the certificate"))').first()).toHaveValue('Canipaan');
  await page.locator('input[type="file"][accept="image/*"]').first().setInputFiles({ name: 'seal.png', mimeType: 'image/png', buffer: PNG });
  await expect(page.getByText('Custom Image Attached').first()).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'kept inside this template' })).toBeVisible();
  await page.getByRole('button', { name: 'Save Template' }).first().click();
  await expect.poll(() => page.evaluate(() => (window as any).savedTemplates.length)).toBe(1);
  const logoUrl = await page.evaluate(() => (window as any).savedTemplates[0].logos[0].customUrl);
  expect(logoUrl).toMatch(/^data:image\/png;base64,/);
});

test('printing a template prints a clean fill-in form', async ({ page }, info) => {
  test.skip(info.project.name === 'mobile', 'Same component; covered on desktop.');
  await mountEditor(page);
  const preview = page.locator('[data-print-document="certificate-template-preview"]');
  await expect(preview.getByText(/Template preview/i)).toBeVisible();
  await expect(preview).not.toContainText('{{');
  await expect(preview).toContainText('a resident of ________________, Barangay Canipaan');
  await page.emulateMedia({ media: 'print' });
  await expect(preview.getByText(/Template preview/i)).toBeHidden();
  await page.emulateMedia({ media: 'screen' });
});

test('a template can be reused for all barangays or chosen barangays', async ({ page }, info) => {
  test.skip(info.project.name === 'mobile', 'Same component; covered on desktop.');
  await mountEditor(page);
  await page.getByRole('button', { name: 'Use in Other Barangays' }).click();
  const dialog = page.getByRole('dialog', { name: /Use .* in other barangays/ });
  await dialog.getByRole('radio', { name: /Separate copy/ }).check();
  await dialog.getByRole('checkbox', { name: 'Nava' }).check();
  await dialog.getByRole('checkbox', { name: 'Ambacon' }).check();
  await dialog.getByRole('button', { name: 'Save 2 copies' }).click();
  await expect(dialog).toBeHidden();
  const saved = await page.evaluate(() => (window as any).savedTemplates);
  expect(saved.map((t: any) => t.barangay)).toEqual(['Nava', 'Ambacon']);
  expect(saved[0].name).toBe('Barangay Nava Certification of Live Pig Sale');
  expect(saved[0].bodyTemplate).toContain('Barangay Nava, Hinunangan');
  expect(saved[0].signatories[0].name).toBe('');
  await expect(page.getByRole('status').filter({ hasText: '2 templates saved' })).toBeVisible();

  await page.getByRole('button', { name: 'Use in Other Barangays' }).click();
  await dialog.getByRole('radio', { name: /All barangays/ }).check();
  await dialog.getByRole('button', { name: 'Save for all barangays' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).savedTemplates.length)).toBe(3);
  const shared = await page.evaluate(() => (window as any).savedTemplates[2]);
  expect(shared.barangay).toBe('All');
  expect(shared.bodyTemplate).toContain('Barangay {{barangay}}, Hinunangan');
});
