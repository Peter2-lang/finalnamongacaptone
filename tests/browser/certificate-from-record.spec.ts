import { expect, test } from '@playwright/test';
import { fixture } from './support/sessionFixture';

const farmerA = { farmerId: '00000000-0000-4000-8000-0000000000a1', farmerName: 'Farmer Alpha', farmerAddress: 'Purok 1, Ambacon', barangay: 'Ambacon' };
const farmerB = { farmerId: '00000000-0000-4000-8000-0000000000b1', farmerName: 'Farmer Bravo', farmerAddress: 'Purok 2, Ambacon', barangay: 'Ambacon' };
const base = { swineType: 'grower', status: 'healthy', isSynced: true, registeredAt: '2026-09-01', birthDate: '2026-08-01' };
const records = [
  { ...base, ...farmerA, id: '00000000-0000-4000-8000-000000000a01', pigIdTag: 'HIN-2026-0101', earTagNo: 'HIN-2026-0101', breed: 'Landrace', gender: 'female' },
  { ...base, ...farmerB, id: '00000000-0000-4000-8000-000000000b01', pigIdTag: 'HIN-2026-0201', earTagNo: 'HIN-2026-0201', breed: 'Duroc', gender: 'male', estimatedPricePhp: 12000 },
  { ...base, ...farmerB, id: '00000000-0000-4000-8000-000000000b02', pigIdTag: 'HIN-2026-0202', earTagNo: 'HIN-2026-0202', breed: 'Duroc', gender: 'female' },
];
const template = {
  id: 'tpl-cert-1', name: 'Hinunangan Barangay Certification', barangay: 'All', isActive: true,
  documentType: 'Barangay Certification', documentTitle: 'BARANGAY CERTIFICATION', pageSize: 'A4', orientation: 'portrait',
  header: { countryText: 'Republic of the Philippines', provinceText: 'PROVINCE OF SOUTHERN LEYTE', municipalityText: 'Municipality of Hinunangan', borderStyle: 'single' },
  logos: [], watermark: { enabled: false, type: 'municipality', opacity: 0.12, position: 'center', size: 'large' },
  bodyTemplate: 'This is to certify that {{farmer_name}} of Barangay {{barangay}}, residing at {{farmer_address}}, Comm. Tax Cert. {{ctc_number}}, Purok {{purok}}.', signatories: [],
  receipt: { showReceiptBox: false, formatStyle: 'standard' }, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
};

test('Generate Certificate opens the issuing form filled from that farmer and swine', async ({ page }, info) => {
  test.skip(info.project.name === 'mobile', 'Same flow; covered on desktop.');
  await fixture(page, 'admin', { records, barangays: [{ id: 'b-1', name: 'Ambacon' }, { id: 'b-2', name: 'Calag-itan' }] });
  await page.route('**/api/module-data/certificate_templates', route =>
    route.request().method() === 'GET' ? route.fulfill({ json: { success: true, data: [template] } }) : route.fallback(),
  );

  await page.goto('/records');
  await page.getByRole('button', { name: 'Actions for HIN-2026-0201', exact: true }).filter({ visible: true }).first().click();
  await page.getByRole('menuitem', { name: 'Generate Certificate' }).click();

  const save = page.getByRole('button', { name: /Save & Print Immediately/ });
  await expect(save).toBeVisible({ timeout: 15000 });
  await expect(page.getByPlaceholder('Address from the farmer record')).toHaveValue('Purok 2, Ambacon');
  await expect(page.getByRole('combobox', { name: 'Barangay of Origin' })).toHaveValue('Ambacon');
  // Only the swine that was clicked is selected, not the farmer's other swine or another farmer's.
  await expect(page.getByRole('checkbox', { name: /HIN-2026-0201/ })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: /HIN-2026-0202/ })).not.toBeChecked();
  await expect(page.getByRole('checkbox', { name: /HIN-2026-0101/ })).toHaveCount(0);
  await page.screenshot({ path: 'test-results/certificate-from-record.png' });

  // Closing the form without issuing still leaves a printable certificate with this farmer's details.
  await page.getByRole('button', { name: 'Cancel' }).click();
  const printButton = page.getByRole('button', { name: 'Print Document' });
  await expect(printButton).toBeEnabled();
  const certificate = page.locator('[data-print-document="certificate"]');
  await expect(certificate).toContainText('This is to certify that Farmer Bravo of Barangay Ambacon, residing at Purok 2, Ambacon, Comm. Tax Cert. ________________, Purok ________________.');
  await expect(certificate).not.toContainText(/not an issued certificate|\{\{/i);
  await page.evaluate(() => { (window as any).printed = 0; window.print = () => { (window as any).printed++; }; });
  await printButton.click();
  await expect.poll(() => page.evaluate(() => (window as any).printed)).toBe(1);
  await expect(page.getByRole('button', { name: 'Download PDF' })).toBeEnabled();

  // Opening the issuing form again keeps this farmer's swine selected, and every placeholder of the
  // template gets an input plus a checklist of what is still empty.
  await page.getByRole('button', { name: 'Issue Official Certificate' }).click();
  await expect(page.getByRole('checkbox', { name: /HIN-2026-0201/ })).toBeChecked();
  const needed = page.getByLabel('Details this certificate needs');
  await expect(needed).toContainText('still needs');
  await expect(needed).toContainText('CTC number');
  await page.getByPlaceholder('Enter purok').fill('3');
  await page.getByPlaceholder('Enter ctc number').fill('CTC-123');
  await expect(needed.getByText('✓ Purok')).toBeVisible();
  await page.keyboard.press('Escape');
});

