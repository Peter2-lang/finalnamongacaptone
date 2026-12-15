import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DOCUMENT_TYPE_OPTIONS, INITIAL_CERTIFICATE_TEMPLATES, ORDINANCE_COMPLIANCE_CERTIFICATE_TEMPLATE as template } from './certificateTemplates.ts';
import { isCertificateTemplateIssuable } from '../utils/certificateTemplateFilters.ts';

const migration = fs.readFileSync(
  new URL('../../supabase/migrations/20261215010000_ordinance_compliance_certificate_template.sql', import.meta.url),
  'utf8',
);
const quoted = [...migration.matchAll(/\$tpl\$([\s\S]*?)\$tpl\$/g)].map(match => match[1]);

test('ordinance certificate migration matches the TypeScript template exactly', () => {
  const [code, name, body, data] = quoted;
  const { id, name: templateName, bodyTemplate, ...templateData } = template;
  assert.equal(code, id);
  assert.equal(name, templateName);
  assert.equal(body, bodyTemplate);
  assert.deepEqual(JSON.parse(data), JSON.parse(JSON.stringify(templateData)));
});

test('ordinance certificate is registered and ships as a non-issuable draft until approved', () => {
  assert.ok(DOCUMENT_TYPE_OPTIONS.includes(template.documentType));
  assert.ok(INITIAL_CERTIFICATE_TEMPLATES.some(item => item.id === template.id));
  assert.equal(isCertificateTemplateIssuable(template), false);
  assert.equal(isCertificateTemplateIssuable({ ...template, reviewStatus: 'approved' }), true);
});

test('every placeholder in the ordinance certificate body has a data source', () => {
  const registryKeys = new Set(['resident_name', 'barangay', 'number_of_pigs', 'swine_identification', 'purpose', 'date_issued']);
  const fieldKeys = new Set((template.templateFields || []).map(field => field.key));
  for (const [, key] of template.bodyTemplate.matchAll(/\{\{(\w+)\}\}/g)) {
    assert.ok(registryKeys.has(key) || fieldKeys.has(key), `No value source for {{${key}}}`);
  }
});
