import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import type { PoolClient } from 'pg';
import type { CertificateTemplate } from '../types';

process.env.DATABASE_URL = 'postgresql://test:test@127.0.0.1:5432/test';

const [{ pool }, { getCertificateTemplates, saveCertificateTemplate }] = await Promise.all([
  import('./index'),
  import('./certificateTemplates'),
]);

const now = '2026-01-01T00:00:00.000Z';
const legacyRow = {
  code: 'legacy-format',
  name: 'Legacy Barangay Record',
  template_body: 'Original saved text for {{farmer_name}}',
  template_data: {},
  css_styles: {},
  is_active: true,
  created_at: now,
  updated_at: now,
  barangay_id: 'barangay-ambacon',
  barangay_name: 'Ambacon',
  legacy_signatories: [{
    id: 'legacy-signatory',
    name: 'Authorized Officer',
    position: 'Punong Barangay',
    signatureImageUrl: null,
    order: 1,
  }],
};

const fullTemplate: CertificateTemplate = {
  id: 'new-template-id',
  name: 'New certification',
  barangay: 'All',
  documentType: 'Barangay Certification',
  documentTitle: 'Municipal certification',
  titleFont: 'serif_bold',
  language: 'english',
  pageSize: 'Folio',
  orientation: 'portrait',
  header: {
    countryText: 'Republic of the Philippines',
    provinceText: 'Province of Southern Leyte',
    municipalityText: 'Municipality of Hinunangan',
    barangayText: 'All Barangays',
  },
  logos: [],
  watermark: {
    enabled: false,
    type: 'municipality',
    opacity: 0.12,
    position: 'center',
    size: 'large',
  },
  bodyTemplate: 'Saved certificate for {{farmer_name}}',
  signatories: [],
  receipt: { showReceiptBox: false },
  isActive: true,
  createdAt: now,
  updatedAt: now,
};

let rows = [legacyRow];
let templateQueryError: NodeJS.ErrnoException | null = null;
let legacySettings: unknown = null;
const queries: string[] = [];
const client = {
  async query(text: string, values: unknown[] = []) {
    queries.push(text);
    if (text.includes('FROM public.certificate_templates ct')) {
      if (templateQueryError) throw templateQueryError;
      return { rows };
    }
    if (text.includes("SELECT setting_value AS value FROM public.system_settings")) return { rows: legacySettings === null ? [] : [{value:legacySettings}] };
    if (text.includes('SELECT id FROM public.barangays')) {
      return { rows: [{ id: 'barangay-ambacon' }] };
    }
    if (text.includes('SELECT barangay_id, updated_at, template_data FROM public.certificate_templates')) {
      return {
        rows: rows.filter(row => row.code === values[0]).map(row => ({
          barangay_id: row.barangay_id,
          updated_at: row.updated_at,
          template_data: row.template_data,
        })),
      };
    }
    if (text.includes('INSERT INTO public.certificate_templates')) {
      const [barangayId, code, name, body, templateData, isActive] = values as [
        string | null,
        string,
        string,
        string,
        string,
        boolean,
      ];
      const data = JSON.parse(templateData);
      rows = rows.filter(row => row.code !== code);
      rows.push({
        ...legacyRow,
        code,
        name,
        template_body: body,
        template_data: data,
        is_active: isActive,
        barangay_id: barangayId,
        barangay_name: barangayId ? 'Ambacon' : null,
        legacy_signatories: [],
      });
      return { rows: [] };
    }
    return { rows: [] };
  },
  release() {},
};

Object.defineProperty(pool, 'connect', {
  configurable: true,
  value: async () => client as unknown as PoolClient,
});

const loadedLegacy = await getCertificateTemplates();
assert.equal(loadedLegacy.length, 1, 'loads records whose historic template_data is empty');
assert.equal(loadedLegacy[0].id, legacyRow.code, 'keeps the persistent template code');
assert.equal(loadedLegacy[0].bodyTemplate, legacyRow.template_body, 'uses the saved certificate body');
assert.equal(loadedLegacy[0].barangay, legacyRow.barangay_name, 'uses the linked barangay name');
assert.equal(loadedLegacy[0].signatories[0].name, 'Authorized Officer', 'loads legacy relational signatories');
assert.equal(loadedLegacy[0].documentTitle, legacyRow.name, 'provides a usable title for legacy rows');

