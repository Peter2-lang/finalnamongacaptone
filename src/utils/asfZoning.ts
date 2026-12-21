/**
 * Automatic ASF zoning for Hinunangan barangays.
 *
 * Basis: Provincial Ordinance No. 2023-144 (Bantay ASF sa Barangay), Southern Leyte:
 * - Sec. 6.3.1: after a confirmed ASF case, surveillance covers the 1 km quarantine area.
 * - Sec. 10.1: an infected (red) area is upgraded only after the recovery timetable
 *   (cleaning 30 days, downtime 20 days, sentinel animals 40 days: about 3 months) with no new case.
 *
 * Registry rule (three colours):
 * - RED (infected): the barangay has a confirmed ASF case (a swine record marked ASF positive, or a
 *   "Confirmed ASF case" incident) that is open, or was closed less than ASF_RECOVERY_DAYS ago.
 * - YELLOW (buffer / surveillance): borders a red barangay (the barangays next to it, where the
 *   1 km quarantine area reaches), or has a suspected ASF case (swine marked suspected ASF, or an
 *   open "suspected symptoms" incident).
 * - GREEN (free): every other barangay.
 */
export type AsfZone = 'green' | 'yellow' | 'red';

export const ASF_RECOVERY_DAYS = 90;
/** Two barangays border each other when their surveyed boundaries are this close (survey gaps). */
export const BARANGAY_BORDER_TOLERANCE_METERS = 100;

export interface AsfZoneResult {
  zone: AsfZone;
  /** Short explanation shown to users, e.g. "Confirmed ASF case (2 open)". */
  reason: string;
  confirmedCases: number;
  suspectedCases: number;
  /** Red barangays that put this barangay in the buffer. */
  nearRedBarangays: string[];
  /** Last day of the recovery period when the only cases are closed. */
  recoveryUntil?: string;
}

export interface AsfSwineInput { barangay?: string | null; status?: string | null; isArchived?: boolean | null }
export interface AsfIncidentInput {
  barangay?: string | null;
  type?: string | null;
  resolved?: boolean | null;
  reportDate?: string | null;
  resolvedAt?: string | null;
  updatedAt?: string | null;
}

const key = (name: string | null | undefined) => (name || '').trim().toLowerCase();
const statusOf = (value: string | null | undefined) => (value || '').trim().toLowerCase().replace(/[ -]+/g, '_');
const day = (value: string | null | undefined) => (value && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : '');
const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);

export const CONFIRMED_ASF_INCIDENT = 'confirmed_asf';
export const SUSPECTED_ASF_INCIDENT = 'suspected_symptoms';

