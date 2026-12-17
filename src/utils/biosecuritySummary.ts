/**
 * Derives a barangay's biosecurity picture only from saved data: the barangay's official ASF
 * zone, its registered swine, saved audits and reported incidents. Nothing here is assumed:
 * when there is no audit, no swine or no incident, the summary says so instead of showing a
 * default score or a "verified healthy" claim.
 */
import type { Barangay, BarangayBiosecurityAudit, BiosecurityIncident, RiskLevel, SwineRecord } from '../types';

/** An audit older than this no longer describes current conditions (quarterly inspection cycle). */
export const AUDIT_VALID_DAYS = 90;

export const CHECKLIST_ITEMS: { key: keyof BarangayBiosecurityAudit; label: string }[] = [
  { key: 'footbathsOperational', label: 'Footbaths operational' },
  { key: 'vehicleDisinfectionStation', label: 'Vehicle disinfection station' },
  { key: 'quarantineCheckpointActive', label: 'Quarantine checkpoint active' },
  { key: 'deadSwineDisposalFacility', label: 'Dead swine disposal facility' },
  { key: 'swillFeedingBanEnforced', label: 'Swill feeding ban enforced' },
  { key: 'visitorLogCompliance', label: 'Visitor log kept' },
  { key: 'waterChlorination', label: 'Water chlorination' },
  { key: 'perimeterFencingAudit', label: 'Perimeter fencing' },
];

export const ZONE_INFO: Record<RiskLevel, { label: string; meaning: string; movement: string; risk: string }> = {
  green: {
    label: 'Green Zone (Free)',
    meaning: 'No ASF cases recorded for this barangay.',
    movement: 'Movement allowed with a Veterinary Health Certificate and shipping permit.',
    risk: 'Low risk',
  },
  yellow: {
    label: 'Yellow Zone (Buffer / Surveillance)',
    meaning: 'Near an affected area; under active surveillance.',
    movement: 'Movement only with a Veterinary Health Certificate, inspection before loading and vehicle disinfection.',
    risk: 'Moderate risk',
  },
  red: {
    label: 'Red Zone (Infected / Quarantine)',
    meaning: 'ASF cases recorded; containment in effect.',
    movement: 'Movement of live pigs and pork products out of the barangay is banned.',
    risk: 'High risk',
  },
};

const sameName = (a?: string, b?: string) => Boolean(a && b) && a!.trim().toLowerCase() === b!.trim().toLowerCase();
const dayDiff = (from: string, today: string) =>
  Math.floor((Date.parse(`${today.slice(0, 10)}T00:00:00Z`) - Date.parse(`${from.slice(0, 10)}T00:00:00Z`)) / 86400000);

export function checklistScore(audit: Partial<BarangayBiosecurityAudit>): { score: number; level: 1 | 2 | 3; passed: number; total: number } {
  const passed = CHECKLIST_ITEMS.filter(item => audit[item.key] === true).length;
  const total = CHECKLIST_ITEMS.length;
  const score = Math.round((passed / total) * 100);
  return { score, level: score >= 90 ? 3 : score >= 70 ? 2 : 1, passed, total };
}

/** Newest audit for the barangay; approved audits win over drafts of the same or older date. */
export function latestAudit(audits: BarangayBiosecurityAudit[], barangay: Pick<Barangay, 'name' | 'id'>): BarangayBiosecurityAudit | null {
  const mine = audits.filter(audit => sameName(audit.barangay, barangay.name) || (audit.barangayId && audit.barangayId === barangay.id));
  if (!mine.length) return null;
  return [...mine].sort((a, b) =>
    (b.auditDate || '').localeCompare(a.auditDate || '')
    || Number(b.reviewStatus === 'approved') - Number(a.reviewStatus === 'approved')
    || (b.updatedAt || '').localeCompare(a.updatedAt || ''))[0];
}

export const isAffected = (swine: SwineRecord) =>
  ['sick', 'quarantined', 'suspected_asf', 'asf_positive'].includes(String(swine.status))
  || swine.asfStatus === 'suspected_asf' || swine.asfStatus === 'asf_positive';

const isLive = (swine: SwineRecord) => !swine.isArchived && !['sold', 'deceased', 'archived'].includes(String(swine.status));

