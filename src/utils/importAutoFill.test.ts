import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeImportColumns, canonicalHeaderTokens, combineNameColumns, importHeadCount,
  normalizeImportContact, normalizeImportGender, normalizeImportSwineType, validateImportRow,
} from './columnMatcher';
import { parseFlexibleDate } from './swineImportData';
import { INITIAL_REGISTRY_FORM_SCHEMA } from '../data/initialFormSchema';
import { HINUNANGAN_BARANGAYS } from '../data/barangays';

const mapHeaders = (headers: string[]) => Object.fromEntries(
  analyzeImportColumns(headers, [Object.fromEntries(headers.map(h => [h, 'x']))], INITIAL_REGISTRY_FORM_SCHEMA)
    .map(m => [m.fileHeader, m.matchStatus === 'matched_core' ? m.targetFieldKey : m.matchStatus]),
);

test('common DA / barangay list headers auto-fill the registry fields', () => {
  assert.deepEqual(mapHeaders(['No.', 'RSBSA No.', 'Name of Farmer', 'Brgy.', 'Purok/Sitio', 'Contact No.', 'Sex', 'Date of Birth', 'No. of Heads', 'Breed', 'Classification', 'Remarks']), {
    'No.': 'ignored', 'RSBSA No.': 'rsbsa_id', 'Name of Farmer': 'farmer_name', 'Brgy.': 'barangay', 'Purok/Sitio': 'farmer_address',
    'Contact No.': 'farmer_contact', Sex: 'gender', 'Date of Birth': 'birth_date', 'No. of Heads': 'head_count', Breed: 'breed',
    Classification: 'swine_type', Remarks: 'notes',
  });
  const upper = mapHeaders(['NAME', 'BARANGAY', 'CELLPHONE NUMBER', 'NUMBER OF PIGS', 'BIRTHDATE', 'Farm Name']);
  assert.equal(upper.NAME, 'farmer_name');
  assert.equal(upper['CELLPHONE NUMBER'], 'farmer_contact');
  assert.equal(upper['NUMBER OF PIGS'], 'head_count');
  assert.equal(upper['Farm Name'], 'farm_name');
  const bisaya = mapHeaders(['Ngalan sa Mag-uuma', 'Kadaghanon sa Baboy', 'Lahi', 'Petsa sa Natawo', 'Kasarian']);
  assert.deepEqual(Object.values(bisaya), ['farmer_name', 'head_count', 'breed', 'birth_date', 'gender']);
});

test('a core field is filled by one column; look-alikes become their own fields', () => {
  const mapped = mapHeaders(['Farmer Name', 'Owner']);
  assert.equal(mapped['Farmer Name'], 'farmer_name');
  assert.equal(mapped.Owner, 'new_field');
  assert.equal(canonicalHeaderTokens("Farmer's Name"), canonicalHeaderTokens('Name of Farmer'));
});

test('first / middle / last name columns are combined into Farmer Name', () => {
  const combined = combineNameColumns(['Last Name', 'First Name', 'Middle Name', 'Brgy'], [{ 'Last Name': 'Dela Cruz', 'First Name': 'Juan', 'Middle Name': 'P', Brgy: 'Nava' }]);
  assert.equal(combined.combined, true);
  assert.equal(combined.rows[0]['Farmer Name'], 'Juan P. Dela Cruz');
  assert.equal(mapHeaders(combined.headers)['Last Name'], 'ignored');
  assert.equal(combineNameColumns(['Name of Farmer', 'Last Name', 'First Name'], [{}]).combined, false);
});

test('number of heads expands rows and rejects bad counts', () => {
  const mappings = analyzeImportColumns(['Name', 'No. of Heads'], [{ Name: 'A', 'No. of Heads': 3 }], INITIAL_REGISTRY_FORM_SCHEMA);
  assert.deepEqual(importHeadCount({ Name: 'A', 'No. of Heads': '3' }, mappings), { heads: 3 });
  assert.deepEqual(importHeadCount({ Name: 'A', 'No. of Heads': '' }, mappings), { heads: 1 });
  assert.match(importHeadCount({ Name: 'A', 'No. of Heads': '2.5' }, mappings).error!, /whole number/);
  assert.match(importHeadCount({ Name: 'A', 'No. of Heads': '9000' }, mappings).error!, /typo/);
});

test('values written the way raisers write them are accepted', () => {
  assert.equal(parseFlexibleDate('12/10/2026'), '2026-12-10');
  assert.equal(parseFlexibleDate('25/09/2026'), '2026-09-25');
  assert.equal(parseFlexibleDate('Dec 10, 2026'), '2026-12-10');
  assert.equal(parseFlexibleDate('10th day of December, 2026'), '2026-12-10');
  assert.equal(parseFlexibleDate('2026/12/10'), '2026-12-10');
  assert.equal(parseFlexibleDate('46366'), '2026-12-10');
  assert.equal(parseFlexibleDate('soon'), '');
  assert.equal(normalizeImportContact(9171234567), '09171234567');
  assert.equal(normalizeImportContact('+63 917 123 4567'), '09171234567');
  assert.equal(normalizeImportContact('0917-123-4567'), '09171234567');
  assert.equal(normalizeImportGender('Babae'), 'female');
  assert.equal(normalizeImportGender('M'), 'male');
  assert.equal(normalizeImportGender('', 'sow'), 'female');
  assert.equal(normalizeImportSwineType('Inahin', 'grower'), 'sow');
  assert.equal(normalizeImportSwineType('Biik', 'grower'), 'piglet');
  assert.equal(normalizeImportSwineType('Swine - Breeding (Boar)', 'grower'), 'boar');
  assert.equal(normalizeImportSwineType('FATTENING', 'grower'), 'finisher');
});

test('a realistic barangay row validates with normalised values', () => {
  const headers = ['No.', 'Name of Farmer', 'Brgy.', 'Contact No.', 'Sex', 'Date of Birth', 'Classification', 'Breed'];
  const row = { 'No.': 1, 'Name of Farmer': 'Maria Santos', 'Brgy.': 'san pedro', 'Contact No.': 9171234567, Sex: 'Babae', 'Date of Birth': 'Oct 5, 2026', Classification: 'Inahin', Breed: 'large white' };
  const mappings = analyzeImportColumns(headers, [row], INITIAL_REGISTRY_FORM_SCHEMA);
  const result = validateImportRow(1, row, mappings, HINUNANGAN_BARANGAYS, new Set(), new Set(), 'skip');
  assert.equal(result.isValid, true, JSON.stringify(result.errors));
  assert.equal(result.mappedRecord.barangay, 'San Pedro Island');
  assert.equal(result.mappedRecord.farmerContact, '09171234567');
  assert.equal(result.mappedRecord.gender, 'female');
  assert.equal(result.mappedRecord.swineType, 'sow');
  assert.equal(result.mappedRecord.breed, 'Large White');
  assert.equal(result.mappedRecord.birthDate, '2026-10-05');
});