const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const barangayTemplate = (name: string, captain: string, format: string) => ({
  ...template, id: `tpl-${name.toLowerCase()}`, name: `Barangay ${name} ${format}`, barangay: name,
  header: { ...template.header, barangayText: `BARANGAY ${name.toUpperCase()}` },
  logos: [{ id: `logo-${name}`, type: 'barangay', position: 'left', barangayName: name, customUrl: `${PIXEL}#${name}`, widthPx: 70, heightPx: 70, order: 1, visible: true }],
  signatories: [{ id: `sig-${name}`, name: captain, position: 'Punong Barangay', order: 1 }],
  bodyTemplate: `Resident of Barangay {{barangay}}. DONE at Barangay ${name}, Hinunangan.`,
});

test('the barangay filter decides which barangay every certificate is for', async ({ page }, info) => {
  test.skip(info.project.name === 'mobile', 'Same flow; covered on desktop.');
  await fixture(page, 'admin', { records, barangays: [{ id: 'b-1', name: 'Ambacon' }, { id: 'b-2', name: 'Canipaan' }, { id: 'b-3', name: 'Manalog' }] });
  await page.route('**/api/module-data/certificate_templates', route =>
    route.request().method() === 'GET' ? route.fulfill({ json: { success: true, data: [
      barangayTemplate('Canipaan', 'HON. SISICAN', 'Pig Sale'), barangayTemplate('Manalog', 'HON. MARIANO', 'Hog Transport'),
    ] } }) : route.fallback(),
  );
  await page.goto('/certificate');
  const certificate = page.locator('[data-print-document="certificate"]');
  const filter = page.getByRole('combobox', { name: 'Filter templates by barangay' });
  await expect(certificate).toContainText('BARANGAY CANIPAAN');

  // A barangay with its own template: that template, its seal and its officials.
  await filter.selectOption('Manalog');
  await expect(certificate).toContainText('BARANGAY MANALOG');
  await expect(certificate).toContainText('HON. MARIANO');
  // The other format is available to Manalog too, with Manalog's seal and official.
  await page.getByTitle('Barangay Manalog Hog Transport').selectOption('tpl-canipaan');
  await expect(certificate).toContainText('Resident of Barangay Manalog. DONE at Barangay Manalog, Hinunangan.');
  await expect(certificate).toContainText('HON. MARIANO');
  await expect(certificate.locator('img').first()).toHaveAttribute('src', /#Manalog$/);
  await expect(certificate).not.toContainText(/canipaan|sisican/i);

  // A barangay without a template: same format under its own name, unknown details left blank.
  await filter.selectOption('Ambacon');
  await expect(certificate).toContainText('BARANGAY AMBACON');
  await expect(certificate).toContainText('DONE at Barangay Ambacon, Hinunangan.');
  await expect(certificate).not.toContainText(/canipaan|sisican|manalog|mariano/i);
  await expect(page.getByText('Not saved yet for Barangay Ambacon: barangay logo, Punong Barangay.')).toBeVisible();
  await page.screenshot({ path: 'test-results/certificate-barangay-filter.png' });

  // Issuing starts from the previewed barangay and format, and is never blocked by "no templates".
  await page.getByRole('button', { name: 'Issue Official Certificate' }).click();
  await expect(page.getByRole('button', { name: /Save & Issue Certificate/ })).toBeVisible();
  const origin = page.getByRole('combobox', { name: 'Barangay of Origin' });
  await expect(origin).toHaveValue('Ambacon');
  await origin.selectOption('Manalog');
  await page.getByRole('button', { name: 'Preview Document' }).click();
  const issuing = page.locator('[data-print-document="certificate"]').last();
  await expect(issuing).toContainText('BARANGAY MANALOG');
  await expect(issuing).toContainText('HON. MARIANO');
  await expect(issuing).not.toContainText(/ambacon|canipaan/i);
});

test('without a filter each template shows its own barangay, also after deleting the selected one', async ({ page }, info) => {
  test.skip(info.project.name === 'mobile', 'Same flow; covered on desktop.');
  await fixture(page, 'admin', { records, barangays: [{ id: 'b-1', name: 'Ambacon' }] });
  await page.route('**/api/module-data/certificate_templates', route =>
    route.request().method() === 'GET' ? route.fulfill({ json: { success: true, data: [
      barangayTemplate('Canipaan', 'HON. SISICAN', 'Pig Sale'), barangayTemplate('Manalog', 'HON. MARIANO', 'Hog Transport'),
    ] } }) : route.fallback(),
  );
  await page.route('**/api/certificate-templates/*', route => route.fulfill({ json: { success: true } }));
  await page.goto('/certificate');
  const certificate = page.locator('[data-print-document="certificate"]');
  await page.getByTitle('Barangay Canipaan Pig Sale').selectOption('tpl-manalog');
  await expect(certificate).toContainText('BARANGAY MANALOG');
  await page.getByText('Template actions').click();
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Delete this template' }).click();
  await expect(certificate).toContainText('BARANGAY CANIPAAN');
  await expect(certificate).toContainText('HON. SISICAN');
});

const serveTemplates = async (page: import('@playwright/test').Page, list: any[]) => {
  const saved: any[] = [];
  await page.route('**/api/module-data/certificate_templates', route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { success: true, data: [...saved, ...list.filter(item => !saved.some(copy => copy.id === item.id))] } });
    const data = route.request().postDataJSON().data;
    saved.unshift(data);
    return route.fulfill({ json: { success: true, data } });
  });
  // Storage is not available here, so an uploaded logo is kept inside the template.
  await page.route('**/api/storage/upload-url', route => route.fulfill({ status: 503, json: { success: false, error: 'Unable to prepare a Storage upload.' } }));
  return saved;
};
const uploadSealAndSave = async (page: import('@playwright/test').Page) => {
  const editor = page.getByRole('dialog', { name: 'Edit certificate template' });
  await expect(editor.getByText('BARANGAY AMBACON').first()).toBeVisible();
  await editor.locator('input[type="file"][accept="image/*"]').first().setInputFiles({ name: 'seal.png', mimeType: 'image/png', buffer: PNG });
  await expect(editor.getByText('Custom Image Attached').first()).toBeVisible();
  await editor.getByRole('button', { name: 'Save Template' }).first().click();
  await expect(editor).toHaveCount(0);
};