export interface BarangayBiosecuritySummary {
  zone: RiskLevel;
  zoneInfo: (typeof ZONE_INFO)[RiskLevel];
  audit: BarangayBiosecurityAudit | null;
  score: number | null;
  level: 1 | 2 | 3 | null;
  auditAgeDays: number | null;
  auditStale: boolean;
  checklistGaps: string[];
  registeredHeads: number;
  raisers: number;
  backyardHeads: number;
  commercialHeads: number;
  affectedHeads: number;
  readyFlagged: number;
  readyEligible: number;
  openIncidents: number;
  healthText: string;
  readyText: string;
  /** Findings that need action, most important first; empty when nothing is outstanding. */
  findings: string[];
  status: 'critical' | 'attention' | 'ok' | 'no_data';
}

export function summarizeBarangay(
  barangay: Barangay,
  swine: SwineRecord[],
  audits: BarangayBiosecurityAudit[],
  incidents: BiosecurityIncident[],
  today = new Date().toISOString().slice(0, 10),
): BarangayBiosecuritySummary {
  const zone: RiskLevel = barangay.riskLevel || 'green';
  const herd = swine.filter(item => isLive(item) && sameName(item.barangay, barangay.name));
  const affected = herd.filter(isAffected);
  const flagged = herd.filter(item => item.readyToSell || item.status === 'ready_to_sell');
  // A pig can only be shipped if it is not sick/suspected and the barangay is not under a movement ban.
  const eligible = zone === 'red' ? [] : flagged.filter(item => !isAffected(item));
  const scale = (item: SwineRecord) => String(item.farmScale || item.farmType || '').toLowerCase();
  const audit = latestAudit(audits, barangay);
  const computed = audit ? checklistScore(audit) : null;
  const auditAgeDays = audit?.auditDate ? dayDiff(audit.auditDate, today) : null;
  const auditStale = auditAgeDays !== null && auditAgeDays > AUDIT_VALID_DAYS;
  const checklistGaps = audit ? CHECKLIST_ITEMS.filter(item => audit[item.key] !== true).map(item => item.label) : [];
  const openIncidents = incidents.filter(item => !item.resolved && (sameName(item.barangay, barangay.name) || item.barangayId === barangay.id)).length;

  const findings: string[] = [];
  if (zone === 'red' && flagged.length) findings.push(`${flagged.length} head(s) marked ready to sell cannot be shipped: movement is banned in a red zone.`);
  if (affected.length) findings.push(`${affected.length} head(s) sick, quarantined or suspected ASF: isolate and report to the Municipal Agriculture Office.`);
  if (openIncidents) findings.push(`${openIncidents} biosecurity incident(s) still unresolved.`);
  if (!audit) findings.push(herd.length ? 'No biosecurity audit on record for a barangay with registered swine.' : 'No biosecurity audit on record.');
  else {
    if (auditStale) findings.push(`Last audit is ${auditAgeDays} days old (over ${AUDIT_VALID_DAYS}); schedule a new inspection.`);
    if (audit.reviewStatus !== 'approved') findings.push('Latest audit is a draft and has not been approved.');
    if (audit.asfZone && audit.asfZone !== zone) findings.push(`Audit was done under ${audit.asfZone} zone; the barangay is now ${zone}. Re-audit under current conditions.`);
    if (checklistGaps.length) findings.push(`Checklist gaps: ${checklistGaps.join(', ')}.`);
  }

  const status: BarangayBiosecuritySummary['status'] =
    zone === 'red' || affected.length || openIncidents ? 'critical'
      : findings.length ? (!audit && !herd.length ? 'no_data' : 'attention')
        : 'ok';

  return {
    zone,
    zoneInfo: ZONE_INFO[zone],
    audit,
    score: computed?.score ?? null,
    level: computed?.level ?? null,
    auditAgeDays,
    auditStale,
    checklistGaps,
    registeredHeads: herd.length,
    raisers: new Set(herd.map(item => (item.farmerName || '').trim().toLowerCase()).filter(Boolean)).size,
    backyardHeads: herd.filter(item => scale(item).includes('backyard')).length,
    commercialHeads: herd.filter(item => scale(item).includes('commercial')).length,
    affectedHeads: affected.length,
    readyFlagged: flagged.length,
    readyEligible: eligible.length,
    openIncidents,
    healthText: !herd.length
      ? 'No swine registered in this barangay.'
      : affected.length
        ? `${affected.length} of ${herd.length} head(s) sick, quarantined or suspected.`
        : `No sick, quarantined or suspected cases recorded among ${herd.length} head(s).`,
    readyText: zone === 'red' && flagged.length
      ? 'Movement ban: none can be shipped.'
      : flagged.length > eligible.length
        ? `${flagged.length - eligible.length} flagged head(s) excluded: sick or suspected.`
        : flagged.length ? 'Eligible for a shipping permit with a Veterinary Health Certificate.' : 'No heads marked ready to sell.',
    findings,
    status,
  };
}
