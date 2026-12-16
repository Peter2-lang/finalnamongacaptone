import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LEGACY_REF_PATTERN,
  convertLegacyLivestockBackup,
  describeLegacySummary,
  fatteningStageForBirthDate,
  isLegacyLivestockBackup,
  normalizeLegacyBreed,
} from './legacyLivestockBackup';
import { normalizeImportDataset, stableImportFingerprint } from './swineImportData';
import { analyzeImportColumns, validateImportRow } from './columnMatcher';
import { INITIAL_REGISTRY_FORM_SCHEMA } from '../data/initialFormSchema';
import { HINUNANGAN_BARANGAYS } from '../data/barangays';

const backup = () => ({
  barangays: ['Ambacon', 'San Pedro'],
  appVersion: '2026.12.02',
  secretaryAccounts: { Ambacon: { name: 'Sec', pinHash: 'pbkdf2$secret' } },
  focalAccount: { name: 'Focal', codeHash: 'pbkdf2$code', securityAnswerHash: 'pbkdf2$answer', securityQuestion: 'Q?' },
  farmers: [
    { id: 'frm_a', name: ' JUAN  DELA CRUZ ', barangay: 'Ambacon', contact: '09171234567', purok: 'Purok 2', raiserType: 'Independent' },
    { id: 'frm_b', name: 'ISLAND FARM', barangay: 'San Pedro', contact: '' },
    { id: 'frm_gone', name: 'Deleted Farmer', barangay: 'Ambacon' },
  ],
  batches: [
    { id: 'bat_1', farmerId: 'frm_a', barangay: 'Ambacon', type: 'Swine - Fattening', headCount: 3, active: true, breed: 'UPGRADED', birthDate: '2026-11-20', color: 'WHITE', insured: true, dateInsured: '2026-12-01' },
    { id: 'bat_2', farmerId: 'frm_a', barangay: 'Ambacon', type: 'Swine - Breeding (Sow)', headCount: 1, active: true, breed: 'large white', birthDate: '2024-01-01' },
    { id: 'bat_3', farmerId: 'frm_b', barangay: 'San Pedro', type: 'Swine - Breeding (Boar)', headCount: 1, active: true, breed: '', birthDate: null },
    { id: 'bat_cow', farmerId: 'frm_a', barangay: 'Ambacon', type: 'Cattle', headCount: 2, active: true },
    { id: 'bat_sold', farmerId: 'frm_a', barangay: 'Ambacon', type: 'Swine - Fattening', headCount: 0, active: false },
    { id: 'bat_orphan', farmerId: 'frm_missing', barangay: 'Ambacon', type: 'Swine - Fattening', headCount: 2, active: true },
    { id: 'bat_deleted', farmerId: 'frm_a', barangay: 'Ambacon', type: 'Swine - Fattening', headCount: 4, active: true },
    { id: 'bat_future', farmerId: 'frm_a', barangay: 'Ambacon', type: 'Swine - Fattening', headCount: 1, active: true, birthDate: '2030-01-01' },
  ],
  messages: [{ id: 'm1', text: 'private' }],
  deletedIds: { frm_gone: '2026-11-05T00:00:00Z', 'bat_deleted': '2026-11-16T07:53:24.715Z|b-Ambacon' },
});

test('detects the Livestock Registry full backup layout only', () => {
  assert.equal(isLegacyLivestockBackup(backup()), true);
  assert.equal(isLegacyLivestockBackup({ records: [] }), false);
  assert.equal(isLegacyLivestockBackup({ farmers: [], batches: [{ id: 'x', count: 1 }] }), false);
  assert.equal(isLegacyLivestockBackup([{ farmers: [] }]), false);
});

