/**
 * Approximate farm pins for swine records that have no usable GPS.
 *
 * Only records without a valid location are given one; records that already have GPS are never
 * changed. Every pig of the same farm (farmer + barangay) gets the same pin. When the farm already
 * has a located pig in that barangay, its location is reused; otherwise a point is chosen inside the
 * barangay's surveyed boundary, at least EDGE_MARGIN_METERS from the edge. The point is derived
 * from the farm, so running the tool again gives the same result.
 *
 * Pins made here are recorded as `gpsAutoPinned` so the map can show them as approximate until the
 * farm's real GPS is recorded.
 */
import { HINUNANGAN_BARANGAYS } from '../data/barangays';
import { HINUNANGAN_BARANGAY_BOUNDARIES } from '../data/hinunanganBoundariesGeoJSON';
import { findBarangayContainingPoint } from './gisLocation';

export const EDGE_MARGIN_METERS = 60;

export interface AutoPinRow {
  id: string;
  farmerId?: string | null;
  farmerName?: string | null;
  barangay?: string | null;
  latitude?: string | number | null;
  longitude?: string | number | null;
}

export interface AutoPinUpdate {
  id: string;
  latitude: number;
  longitude: number;
  /** The stored latitude when planned; the update is skipped if it changed meanwhile. */
  previousLatitude: string;
  farmKey: string;
  barangay: string;
  reusedFarmLocation: boolean;
}

export interface AutoPinPlan {
  updates: AutoPinUpdate[];
  farms: number;
  alreadyLocated: number;
  byBarangay: Record<string, { records: number; farms: number }>;
  skipped: { id: string; reason: string }[];
}

type LatLng = readonly [number, number];
const normalize = (value: string | null | undefined) =>
  (value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/^sto\.?\s+/, 'santo ').replace(/[^a-z0-9]+/g, ' ').trim();

const POLYGONS = new Map<string, { name: string; ring: readonly LatLng[] }>(
  Object.entries(HINUNANGAN_BARANGAY_BOUNDARIES).map(([name, ring]) => [normalize(name), { name, ring }]),
);
const CENTERS = new Map(HINUNANGAN_BARANGAYS.map(b => [normalize(b.name), [b.latitude, b.longitude] as const]));

const toNumber = (value: string | number | null | undefined) => {
  if (value === null || value === undefined || value === '') return NaN;
  const number = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(number) ? number : NaN;
};

export function hasUsableLocation(row: AutoPinRow): boolean {
  const lat = toNumber(row.latitude);
  const lng = toNumber(row.longitude);
  return Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0) && Boolean(findBarangayContainingPoint(lat, lng));
}

function insideRing(lat: number, lng: number, ring: readonly LatLng[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [yi, xi] = ring[i];
    const [yj, xj] = ring[j];
    if ((yi > lat) !== (yj > lat) && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function distanceToEdgeMeters(lat: number, lng: number, ring: readonly LatLng[]): number {
  const cosLat = Math.cos(lat * Math.PI / 180);
  const px = lng * 111_320 * cosLat, py = lat * 111_320;
  let best = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const [ay, ax] = ring[i];
    const [by, bx] = ring[(i + 1) % ring.length];
    const x1 = ax * 111_320 * cosLat, y1 = ay * 111_320, x2 = bx * 111_320 * cosLat, y2 = by * 111_320;
    const dx = x2 - x1, dy = y2 - y1, length = dx * dx + dy * dy;
    const t = length ? Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / length)) : 0;
    best = Math.min(best, Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy)));
  }
  return best;
}

