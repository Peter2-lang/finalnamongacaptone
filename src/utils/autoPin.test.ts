import assert from 'node:assert/strict';
import { test } from 'node:test';
import { planAutoPins, pointInsideBarangay, isAutoPinnedLocation } from './autoPin';
import { findBarangayContainingPoint } from './gisLocation';
import { HINUNANGAN_BARANGAY_BOUNDARIES } from '../data/hinunanganBoundariesGeoJSON';

test('every barangay gets a repeatable point inside its own boundary', () => {
  for (const name of Object.keys(HINUNANGAN_BARANGAY_BOUNDARIES)) {
    const point = pointInsideBarangay(name, 'farmer:1');
    assert.ok(point, name);
    assert.equal(findBarangayContainingPoint(point![0], point![1]), name);
    assert.deepEqual(pointInsideBarangay(name, 'farmer:1'), point);
  }
});

test('only records without GPS are pinned; pigs of one farm share one pin; located farms are reused', () => {
  const located = pointInsideBarangay('Salog', 'real-farm')!;
  const plan = planAutoPins([
    { id: 'has-gps', farmerId: 'A', barangay: 'Salog', latitude: located[0], longitude: located[1] },
    { id: 'a2', farmerId: 'A', barangay: 'Salog', latitude: null, longitude: null },
    { id: 'b1', farmerId: 'B', barangay: 'Ambacon', latitude: '0', longitude: '0' },
    { id: 'b2', farmerId: 'B', barangay: 'Ambacon', latitude: '', longitude: '' },
    { id: 'c1', farmerName: 'No Id', barangay: 'santo nino i', latitude: null, longitude: null },
    { id: 'bad', farmerId: 'D', barangay: 'Atlantis', latitude: null, longitude: null },
  ]);
  const byId = Object.fromEntries(plan.updates.map(update => [update.id, update]));
  assert.equal(byId['has-gps'], undefined);
  assert.deepEqual([byId.a2.latitude, byId.a2.longitude], located);
  assert.equal(byId.a2.reusedFarmLocation, true);
  assert.deepEqual([byId.b1.latitude, byId.b1.longitude], [byId.b2.latitude, byId.b2.longitude]);
  assert.equal(findBarangayContainingPoint(byId.b1.latitude, byId.b1.longitude), 'Ambacon');
  assert.equal(findBarangayContainingPoint(byId.c1.latitude, byId.c1.longitude), 'Santo Niño I');
  assert.deepEqual(plan.skipped.map(item => item.id), ['bad']);
  assert.equal(plan.alreadyLocated, 1);
  assert.equal(plan.farms, 3);
});

test('a record is approximate only while it still sits on its auto pin', () => {
  const pin = { latitude: 10.4, longitude: 125.18 };
  assert.equal(isAutoPinnedLocation({ ...pin, customFields: { gpsAutoPinned: pin } }), true);
  assert.equal(isAutoPinnedLocation({ latitude: 10.41, longitude: 125.18, customFields: { gpsAutoPinned: pin } }), false);
  assert.equal(isAutoPinnedLocation({ ...pin, customFields: {} }), false);
});
