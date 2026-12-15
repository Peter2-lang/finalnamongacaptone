import test from 'node:test';
import assert from 'node:assert/strict';
import { certificateNumberPrefix } from './certificates.ts';

test('certificate number prefix uses the barangay code and the Philippine-time year', () => {
  assert.equal(certificateNumberPrefix('Ambacon', new Date('2026-06-01T00:00:00Z')), 'HN-AMB-2026-');
  assert.equal(certificateNumberPrefix('Santo Niño I', new Date('2026-06-01T00:00:00Z')), 'HN-SAN-2026-');
  assert.equal(certificateNumberPrefix('', new Date('2026-06-01T00:00:00Z')), 'HN-MUN-2026-');
  // 31 Dec 17:00 UTC is already 1 January in Manila.
  assert.equal(certificateNumberPrefix('Nava', new Date('2026-12-31T17:00:00Z')), 'HN-NAV-2027-');
});
