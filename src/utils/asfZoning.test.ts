import assert from 'node:assert/strict';
import { test } from 'node:test';
import { computeAsfZones, ASF_RECOVERY_DAYS } from './asfZoning';
import { BARANGAY_NEIGHBORS } from '../data/barangayNeighbors';

const names = Object.keys(BARANGAY_NEIGHBORS);
const today = '2026-12-21';
const zoneOf = (zones: ReturnType<typeof computeAsfZones>, name: string) => zones.get(name)!.zone;

test('no case: every barangay is green, including barangays previously marked yellow by hand', () => {
  const zones = computeAsfZones(names, [{ barangay: 'Calag-itan', status: 'healthy' }], [], BARANGAY_NEIGHBORS, today);
  assert.equal(names.length, 40);
  assert.ok(names.every(name => zoneOf(zones, name) === 'green'));
});

test('a confirmed case makes its barangay red, bordering barangays yellow and the rest green', () => {
  const zones = computeAsfZones(names, [{ barangay: 'Ambacon', status: 'asf_positive' }], [], BARANGAY_NEIGHBORS, today);
  assert.equal(zoneOf(zones, 'Ambacon'), 'red');
  for (const neighbor of BARANGAY_NEIGHBORS.Ambacon) {
    assert.equal(zoneOf(zones, neighbor), 'yellow');
    assert.match(zones.get(neighbor)!.reason, /Borders red zone: Ambacon/);
  }
  const others = names.filter(name => name !== 'Ambacon' && !BARANGAY_NEIGHBORS.Ambacon.includes(name));
  assert.ok(others.every(name => zoneOf(zones, name) === 'green'));
});

test('archived records and resolved suspected incidents do not create zones', () => {
  const zones = computeAsfZones(names,
    [{ barangay: 'Salog', status: 'asf_positive', isArchived: true }],
    [{ barangay: 'Salog', type: 'suspected_symptoms', resolved: true }], BARANGAY_NEIGHBORS, today);
  assert.equal(zoneOf(zones, 'Salog'), 'green');
});

test('a confirmed incident keeps the barangay red during the 90-day recovery, then it returns to green', () => {
  const closed = (date: string) => [{ barangay: 'Salog', type: 'confirmed_asf', resolved: true, resolvedAt: date }];
  const during = computeAsfZones(names, [], closed('2026-11-01'), BARANGAY_NEIGHBORS, today);
  assert.equal(zoneOf(during, 'Salog'), 'red');
  assert.equal(during.get('Salog')!.recoveryUntil, '2027-01-30');
  const after = computeAsfZones(names, [], closed('2026-09-01'), BARANGAY_NEIGHBORS, today);
  assert.equal(ASF_RECOVERY_DAYS, 90);
  assert.equal(zoneOf(after, 'Salog'), 'green');
});

test('a suspected case puts only that barangay under yellow surveillance', () => {
  const zones = computeAsfZones(names, [], [{ barangay: 'Poblacion', type: 'suspected_symptoms', resolved: false }], BARANGAY_NEIGHBORS, today);
  assert.equal(zoneOf(zones, 'Poblacion'), 'yellow');
  assert.ok(BARANGAY_NEIGHBORS.Poblacion.every(name => zoneOf(zones, name) === 'green'));
});

test('neighbour table is symmetric and names real barangays', () => {
  for (const [name, list] of Object.entries(BARANGAY_NEIGHBORS)) for (const other of list) {
    assert.ok(BARANGAY_NEIGHBORS[other], `${other} exists`);
    assert.ok(BARANGAY_NEIGHBORS[other].includes(name), `${other} lists ${name}`);
  }
});
