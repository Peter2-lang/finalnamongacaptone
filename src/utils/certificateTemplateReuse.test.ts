import test from 'node:test';
import assert from 'node:assert/strict';
import { adaptTemplatesToBarangay, adaptTemplateToBarangay, missingBarangayDetails, reuseTemplateForBarangay, templateForEditing } from './certificateTemplateReuse.ts';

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

const manalog: any = {
  ...source, id: 'tpl-man', name: 'Barangay Manalog Certification of Hog Sale', barangay: 'Manalog', barangayId: 'b-man',
  description: 'As issued by Barangay Manalog.',
  header: { ...source.header, barangayText: 'BARANGAY MANALOG', contactEmail: 'manalog@example.org' },
  logos: [
    { ...source.logos[0], barangayName: 'MANALOG', customUrl: 'https://x/manalog.png', storagePath: 'shared/certificate-assets/manalog.png' },
    source.logos[1],
    { ...source.logos[1], id: 'l3', type: 'custom', customUrl: 'https://x/unknown.png' },
  ],
  watermark: { enabled: true, type: 'barangay', customUrl: 'https://x/manalog.png' },
  bodyTemplate: 'Barangay {{barangay}} DONE at Manalog.',
  signatories: [
    { id: 'm1', name: 'HON. MARK', position: 'Punong Brgy', order: 1 },
    { id: 'm2', name: 'DANILO', position: 'Comm. On Agriculture', order: 2 },
    { id: 'm3', name: 'FLORA', position: 'BBO SL-HM-BB-091', order: 3 },
    { id: 'm4', name: '{{resident_name}}', position: 'Owner', order: 4 },
    { id: 'm5', name: 'ENGR. VALDEZ', position: 'Municipal Agricultural Officer', order: 5 },
  ],
};

test('any template is shown as another barangay with that barangay\'s own seal and officials', () => {
  const before = JSON.stringify(manalog);
  const shown = adaptTemplateToBarangay(manalog, 'Canipaan', [source, manalog]);
  assert.equal(shown.id, 'tpl-man', 'certificates still refer to the saved template');
  assert.equal(shown.barangay, 'Canipaan');
  assert.equal(shown.name, 'Barangay Canipaan Certification of Hog Sale');
  assert.equal(shown.header.barangayText, 'BARANGAY CANIPAAN');
  assert.equal(shown.logos[0].customUrl, 'https://x/seal.png');
  assert.equal(shown.logos[1].customUrl, 'https://x/muni.png');
  assert.equal(shown.watermark.customUrl, 'https://x/seal.png');
  assert.deepEqual(shown.signatories.map(s => s.name), ['HON. FELMAR B. SISICAN', '', '', '{{resident_name}}', 'ENGR. VALDEZ']);
  assert.equal(shown.signatories[2].position, 'BBO', 'the officer\'s ID number is removed with the name');
  assert.deepEqual(missingBarangayDetails(shown), ['Comm. On Agriculture', 'BBO']);
  assert.doesNotMatch(JSON.stringify(shown), /manalog|HON\. MARK|DANILO|FLORA|unknown\.png/i);
  assert.equal(JSON.stringify(manalog), before, 'the saved template is unchanged');
});

test('a barangay without saved details gets blanks, never another barangay\'s', () => {
  const shown = adaptTemplateToBarangay(manalog, 'Nava', [source, manalog]);
  assert.equal(shown.logos[0].customUrl, undefined);
  assert.equal(shown.signatories[0].name, '');
  assert.deepEqual(missingBarangayDetails(shown), ['barangay logo', 'Punong Brgy', 'Comm. On Agriculture', 'BBO']);
  assert.doesNotMatch(JSON.stringify(shown), /manalog|canipaan/i);
});

test('own templates come first and unchanged; no barangay changes nothing', () => {
  const list = adaptTemplatesToBarangay([source, manalog], 'manalog');
  assert.equal(list[0], manalog);
  assert.deepEqual(list.map(t => t.id), ['tpl-man', 'tpl-1']);
  assert.deepEqual(adaptTemplatesToBarangay([source, manalog], 'All'), [source, manalog]);
});

test('a seal uploaded over a barangay logo (saved as "custom") is still that barangay\'s seal', () => {
  const uploaded = { ...source, logos: [{ ...source.logos[0], type: 'custom', barangayName: 'CANIPAAN', customUrl: 'https://x/real-seal.png' }] };
  assert.equal(adaptTemplateToBarangay(manalog, 'Canipaan', [uploaded, manalog]).logos[0].customUrl, 'https://x/real-seal.png');
  const shown = adaptTemplateToBarangay(uploaded, 'Manalog', [uploaded, manalog]);
  assert.equal(shown.logos[0].customUrl, 'https://x/manalog.png');
  assert.equal(adaptTemplateToBarangay(uploaded, 'Nava', [uploaded, manalog]).logos[0].customUrl, undefined);
});

test('editing for a barangay makes its own copy and never opens another barangay\'s template', () => {
  const options = { isAdmin: false, id: 'tpl-new', now: 'now' };
  const copy = templateForEditing(manalog, 'Ingan', [source, manalog], options);
  assert.deepEqual([copy.id, copy.barangay, copy.basedOnTemplateId, copy.name], ['tpl-new', 'Ingan', 'tpl-man', 'Barangay Ingan Certification of Hog Sale']);
  assert.equal(copy.barangayId, undefined);
  // A focal person receives templates already shown for their barangay; those are copied as well.
  const view = adaptTemplateToBarangay(manalog, 'Ingan', [source, manalog]);
  assert.equal(templateForEditing(view, 'Ingan', [view], options).id, 'tpl-new');
  // Their own saved copy is edited directly.
  assert.equal(templateForEditing(copy, 'Ingan', [copy], options), copy);
  assert.equal(templateForEditing(source, 'Canipaan', [source], options), source);
  // Shared templates: administrators edit them, a focal person gets a copy.
  const shared = { ...source, id: 'tpl-all', name: 'Pig sale (All barangays)', barangay: 'All' };
  assert.equal(templateForEditing(shared, 'Ingan', [shared], { ...options, isAdmin: true }), shared);
  const sharedCopy = templateForEditing(shared, 'Ingan', [shared], options);
  assert.deepEqual([sharedCopy.id, sharedCopy.barangay, sharedCopy.name], ['tpl-new', 'Ingan', 'Pig sale (Ingan)']);
});

test('a copied format is listed once for its barangay and not at all for the others', () => {
  const copy = templateForEditing(manalog, 'Ingan', [source, manalog], { isAdmin: false, id: 'tpl-ingan', now: 'now' });
  const all = [source, manalog, copy];
  assert.deepEqual(adaptTemplatesToBarangay(all, 'Ingan').map(t => t.id), ['tpl-ingan', 'tpl-1']);
  assert.deepEqual(adaptTemplatesToBarangay(all, 'Nava').map(t => t.id), ['tpl-1', 'tpl-man']);
  // The list a focal person already received stays the same when shown again.
  const received = adaptTemplatesToBarangay([source, { ...source, id: 'tpl-all', barangay: 'All' }], 'Nava');
  assert.deepEqual(adaptTemplatesToBarangay(received, 'Nava').map(t => t.id), ['tpl-1', 'tpl-all']);
});