test('expands active swine batches to one row per head with derived classification', () => {
  const { rows, summary } = convertLegacyLivestockBackup(backup(), { today: '2026-12-17' });
  assert.equal(rows.length, 6);
  assert.deepEqual(summary.byType, { fattening: 4, sow: 1, boar: 1 });
  assert.equal(summary.skipped.nonSwineBatches, 1);
  assert.equal(summary.skipped.inactiveOrEmptyBatches, 1);
  assert.equal(summary.skipped.orphanBatches, 1);
  assert.equal(summary.skipped.deletedRecords, 2);
  const first = rows[0];
  assert.equal(first['Farmer Name'], 'JUAN DELA CRUZ');
  assert.equal(first['Swine Type'], 'piglet');
  assert.equal(first.Breed, 'Upgraded');
  assert.equal(first['Farm Scale'], 'BACKYARD');
  assert.match(first.Notes, /\[legacy:bat_1#1\] head 1 of 3\. Purok: Purok 2; Color: WHITE; Insured 2026-12-01; Raiser: Independent/);
  const sow = rows.find(row => row['Swine Type'] === 'sow')!;
  assert.equal(sow.Gender, 'female');
  assert.equal(sow.Breed, 'Large White');
  const boar = rows.find(row => row['Swine Type'] === 'boar')!;
  assert.equal(boar.Barangay, 'San Pedro Island');
  assert.equal(boar['Birth Date'], '');
  const future = rows.find(row => row.Notes.includes('bat_future'))!;
  assert.equal(future['Birth Date'], '', 'future dates are not imported');
  assert.equal(future['Swine Type'], 'finisher');
});

test('never carries credentials, messages or other non-registry sections into rows', () => {
  const { rows, summary } = convertLegacyLivestockBackup(backup(), { today: '2026-12-17' });
  const text = JSON.stringify(rows);
  for (const secret of ['pbkdf2', 'private', 'Q?']) assert.equal(text.includes(secret), false);
  assert.ok(summary.ignoredSections.includes('focalAccount'));
  assert.match(describeLegacySummary(summary), /not imported/);
});

test('focal scope keeps only the assigned barangay', () => {
  const { rows, summary } = convertLegacyLivestockBackup(backup(), { today: '2026-12-17', barangayScope: 'San Pedro Island' });
  assert.equal(rows.length, 1);
  assert.equal(summary.skipped.outsideScopeHeads, 5);
  assert.throws(() => convertLegacyLivestockBackup(backup(), { barangayScope: 'Nava' }), /no active swine for Nava/);
});

test('converted rows map to core fields and pass import validation without in-file duplicates', () => {
  const { rows } = convertLegacyLivestockBackup(backup(), { today: '2026-12-17' });
  const dataset = normalizeImportDataset(rows);
  const mappings = analyzeImportColumns(dataset.headers, dataset.rows, INITIAL_REGISTRY_FORM_SCHEMA);
  assert.ok(mappings.every(mapping => mapping.matchStatus === 'matched_core'), JSON.stringify(mappings.map(m => [m.fileHeader, m.matchStatus])));
  const fingerprints = new Set<string>();
  dataset.rows.forEach((row, index) => {
    const result = validateImportRow(index + 1, row, mappings, HINUNANGAN_BARANGAYS, new Set(), new Set(), 'skip');
    assert.equal(result.isValid, true, JSON.stringify(result.errors));
    fingerprints.add(stableImportFingerprint({ ...result.mappedRecord, id: undefined, registeredAt: undefined }));
    assert.equal(String(result.mappedRecord.notes).match(LEGACY_REF_PATTERN)?.length, 1);
  });
  assert.equal(fingerprints.size, rows.length);
});

test('helpers normalise breeds and DA-BAI stages', () => {
  assert.equal(normalizeLegacyBreed('crossbreed f1'), 'Crossbreed F1');
  assert.equal(normalizeLegacyBreed('  '), '');
  assert.equal(fatteningStageForBirthDate('2026-12-01', '2026-12-17'), 'piglet');
  assert.equal(fatteningStageForBirthDate('2026-09-01', '2026-12-17'), 'grower');
  assert.equal(fatteningStageForBirthDate('2026-05-01', '2026-12-17'), 'finisher');
});

test('unrecognised JSON explains the accepted layouts and the system backup "swine" array imports', () => {
  assert.throws(() => normalizeImportDataset({ foo: 1 }), /Unrecognized JSON layout \(top-level keys: foo\)/);
  const parsed = normalizeImportDataset({ version: '1.0', accounts: [{ password: 'x' }], swine: [{ farmerName: 'A', barangay: 'Nava', age: { years: 1 }, biosecurity: { fence: true } }] });
  assert.deepEqual(Object.keys(parsed.rows[0]), ['farmerName', 'barangay']);
});