test('a focal person sees only their barangay and can edit its certificate and logo', async ({ page }, info) => {
  test.skip(info.project.name === 'mobile', 'Same flow; covered on desktop.');
  await fixture(page, 'focal', { records, barangays: [{ id: 'b-1', name: 'Ambacon' }] });
  // As the server sends it to a focal person: Canipaan's format shown for Ambacon.
  const received = { ...barangayTemplate('Ambacon', '', 'Pig Sale'), id: 'tpl-canipaan', basedOnTemplateId: 'tpl-canipaan' };
  received.logos = received.logos.map(logo => ({ ...logo, customUrl: '' }));
  const saved = await serveTemplates(page, [received]);
  await page.goto('/certificate');
  const filter = page.getByRole('combobox', { name: 'Filter templates by barangay' });
  await expect(filter).toHaveValue('Ambacon');
  await expect(filter).toBeDisabled();
  const certificate = page.locator('[data-print-document="certificate"]');
  await expect(certificate).toContainText('DONE at Barangay Ambacon, Hinunangan.');
  await page.screenshot({ path: 'test-results/certificate-focal.png' });

  await page.getByRole('button', { name: 'Edit Layout / Logos' }).click();
  const headerName = page.getByLabel('Barangay Name in Header');
  await expect(headerName).toHaveValue('BARANGAY AMBACON');
  await expect(headerName).not.toBeEditable();
  await page.screenshot({ path: 'test-results/certificate-focal-editor.png' });
  await uploadSealAndSave(page);
  expect(saved).toHaveLength(1);
  expect(saved[0].header.barangayText).toBe('BARANGAY AMBACON');
  expect(saved[0]).toMatchObject({ barangay: 'Ambacon', basedOnTemplateId: 'tpl-canipaan' });
  expect(saved[0].id).not.toBe('tpl-canipaan');
  expect(saved[0].logos[0]).toMatchObject({ type: 'barangay' });
  await expect(certificate.locator('img').first()).toHaveAttribute('src', /^data:image\/png/);

  // Editing again changes that same copy.
  await page.getByRole('button', { name: 'Edit Layout / Logos' }).click();
  await uploadSealAndSave(page);
  expect(saved[0].id).toBe(saved[1].id);
});

