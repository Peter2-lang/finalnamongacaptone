import test from 'node:test';
import assert from 'node:assert/strict';
import { countDistinctRaisers, groupMasterlistRows } from './masterlistGrouping.ts';

const pig = (id: string, extra: Record<string, unknown> = {}) => ({
  id, farmerName: 'VERGIE A. TAMPOS', barangay: 'Bugho', birthDate: '2026-10-10', breed: 'Large White',
  gender: 'female', swineType: 'grower', weightKg: 60, ...extra,
}) as any;

test('identical swine of one raiser become one row with the head count and total weight', () => {
  const rows = groupMasterlistRows([pig('1'), pig('2'), pig('3', { farmerName: 'Vergie A Tampos', barangay: 'Brgy. Bugho', birthDate: '2026-10-10T00:00:00Z' })]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].heads, 3);
  assert.equal(rows[0].totalWeightKg, 180);
  assert.deepEqual(rows[0].records.map(r => r.id), ['1', '2', '3']);
});

test('swine that differ in anything shown stay on separate rows, in first-seen order', () => {
  const rows = groupMasterlistRows([
    pig('1'), pig('2', { birthDate: '2026-11-01' }), pig('3', { breed: 'Duroc' }), pig('4', { weightKg: 75 }),
    pig('5', { gender: 'male' }), pig('6', { farmerName: 'ANA CRUZ' }), pig('7', { barangay: 'Otama' }), pig('8'),
  ]);
  assert.deepEqual(rows.map(r => r.heads), [2, 1, 1, 1, 1, 1, 1]);
  assert.equal(rows[0].record.id, '1');
});

test('same name with two different contact numbers is two raisers, not one row', () => {
  const rows = groupMasterlistRows([pig('1', { farmerContact: '09171234567' }), pig('2', { farmerContact: '+639181112222' }), pig('3', { farmerContact: '+639171234567' })]);
  assert.deepEqual(rows.map(r => r.heads), [2, 1]);
});

test('raisers are counted once regardless of case or punctuation', () => {
  assert.equal(countDistinctRaisers([pig('1'), pig('2', { farmerName: 'vergie a tampos' }), pig('3', { farmerName: 'ANA CRUZ' })]), 2);
});
