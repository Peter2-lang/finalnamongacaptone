import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { BARANGAY_SALE_TRANSPORT_TEMPLATES as templates, DOCUMENT_TYPE_OPTIONS, INITIAL_CERTIFICATE_TEMPLATES } from './certificateTemplates.ts';
import { isCertificateTemplateIssuable } from '../utils/certificateTemplateFilters.ts';
import { computeTotalPrice, formatIssuedDayLong, numberToWords, replaceTemplatePlaceholders } from '../utils/templateReplacer.ts';

const migration = fs.readFileSync(
  new URL('../../supabase/migrations/20261217000000_barangay_sale_transport_certificate_templates.sql', import.meta.url),
  'utf8',
);
const quoted = [...migration.matchAll(/\$tpl\$([\s\S]*?)\$tpl\$/g)].map(match => match[1]);

test('migration seeds the four barangay formats exactly as defined in code', () => {
  assert.equal(quoted.length, templates.length * 4);
  templates.forEach((template, index) => {
    const [code, name, body, data] = quoted.slice(index * 4, index * 4 + 4);
    const { id, name: templateName, bodyTemplate, ...templateData } = template;
    assert.equal(code, id);
    assert.equal(name, templateName);
    assert.equal(body, bodyTemplate);
    assert.deepEqual(JSON.parse(data), JSON.parse(JSON.stringify(templateData)));
  });
});

test('templates are registered, scoped to their barangay and issuable', () => {
  assert.deepEqual(templates.map(template => template.barangay), ['Canipaan', 'Manalog', 'Manlico', 'Pondol']);
  for (const template of templates) {
    assert.ok(INITIAL_CERTIFICATE_TEMPLATES.includes(template));
    assert.ok(DOCUMENT_TYPE_OPTIONS.includes(template.documentType));
    assert.equal(isCertificateTemplateIssuable(template), true);
    assert.ok(template.signatories.some(signatory => /punong barangay/i.test(signatory.position)));
  }
});

test('every placeholder has a value source from the certificate form', () => {
  const formKeys = new Set(['resident_name', 'barangay', 'number_of_pigs', 'number_of_pigs_words', 'buyer_name', 'buyer_address',
    'destination', 'price_per_kilo', 'date_issued_long', 'total_price']);
  for (const template of templates) {
    const fieldKeys = new Set((template.templateFields || []).map(field => field.key));
    const text = [template.bodyTemplate, ...template.signatories.map(signatory => signatory.name)].join('\n');
    for (const [, key] of text.matchAll(/\{\{(\w+)\}\}/g)) {
      assert.ok(formKeys.has(key) || fieldKeys.has(key), `${template.id}: no value source for {{${key}}}`);
    }
  }
});

test('Pondol certificate reproduces the issued document values', () => {
  const pondol = templates.find(template => template.id === 'tpl-pondol-sale')!;
  const text = replaceTemplatePlaceholders(pondol.bodyTemplate, {
    resident_name: 'Sample Owner', barangay: 'Pondol', purok: 'Purok Nangka', swine_class: 'fattening',
    number_of_pigs: 5, buyer_name: 'Sample Buyer', buyer_address: 'Pastrana Leyte', destination: 'Pastrana Leyte',
    price_per_kilo: '120', total_kgs: '397', date_issued: '2026-12-10',
  });
  assert.match(text, /owner of FIVE \(5\) live pig \(fattening\)/);
  assert.match(text, /TOTAL PRICE: ₱47,640\.00/);
  assert.match(text, /ISSUED this 10th day of December, 2026 at Pondol/);
  assert.doesNotMatch(text, /\{\{/);
});

test('wording helpers', () => {
  assert.equal(numberToWords(11), 'ELEVEN');
  assert.equal(numberToWords(23), 'TWENTY-THREE');
  assert.equal(numberToWords(105), 'ONE HUNDRED FIVE');
  assert.equal(numberToWords('x'), '');
  assert.equal(formatIssuedDayLong('2026-12-01'), '1st day of December, 2026');
  assert.equal(formatIssuedDayLong('2026-12-12'), '12th day of December, 2026');
  assert.equal(formatIssuedDayLong('2026-12-22'), '22nd day of December, 2026');
  assert.equal(formatIssuedDayLong('December 14, 2026'), '14th day of December, 2026');
  assert.equal(computeTotalPrice('₱120.00 kilo', '397'), '₱47,640.00');
  assert.equal(computeTotalPrice('', '397'), '');
});