function seededRandom(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  let state = h >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A repeatable point inside the barangay, away from its edge. */
export function pointInsideBarangay(barangay: string, seed: string): [number, number] | null {
  const polygon = POLYGONS.get(normalize(barangay));
  if (!polygon || polygon.ring.length < 3) return null;
  const ring = polygon.ring;
  let minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity;
  for (const [lat, lng] of ring) {
    minLat = Math.min(minLat, lat); maxLat = Math.max(maxLat, lat);
    minLng = Math.min(minLng, lng); maxLng = Math.max(maxLng, lng);
  }
  const random = seededRandom(`${normalize(barangay)}|${seed}`);
  let fallback: [number, number] | null = null;
  for (let attempt = 0; attempt < 800; attempt++) {
    const lat = minLat + random() * (maxLat - minLat);
    const lng = minLng + random() * (maxLng - minLng);
    if (!insideRing(lat, lng, ring)) continue;
    // Must resolve to this barangay with the same test the map uses (no overlap with a neighbour).
    if (findBarangayContainingPoint(lat, lng) !== polygon.name) continue;
    fallback ??= [lat, lng];
    if (distanceToEdgeMeters(lat, lng, ring) >= EDGE_MARGIN_METERS) return [Number(lat.toFixed(6)), Number(lng.toFixed(6))];
  }
  if (fallback) return [Number(fallback[0].toFixed(6)), Number(fallback[1].toFixed(6))];
  const center = CENTERS.get(normalize(barangay));
  return center && findBarangayContainingPoint(center[0], center[1]) === polygon.name ? [center[0], center[1]] : null;
}

export function farmKeyOf(row: AutoPinRow): string {
  return row.farmerId ? `farmer:${row.farmerId}` : `name:${normalize(row.farmerName)}|${normalize(row.barangay)}`;
}

export function planAutoPins(rows: readonly AutoPinRow[]): AutoPinPlan {
  const plan: AutoPinPlan = { updates: [], farms: 0, alreadyLocated: 0, byBarangay: {}, skipped: [] };
  // Locations a farm already has, per barangay.
  const known = new Map<string, [number, number]>();
  for (const row of rows) {
    if (!hasUsableLocation(row)) continue;
    plan.alreadyLocated++;
    const lat = toNumber(row.latitude), lng = toNumber(row.longitude);
    const placed = findBarangayContainingPoint(lat, lng);
    const key = `${farmKeyOf(row)}@${normalize(placed)}`;
    if (!known.has(key)) known.set(key, [lat, lng]);
  }
  const farmPoints = new Map<string, { point: [number, number]; reused: boolean }>();
  for (const row of rows) {
    if (hasUsableLocation(row)) continue;
    const polygon = POLYGONS.get(normalize(row.barangay));
    if (!polygon) { plan.skipped.push({ id: row.id, reason: `No surveyed boundary for barangay "${row.barangay || ''}"` }); continue; }
    const farmKey = farmKeyOf(row);
    const placeKey = `${farmKey}@${normalize(polygon.name)}`;
    let farm = farmPoints.get(placeKey);
    if (!farm) {
      const existing = known.get(placeKey);
      const point = existing || pointInsideBarangay(polygon.name, farmKey);
      if (!point) { plan.skipped.push({ id: row.id, reason: `No point found inside ${polygon.name}` }); continue; }
      farm = { point, reused: Boolean(existing) };
      farmPoints.set(placeKey, farm);
      plan.farms++;
      const stats = plan.byBarangay[polygon.name] ||= { records: 0, farms: 0 };
      stats.farms++;
    }
    plan.byBarangay[polygon.name].records++;
    plan.updates.push({
      id: row.id,
      latitude: farm.point[0],
      longitude: farm.point[1],
      previousLatitude: row.latitude === null || row.latitude === undefined ? '' : String(row.latitude),
      farmKey,
      barangay: polygon.name,
      reusedFarmLocation: farm.reused,
    });
  }
  return plan;
}

/** True when a record's location is still the approximate pin made by this tool. */
export function isAutoPinnedLocation(record: { latitude?: number; longitude?: number; customFields?: Record<string, any> | null }): boolean {
  const pin = record.customFields?.gpsAutoPinned;
  return Boolean(pin && typeof pin === 'object' &&
    Math.abs(Number(pin.latitude) - Number(record.latitude)) < 1e-7 &&
    Math.abs(Number(pin.longitude) - Number(record.longitude)) < 1e-7);
}