const savedTemplate = await saveCertificateTemplate(fullTemplate, {
  role: 'admin',
  assignedBarangay: '',
  isAdmin: true,
});
assert.equal(savedTemplate.id, fullTemplate.id, 'returns the database-confirmed template');
assert.equal(savedTemplate.bodyTemplate, fullTemplate.bodyTemplate, 'returns the persisted layout body');
const updatedTemplate = await saveCertificateTemplate({ ...fullTemplate, name: 'Updated certification' }, {
  role: 'admin',
  assignedBarangay: '',
  isAdmin: true,
});
assert.equal(updatedTemplate.id, fullTemplate.id, 'updates retain the persistent template code');
assert.equal(updatedTemplate.name, 'Updated certification', 'updates return the persisted template values');
assert.equal(updatedTemplate.templateVersions?.length, 1, 'template updates retain the prior version for review');
const importedDraft = await saveCertificateTemplate({
  ...fullTemplate,
  id: 'imported-draft',
  reviewStatus: 'draft',
  isActive: true,
  sourceDocument: {
    fileName: 'certificate.pdf',
    mimeType: 'application/pdf',
    storagePath: 'shared/certificate-imports/123e4567-e89b-12d3-a456-426614174000-certificate.pdf',
    fileSize: 1024,
    uploadedAt: now,
  },
}, {
  role: 'admin',
  assignedBarangay: '',
  isAdmin: true,
});
assert.equal(importedDraft.isActive, false, 'a draft import cannot be persisted as issuance-ready');
assert.equal(importedDraft.reviewStatus, 'draft', 'import review state persists with the template');
assert.equal(importedDraft.sourceDocument?.url, undefined, 'signed source preview URLs are not persisted');
rows = rows.map(row => row.code === fullTemplate.id
  ? { ...row, updated_at: '2026-01-02T00:00:00.000Z' }
  : row);
await assert.rejects(
  saveCertificateTemplate({ ...fullTemplate, name: 'Stale overwrite attempt' }, {
    role: 'admin',
    assignedBarangay: '',
    isAdmin: true,
  }),
  /changed in another session/,
  'rejects stale template updates instead of overwriting newer database changes',
);
rows = rows.map(row => row.code === fullTemplate.id ? { ...row, updated_at: now } : row);
const refreshedTemplates = await getCertificateTemplates();
assert.equal(
  refreshedTemplates.find(template => template.id === fullTemplate.id)?.name,
  'Updated certification',
  'saved templates remain available from the database after a fresh load',
);
assert.equal(
  queries.some(query => query.includes('UPDATE public.certificate_templates SET is_active')),
  false,
  'saving one template does not deactivate templates omitted from a client payload',
);

const focalTemplate = { ...fullTemplate, id: 'focal-template', barangay: 'Ambacon' };
await assert.rejects(
  saveCertificateTemplate(focalTemplate, { role: 'agent', assignedBarangay: 'Ambacon', isAdmin: false }),
  /Only administrators and assigned focal persons/,
  'other roles cannot create or edit templates',
);
await assert.rejects(
  saveCertificateTemplate(focalTemplate, { role: 'focal', assignedBarangay: '', isAdmin: false }),
  /Only administrators and assigned focal persons/,
  'a focal account without a barangay cannot save templates',
);
const focalScope = { role: 'focal', assignedBarangay: 'Ambacon', isAdmin: false };
const ownLogo = { id: 'l', type: 'barangay' as const, position: 'left' as const, widthPx: 70, heightPx: 70, order: 1, visible: true };
const focalSaved = await saveCertificateTemplate({
  ...focalTemplate,
  sourceDocument: { fileName: 'x.pdf', mimeType: 'application/pdf', storagePath: 'shared/certificate-imports/1-x.pdf', fileSize: 1, uploadedAt: now },
  logos: [{ ...ownLogo, storagePath: 'barangays/ambacon/certificate-assets/1-seal.png' }],
}, focalScope);
assert.equal(focalSaved.logos[0].storagePath, 'barangays/ambacon/certificate-assets/1-seal.png', 'a focal person saves their own barangay logo');
assert.equal(focalSaved.sourceDocument, undefined, 'a focal person cannot attach an import source');
assert.equal((await saveCertificateTemplate({ ...focalTemplate, name: 'Edited by focal' }, focalScope)).name, 'Edited by focal');
assert.equal(
  (await saveCertificateTemplate({ ...focalTemplate, header: { ...focalTemplate.header, barangayText: 'BARANGAY TUBURAN' } }, focalScope)).header.barangayText,
  'BARANGAY AMBACON', 'a focal person cannot put another barangay in the header',
);
const forbidden = (error: unknown) => (error as { code?: string }).code === '403' && /^Focal Persons can only/.test((error as Error).message);
for (const barangay of ['Tuburan', 'All', '']) {
  await assert.rejects(saveCertificateTemplate({ ...focalTemplate, id: 'x', barangay }, focalScope), forbidden, `not for "${barangay}"`);
}
await assert.rejects(
  saveCertificateTemplate({ ...focalTemplate, logos: [{ ...ownLogo, storagePath: 'barangays/tuburan/certificate-assets/1-seal.png' }] }, focalScope),
  forbidden, 'not with another barangay image',
);
const beforeTakeover = rows;
for (const owner of [{ barangay_id: 'barangay-tuburan', template_data: { barangay: 'Tuburan' } }, { barangay_id: null, template_data: { barangay: 'All' } }]) {
  rows = [{ ...legacyRow, code: 'others', updated_at: now, ...owner } as unknown as typeof legacyRow];
  await assert.rejects(
    saveCertificateTemplate({ ...focalTemplate, id: 'others' }, focalScope),
    forbidden, 'a focal person cannot take over a shared or another barangay template by relabelling it',
  );
}
rows = beforeTakeover.map(row => row.code === 'focal-template'
  ? { ...row, is_active: false, template_data: { ...(row.template_data as object), reviewStatus: 'draft', isActive: false } } as unknown as typeof legacyRow
  : row);
