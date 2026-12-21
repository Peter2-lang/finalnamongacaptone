import { strict as assert } from 'node:assert';
import { CertificateTemplate } from '../types';
import {
  filterCertificateTemplates,
  filterCertificateTemplatesForUser,
  isCertificateTemplateIssuable,
  isTemplateForBarangay,
  pickCertificateTemplate,
} from './certificateTemplateFilters';

function createTemplate(overrides: Partial<CertificateTemplate> = {}): CertificateTemplate {
  const now = new Date(0).toISOString();
  return {
    id: 'template-id',
    name: 'Registry certification',
    barangay: 'Ambacon',
    documentType: 'Barangay Certification',
    documentTitle: 'Official certification',
    titleFont: 'serif_bold',
    language: 'english',
    pageSize: 'Folio',
    orientation: 'portrait',
    header: {
      countryText: 'Republic of the Philippines',
      provinceText: 'Southern Leyte',
      municipalityText: 'Hinunangan',
      barangayText: 'Barangay Ambacon',
    },
    logos: [],
    watermark: {
      enabled: false,
      type: 'municipality',
      opacity: 0.12,
      position: 'center',
      size: 'large',
    },
    bodyTemplate: '{{farmer_name}}',
    signatories: [],
    receipt: { showReceiptBox: false },
    isActive: true,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

const ambacon = createTemplate({ id: 'ambacon', barangayId: 'barangay-ambacon' });
const globalTemplate = createTemplate({ id: 'global', name: 'Global template', barangay: 'All', barangayId: undefined });
const tuburan = createTemplate({ id: 'tuburan', barangay: 'Tuburan', barangayId: 'barangay-tuburan' });
const legacyTemplate = createTemplate({
  id: 'legacy',
  name: 'Legacy template',
  barangay: '',
  documentType: '',
  language: '' as CertificateTemplate['language'],
  barangayId: undefined,
});
const importedDraft = createTemplate({ id: 'imported-draft', reviewStatus: 'draft', isActive: false });
assert.equal(isCertificateTemplateIssuable(importedDraft), false, 'imported drafts are not issuable');
assert.equal(isCertificateTemplateIssuable(ambacon), true, 'active legacy templates remain issuable');
assert.equal(
  isCertificateTemplateIssuable(createTemplate({ reviewStatus: 'approved' })),
  true,
  'approved templates remain issuable',
);
const templates = [ambacon, globalTemplate, tuburan, legacyTemplate];

const byName = filterCertificateTemplates(templates, {
  search: 'GLOBAL',
  barangay: '',
  documentType: '',
  language: '',
});
assert.deepEqual(byName.map(template => template.id), ['global'], 'search matches template names without case sensitivity');

const combinedFilters = filterCertificateTemplates(templates, {
  search: '',
  barangay: 'ambacon',
  documentType: 'barangay certification',
  language: 'ENGLISH',
});
assert.deepEqual(
  combinedFilters.map(template => template.id),
  ['ambacon', 'global', 'legacy'],
  'filters use saved values, include shared templates, and retain templates with missing metadata',
);

const clearedFilters = filterCertificateTemplates(templates, {
  search: '',
  barangay: '',
  documentType: '',
  language: '',
});
assert.equal(clearedFilters.length, templates.length, 'clearing filters restores the complete authorized list');

const focalTemplates = filterCertificateTemplatesForUser([...templates, importedDraft], {
  isAdmin: false,
  barangayId: 'barangay-ambacon',
  assignedBarangay: 'Ambacon',
});
assert.deepEqual(
  focalTemplates.map(template => [template.id, template.barangay]),
  [['ambacon', 'Ambacon'], ['global', 'All'], ['tuburan', 'Ambacon'], ['legacy', '']],
  'focal users receive every approved template as their own barangay certificate, but no draft',
);
assert.deepEqual(
  filterCertificateTemplatesForUser(templates, { isAdmin: false, barangayId: '', assignedBarangay: '' }).map(template => template.id),
  ['global', 'legacy'],
  'an account without a barangay gets only shared templates',
);

const nameScopedFocalTemplates = filterCertificateTemplatesForUser([ambacon, tuburan], {
  isAdmin: false,
  barangayId: 'brgy-ambacon',
  assignedBarangay: 'Ambacon',
});
assert.deepEqual(
  nameScopedFocalTemplates.map(template => [template.id, template.barangay]),
  [['ambacon', 'Ambacon'], ['tuburan', 'Ambacon']],
  'assigned barangay name scopes templates when the profile and database use different barangay ID formats',
);

assert.equal(
  filterCertificateTemplatesForUser(templates, {
    isAdmin: true,
    barangayId: '',
    assignedBarangay: '',
  }).length,
  templates.length,
  'admins retain access to all templates',
);

// Choosing the template for an issuing barangay.
assert.equal(isTemplateForBarangay(globalTemplate, 'Nava'), true, 'shared templates suit every barangay');
assert.equal(isTemplateForBarangay(tuburan, ' tuburan '), true, 'barangay names ignore case and spaces');
assert.equal(isTemplateForBarangay(tuburan, 'Nava'), false, 'a barangay template does not suit another barangay');
assert.equal(pickCertificateTemplate([ambacon, tuburan], 'Tuburan')?.id, 'tuburan', 'the barangay template is chosen');
assert.equal(pickCertificateTemplate([globalTemplate, ambacon], 'Ambacon')?.id, 'ambacon', 'its own template comes before a shared one');
assert.equal(pickCertificateTemplate([ambacon, globalTemplate], 'Ambacon', 'global')?.id, 'global', 'a suitable current choice is kept');
assert.equal(pickCertificateTemplate([ambacon, tuburan], 'Ambacon', 'tuburan')?.id, 'ambacon', 'an unsuitable choice gives way to the barangay template');
assert.equal(pickCertificateTemplate([ambacon, tuburan], 'Nava', 'tuburan')?.id, 'tuburan', 'without a barangay template the current choice is used');
assert.equal(pickCertificateTemplate([ambacon, tuburan], 'Nava')?.id, 'ambacon', 'without a barangay template or choice any issuable template is used');
assert.equal(pickCertificateTemplate([importedDraft], 'Ambacon', 'imported-draft'), undefined, 'drafts are never chosen');

console.log('All certificate template filtering and scope tests passed.');