export function computeAsfZones(
  barangayNames: readonly string[],
  swine: readonly AsfSwineInput[],
  incidents: readonly AsfIncidentInput[],
  neighbors: Readonly<Record<string, readonly string[]>>,
  today = new Date().toISOString().slice(0, 10),
): Map<string, AsfZoneResult> {
  const confirmedOpen = new Map<string, number>();
  const suspected = new Map<string, number>();
  const recovery = new Map<string, string>();
  const bump = (map: Map<string, number>, name: string) => map.set(name, (map.get(name) || 0) + 1);

  for (const pig of swine) {
    if (!pig || pig.isArchived) continue;
    const status = statusOf(pig.status);
    if (status === 'asf_positive') bump(confirmedOpen, key(pig.barangay));
    else if (status === 'suspected_asf') bump(suspected, key(pig.barangay));
  }
  for (const incident of incidents) {
    if (!incident) continue;
    const name = key(incident.barangay);
    if (!name) continue;
    if (incident.type === CONFIRMED_ASF_INCIDENT) {
      if (!incident.resolved) bump(confirmedOpen, name);
      else {
        const closed = day(incident.resolvedAt) || day(incident.updatedAt) || day(incident.reportDate);
        const until = closed ? addDays(closed, ASF_RECOVERY_DAYS) : '';
        if (until && until >= today && (!recovery.has(name) || recovery.get(name)! < until)) recovery.set(name, until);
      }
    } else if (incident.type === SUSPECTED_ASF_INCIDENT && !incident.resolved) {
      bump(suspected, name);
    }
  }

  const red = new Set<string>();
  for (const name of barangayNames) if (confirmedOpen.has(key(name)) || recovery.has(key(name))) red.add(key(name));
  const neighborsByKey = new Map(Object.entries(neighbors).map(([name, list]) => [key(name), list]));

  const zones = new Map<string, AsfZoneResult>();
  for (const name of barangayNames) {
    const id = key(name);
    const confirmed = confirmedOpen.get(id) || 0;
    const suspectedCount = suspected.get(id) || 0;
    const nearRed = (neighborsByKey.get(id) || []).filter(other => red.has(key(other)));
    if (red.has(id)) {
      zones.set(name, {
        zone: 'red', confirmedCases: confirmed, suspectedCases: suspectedCount, nearRedBarangays: nearRed,
        reason: confirmed ? `Confirmed ASF case (${confirmed} open)` : `Recovery period after a confirmed ASF case, until ${recovery.get(id)}`,
        recoveryUntil: confirmed ? undefined : recovery.get(id),
      });
    } else if (nearRed.length || suspectedCount) {
      zones.set(name, {
        zone: 'yellow', confirmedCases: 0, suspectedCases: suspectedCount, nearRedBarangays: nearRed,
        reason: nearRed.length
          ? `Borders red zone: ${nearRed.join(', ')}`
          : `Suspected ASF case under surveillance (${suspectedCount})`,
      });
    } else {
      zones.set(name, { zone: 'green', confirmedCases: 0, suspectedCases: 0, nearRedBarangays: [], reason: 'No confirmed or suspected ASF case' });
    }
  }
  return zones;
}

// --- Geometry (used to generate the neighbour table) -------------------------------------------

type LatLng = readonly [number, number];
const METERS_PER_DEGREE = 111_320;

function toXY(point: LatLng, cosLat: number): [number, number] {
  return [point[1] * METERS_PER_DEGREE * cosLat, point[0] * METERS_PER_DEGREE];
}

function pointSegment(p: [number, number], a: [number, number], b: [number, number]): number {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const length = dx * dx + dy * dy;
  const t = length ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / length)) : 0;
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/** Shortest distance in metres between two polygon outlines (0 when they touch or overlap edges). */
export function polygonDistanceMeters(a: readonly LatLng[], b: readonly LatLng[], stopBelow = 0): number {
  if (!a.length || !b.length) return Infinity;
  const cosLat = Math.cos(((a[0][0] + b[0][0]) / 2) * Math.PI / 180);
  const pa = a.map(point => toXY(point, cosLat));
  const pb = b.map(point => toXY(point, cosLat));
  const box = (points: [number, number][]) => points.reduce((r, [x, y]) => [Math.min(r[0], x), Math.min(r[1], y), Math.max(r[2], x), Math.max(r[3], y)], [Infinity, Infinity, -Infinity, -Infinity]);
  const [ax1, ay1, ax2, ay2] = box(pa), [bx1, by1, bx2, by2] = box(pb);
  const gap = Math.hypot(Math.max(0, bx1 - ax2, ax1 - bx2), Math.max(0, by1 - ay2, ay1 - by2));
  if (gap > Math.max(stopBelow, 1) * 5) return gap;
  let best = Infinity;
  const scan = (points: [number, number][], ring: [number, number][]) => {
    for (const p of points) {
      for (let i = 0; i < ring.length; i++) {
        const d = pointSegment(p, ring[i], ring[(i + 1) % ring.length]);
        if (d < best) { best = d; if (best <= Math.min(stopBelow, 1)) return; }
      }
    }
  };
  scan(pa, pb);
  if (best > Math.min(stopBelow, 1)) scan(pb, pa);
  return best;
}