test('an administrator editing a filtered preview saves a copy for that barangay, not the original', async ({ page }, info) => {
  test.skip(info.project.name === 'mobile', 'Same flow; covered on desktop.');
  await fixture(page, 'admin', { records, barangays: [{ id: 'b-1', name: 'Ambacon' }] });
  const saved = await serveTemplates(page, [barangayTemplate('Canipaan', 'HON. SISICAN', 'Pig Sale')]);
  await page.goto('/certificate');
  await page.getByRole('combobox', { name: 'Filter templates by barangay' }).selectOption('Ambacon');
  await page.getByRole('button', { name: 'Edit Layout / Logos' }).click();
  await expect(page.getByLabel('Barangay Name in Header')).toBeEditable();
  await uploadSealAndSave(page);
  expect(saved[0]).toMatchObject({ barangay: 'Ambacon', basedOnTemplateId: 'tpl-canipaan' });
  expect(saved[0].id).not.toBe('tpl-canipaan');
  const certificate = page.locator('[data-print-document="certificate"]');
  await expect(certificate).toContainText('BARANGAY AMBACON');
  // Canipaan's certificate is unchanged.
  await page.getByRole('combobox', { name: 'Filter templates by barangay' }).selectOption('Canipaan');
  await expect(certificate).toContainText('HON. SISICAN');
  await expect(certificate.locator('img').first()).toHaveAttribute('src', /#Canipaan$/);
});

test('an administrator can delete a certificate template', async ({ page }, info) => {
  test.skip(info.project.name === 'mobile', 'Same flow; covered on desktop.');
  await fixture(page, 'admin', { records, barangays: [{ id: 'b-1', name: 'Ambacon' }] });
  const second = { ...template, id: 'tpl-cert-2', name: 'Second template' };
  let deleted = '';
  await page.route('**/api/module-data/certificate_templates', route =>
    route.request().method() === 'GET' ? route.fulfill({ json: { success: true, data: deleted ? [second] : [template, second] } }) : route.fallback(),
  );
  await page.route('**/api/certificate-templates/*', route => {
    deleted = decodeURIComponent(route.request().url().split('/').pop() || '');
    return route.fulfill({ json: { success: true } });
  });
  await page.goto('/certificate');
  await page.getByText('Template actions').click();
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Delete this template' }).click();
  await expect.poll(() => deleted).not.toBe('');
  await expect(page.getByText(/Template ".*" deleted\./)).toBeVisible();
});

// 1x1 PNG
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

test('print logos can be added from an image link as well as an upload', async ({ page }, info) => {
  test.skip(info.project.name === 'mobile', 'Same component; covered on desktop.');
  await page.route('**/api/**', route => route.fulfill({ json: { success: true, data: {}, settings: {} } }));
  await page.route('https://images.example.org/**', route =>
    route.fulfill({ status: 200, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: PNG }),
  );
  await page.goto('/tests/browser/component-harness.html');
  await page.waitForFunction(() => Boolean((window as any).auditCreateRoot));
  await page.evaluate(async () => {
    const load = (p: string) => import(/* @vite-ignore */ p);
    const React = (window as any).auditReact;
    const { PrintLogoManager } = await load('/src/components/common/PrintLogoManager.tsx');
    const host = document.createElement('div');
    document.body.replaceChildren(host);
    (window as any).auditCreateRoot(host).render(React.createElement(PrintLogoManager, { isOpen: true, onClose: () => {}, canEdit: true }));
  });
  const dialog = page.getByRole('dialog', { name: 'Logos on printed documents' });
  await expect(dialog.getByRole('button', { name: /Add logo/ })).toBeVisible();
  const before = await dialog.locator('li').count();
  await dialog.getByLabel('Image link').last().fill('http://images.example.org/seal.png');
  await dialog.getByRole('button', { name: 'Use link' }).last().click();
  await expect(dialog.getByRole('alert').first()).toContainText('https://');
  await dialog.getByLabel('Image link').last().fill('https://images.example.org/da-seal.png');
  await dialog.getByRole('button', { name: 'Use link' }).last().click();
  await expect(dialog.locator('li')).toHaveCount(before + 1);
  await expect(dialog.locator('li').last().getByRole('textbox', { name: 'Name' })).toHaveValue('da-seal');
  // Copied into the document, so it keeps printing even if the other site changes.
  await expect(dialog.locator('li').last().locator('img').first()).toHaveAttribute('src', /^data:image\//);
  await expect(dialog.getByRole('button', { name: 'Save logos' })).toBeEnabled();
});
