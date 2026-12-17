import assert from 'node:assert/strict';
import {test} from 'node:test';
import {farmerIdentity} from './farmerIdentity.ts';
import {hasPermission} from './rbacPermissions.ts';
test('farmer identity uses linked IDs and never merges legacy rows by name alone',()=>{
 assert.equal(farmerIdentity({farmerId:'farmer-1',id:'pig-1'}),farmerIdentity({farmerId:'farmer-1',id:'pig-2'}));
 assert.notEqual(farmerIdentity({id:'pig-1',farmerName:'Same Name'}),farmerIdentity({id:'pig-2',farmerName:'Same Name'}));
 assert.notEqual(farmerIdentity({farmerId:'person-1',farmerName:'Same Name'}),farmerIdentity({farmerId:'person-2',farmerName:'Same Name'}));
});
test('agent cannot navigate to write-only registry actions',()=>{
 assert.equal(hasPermission('agent','add_swine'),false);
 assert.equal(hasPermission('focal','add_swine'),true);
 assert.equal(hasPermission('admin','accounts'),true);
 assert.equal(hasPermission('focal','accounts'),false);
});

// --- one farmer per person (name + barangay, contact-aware) ---
import { buildFarmerGroupKeys, contactsCompatible, normalizeContact, normalizeFarmerName } from './farmerIdentity.ts';

test('farmer names compare without case, punctuation or extra spaces', () => {
  assert.equal(normalizeFarmerName('  MARILYN  M. MONTON '), 'marilyn m monton');
  assert.equal(normalizeFarmerName('Marilyn M Monton'), 'marilyn m monton');
  assert.equal(normalizeFarmerName('Peña, José'), 'pena jose');
});

test('contacts compare by the last 10 digits; a missing number is compatible', () => {
  assert.equal(normalizeContact('+63 917 123 4567'), '9171234567');
  assert.equal(normalizeContact('09171234567'), '9171234567');
  assert.equal(contactsCompatible('09171234567', '+639171234567'), true);
  assert.equal(contactsCompatible('', '09171234567'), true);
  assert.equal(contactsCompatible('09171234567', '09998887777'), false);
});

test('same name and barangay without numbers is one farmer (one dropdown)', () => {
  const rows = Array.from({ length: 21 }, (_, i) => ({ id: `r${i}`, farmerName: i % 2 ? 'MARILYN M. MONTON' : 'Marilyn M Monton', farmerContact: '', barangay: i % 3 ? 'Otama' : 'Brgy. Otama' }));
  const keys = buildFarmerGroupKeys(rows);
  assert.equal(new Set(keys.values()).size, 1);
});

test('same name in another barangay, or with a different number, is a different farmer', () => {
  const keys = buildFarmerGroupKeys([
    { id: 'a', farmerName: 'Juan Cruz', farmerContact: '09171234567', barangay: 'Otama' },
    { id: 'b', farmerName: 'Juan Cruz', farmerContact: '09998887777', barangay: 'Otama' },
    { id: 'c', farmerName: 'Juan Cruz', farmerContact: '', barangay: 'Canipaan' },
    { id: 'd', farmerName: 'Juan Cruz', farmerContact: '+639171234567', barangay: 'Otama' },
  ]);
  assert.equal(keys.get('a'), keys.get('d'));
  assert.notEqual(keys.get('a'), keys.get('b'));
  assert.notEqual(keys.get('a'), keys.get('c'));
});

test('one known number: records without a number join that farmer', () => {
  const keys = buildFarmerGroupKeys([
    { id: 'a', farmerName: 'Ana Reyes', farmerContact: '09171234567', barangay: 'Otama' },
    { id: 'b', farmerName: 'Ana Reyes', farmerContact: '', barangay: 'Otama' },
  ]);
  assert.equal(keys.get('a'), keys.get('b'));
});

test('records without a farmer name are never merged', () => {
  const keys = buildFarmerGroupKeys([{ id: 'x', farmerName: '' }, { id: 'y', farmerName: ' ' }]);
  assert.notEqual(keys.get('x'), keys.get('y'));
});
