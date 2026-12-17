import test from 'node:test';
import assert from 'node:assert/strict';
import { checklistScore, latestAudit, summarizeBarangay } from './biosecuritySummary.ts';

const barangay = (riskLevel: 'green' | 'yellow' | 'red', name = 'Calag-itan') => ({ id: `b-${name}`, name, code: 'CAL', riskLevel } as any);
const pig = (extra: Record<string, unknown> = {}) => ({ id: Math.random().toString(), barangay: 'Calag-itan', farmerName: 'Juan', farmScale: 'BACKYARD', status: 'healthy', ...extra } as any);
const fullChecklist = { footbathsOperational: true, vehicleDisinfectionStation: true, quarantineCheckpointActive: true, deadSwineDisposalFacility: true, swillFeedingBanEnforced: true, visitorLogCompliance: true, waterChlorination: true, perimeterFencingAudit: true };
const audit = (extra: Record<string, unknown> = {}) => ({ id: 'a', barangay: 'Calag-itan', auditDate: '2026-12-01', reviewStatus: 'approved', asfZone: 'yellow', updatedAt: '2026-12-01', ...fullChecklist, ...extra } as any);
const today = '2026-12-17';

test('no audit and no swine: nothing is invented', () => {
  const s = summarizeBarangay(barangay('yellow'), [], [], [], today);
  assert.equal(s.audit, null);
  assert.equal(s.score, null);
  assert.equal(s.level, null);
  assert.equal(s.registeredHeads, 0);
  assert.equal(s.healthText, 'No swine registered in this barangay.');
  assert.equal(s.status, 'no_data');
  assert.ok(s.findings.includes('No biosecurity audit on record.'));
});

test('score and level come from the checklist, not a stored number', () => {
  assert.deepEqual(checklistScore({ ...fullChecklist, complianceScore: 10 } as any), { score: 100, level: 3, passed: 8, total: 8 });
  assert.deepEqual(checklistScore({ ...fullChecklist, waterChlorination: false, perimeterFencingAudit: false } as any), { score: 75, level: 2, passed: 6, total: 8 });
  assert.equal(checklistScore({}).score, 0);
});

test('latest audit is the newest date, approved first on the same date', () => {
  const audits = [audit({ id: 'old', auditDate: '2026-06-01' }), audit({ id: 'draft', auditDate: '2026-12-01', reviewStatus: 'draft' }), audit({ id: 'new', auditDate: '2026-12-01' })];
  assert.equal(latestAudit(audits, barangay('yellow'))!.id, 'new');
});

test('herd counts, affected and ready-to-sell eligibility follow the records and zone', () => {
  const herd = [pig(), pig({ farmScale: 'COMMERCIAL_MEDIUM' }), pig({ status: 'sick', readyToSell: true }), pig({ readyToSell: true }), pig({ isArchived: true }), pig({ status: 'sold' }), pig({ barangay: 'Nava' })];
  const yellow = summarizeBarangay(barangay('yellow'), herd, [audit()], [], today);
  assert.equal(yellow.registeredHeads, 4);
  assert.equal(yellow.backyardHeads, 3);
  assert.equal(yellow.commercialHeads, 1);
  assert.equal(yellow.affectedHeads, 1);
  assert.equal(yellow.readyFlagged, 2);
  assert.equal(yellow.readyEligible, 1, 'the sick flagged pig cannot ship');
  assert.equal(yellow.status, 'critical');
  const red = summarizeBarangay(barangay('red'), herd, [audit({ asfZone: 'red' })], [], today);
  assert.equal(red.readyEligible, 0);
  assert.match(red.readyText, /Movement ban/);
});

test('findings: stale, draft, zone changed, checklist gaps, open incidents', () => {
  const s = summarizeBarangay(barangay('yellow'), [pig()], [audit({ auditDate: '2026-06-01', reviewStatus: 'draft', asfZone: 'green', waterChlorination: false })],
    [{ id: 'i', barangay: 'Calag-itan', resolved: false } as any, { id: 'j', barangay: 'Calag-itan', resolved: true } as any], today);
  assert.equal(s.auditStale, true);
  assert.equal(s.openIncidents, 1);
  const text = s.findings.join(' | ');
  for (const expected of [/1 biosecurity incident/, /199 days old/, /draft/, /green zone; the barangay is now yellow/, /Water chlorination/]) assert.match(text, expected);
});

test('a current, complete audit with a healthy herd has no findings', () => {
  const s = summarizeBarangay(barangay('green'), [pig()], [audit({ asfZone: 'green' })], [], today);
  assert.deepEqual(s.findings, []);
  assert.equal(s.status, 'ok');
  assert.match(s.healthText, /No sick, quarantined or suspected cases recorded among 1 head/);
});
