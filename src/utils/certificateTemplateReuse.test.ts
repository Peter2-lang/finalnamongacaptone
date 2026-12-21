import test from 'node:test';
import assert from 'node:assert/strict';
import { reuseTemplateForBarangay } from './certificateTemplateReuse.ts';

const source: any = {
  id: 'tpl-1', name: 'Barangay Canipaan Certification of Live Pig Sale', barangay: 'Canipaan', documentType: 'Barangay Certification',
  documentTitle: 'BARANGAY CERTIFICATION', header: { countryText: 'Republic', provinceText: 'Prov', municipalityText: 'Hinunangan', barangayText: 'BARANGAY CANIPAAN', officeTitle: 'OFFICE OF THE PUNONG BARANGAY' },
  logos: [{ id: 'l1', type: 'barangay', position: 'left', barangayName: 'CANIPAAN', customUrl: 'https://x/seal.png', storagePath: 'shared/a.png', widthPx: 70, heightPx: 70, order: 1, visible: true },
    { id: 'l2', type: 'municipality', position: 'right', customUrl: 'https://x/muni.png', widthPx: 70, heightPx: 70, order: 1, visible: true }],
  watermark: { enabled: false }, bodyTemplate: 'resident of {{purok}}, Barangay Canipaan, Hinunangan.\n\nDONE at Barangay CANIPAAN.',
  signatories: [{ id: 's1', name: 'HON. FELMAR B. SISICAN', position: 'PUNONG BARANGAY', order: 1 }, { id: 's2', name: '', position: 'OWNER', order: 3 }],
  receipt: { showReceiptBox: true }, isActive: true, createdAt: 'a', updatedAt: 'a', sourceDocument: { storagePath: 'x' },
};

test('copy for another barangay renames the barangay everywhere and clears its officials', () => {
  const { template, clearedSignatories } = reuseTemplateForBarangay(source, 'Nava', { id: 'tpl-2', now: 'n' });
  assert.equal(template.id, 'tpl-2');
  assert.equal(template.barangay, 'Nava');
  assert.equal(template.name, 'Barangay Nava Certification of Live Pig Sale');
  assert.equal(template.header.barangayText, 'BARANGAY NAVA');
  assert.equal(template.bodyTemplate, 'resident of {{purok}}, Barangay Nava, Hinunangan.\n\nDONE at Barangay NAVA.');
  assert.equal(template.logos[0].barangayName, 'Nava');
  assert.equal(template.logos[0].customUrl, undefined);
  assert.equal(template.logos[1].customUrl, 'https://x/muni.png');
  assert.equal(template.signatories[0].name, '');
  assert.deepEqual(clearedSignatories, ['PUNONG BARANGAY']);
  assert.equal(template.sourceDocument, undefined);
  assert.equal(source.barangay, 'Canipaan', 'the original is unchanged');
});

test('copy for all barangays uses the issuing barangay', () => {
  const { template } = reuseTemplateForBarangay(source, 'All', { id: 'tpl-3' });
  assert.equal(template.barangay, 'All');
  assert.equal(template.name, 'Barangay Certification of Live Pig Sale (All barangays)');
  assert.equal(template.header.barangayText, '');
  assert.equal(template.bodyTemplate, 'resident of {{purok}}, Barangay {{barangay}}, Hinunangan.\n\nDONE at Barangay {{barangay}}.');
  assert.equal(template.logos[0].barangayName, '');
});

test('names without the barangay get it appended', () => {
  const { template } = reuseTemplateForBarangay({ ...source, name: 'Live pig sale' }, 'Nava', { id: 'x' });
  assert.equal(template.name, 'Live pig sale (Nava)');
});