assert.equal(
  (await saveCertificateTemplate({ ...focalTemplate, reviewStatus: 'approved', isActive: true }, focalScope)).isActive,
  false, 'a focal person cannot approve a draft',
);
rows = [];
assert.deepEqual(await getCertificateTemplates(), [], 'returns a genuine empty list when the query succeeds with no rows');
legacySettings = [fullTemplate];
queries.length = 0;
assert.deepEqual(await getCertificateTemplates(), [fullTemplate], 'legacy saved templates remain readable without a data migration');
assert.ok(queries.every(query => !/\b(?:INSERT|UPDATE|DELETE|CREATE|ALTER|BEGIN)\b/i.test(query)), 'loading templates never migrates or deletes stored settings');
assert.deepEqual(legacySettings, [fullTemplate], 'legacy settings remain unchanged');
legacySettings = null;


const schemaDefinition = [
  readFileSync(new URL('../../supabase/migrations/001_create_full_registry_schema.sql', import.meta.url), 'utf8'),
  readFileSync(new URL('../../supabase/migrations/008_certificate_templates_runtime_schema.sql', import.meta.url), 'utf8'),
  readFileSync(new URL('../../supabase/migrations/010_repair_certificate_template_runtime_column.sql', import.meta.url), 'utf8'),
  readFileSync(new URL('../../supabase/migrations/011_certificate_template_assets_and_schema_repair.sql', import.meta.url), 'utf8'),
  readFileSync(new URL('../../supabase/migrations/014_admin_managed_certificate_templates.sql', import.meta.url), 'utf8'),
].join('\n');
for (const column of ['code', 'name', 'template_body', 'css_styles', 'template_data', 'is_active', 'is_archived', 'created_at', 'updated_at']) {
  assert.match(schemaDefinition, new RegExp(`\\b${column}\\b`), `migrations define queried template column ${column}`);
}
const repairMigration = readFileSync(
  new URL('../../supabase/migrations/011_certificate_template_assets_and_schema_repair.sql', import.meta.url),
  'utf8',
);
assert.match(repairMigration, /ADD COLUMN IF NOT EXISTS template_data JSONB NOT NULL DEFAULT '\{\}'::jsonb/i);
assert.match(repairMigration, /ON public\.certificate_templates FOR INSERT TO authenticated/i);
assert.match(repairMigration, /current_app_role\(\) = 'focal'/i);
assert.match(repairMigration, /INSERT INTO storage\.buckets[\s\S]*?VALUES \('certificates', 'certificates', FALSE\)/i);
assert.match(repairMigration, /ALTER PUBLICATION supabase_realtime ADD TABLE public\.certificate_templates/i);
assert.doesNotMatch(repairMigration, /DROP TABLE|TRUNCATE|DELETE FROM public\.certificate_templates/i);
const templatePermissionsMigration = readFileSync(
  new URL('../../supabase/migrations/014_admin_managed_certificate_templates.sql', import.meta.url),
  'utf8',
);
assert.match(templatePermissionsMigration, /DROP POLICY IF EXISTS certificate_templates_focal_insert_assigned/i);
assert.match(templatePermissionsMigration, /DROP POLICY IF EXISTS certificate_templates_focal_update_assigned/i);
assert.match(templatePermissionsMigration, /DROP POLICY IF EXISTS certificate_templates_focal_delete_assigned/i);

templateQueryError = Object.assign(new Error('column ct.template_data does not exist'), { code: '42703' });
await assert.rejects(
  getCertificateTemplates(),
  error => (error as NodeJS.ErrnoException).code === '42703' && /ct\.template_data/.test((error as Error).message),
  'propagates the exact missing-column error instead of returning an empty list',
);

console.log('All certificate template database workflow tests passed.');
