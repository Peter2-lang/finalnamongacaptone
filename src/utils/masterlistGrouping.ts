import type { SwineRecord } from '../types';
import { normalizeBarangay, normalizeContact, normalizeFarmerName } from './farmerIdentity.ts';

/** One masterlist line: identical swine of the same raiser are counted as heads on a single row. */
export interface MasterlistRow {
  key: string;
  record: SwineRecord;
  records: SwineRecord[];
  heads: number;
  /** Sum of recorded weights (kg); null when no head in the row has a weight. */
  totalWeightKg: number | null;
}

const dateKey = (value: unknown): string => {
  const text = String(value ?? '').trim();
  if (!text) return '';
  const iso = /^(\d{4}-\d{2}-\d{2})/.exec(text);
  if (iso) return iso[1];
  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? text.toLowerCase() : parsed.toISOString().slice(0, 10);
};
const clean = (value: unknown) => String(value ?? '').trim().toLowerCase().replace(/\s+/g, ' ');

/** Everything a masterlist row shows (and what makes two pigs "the same"), normalised. */
export function masterlistRowKey(record: SwineRecord): string {
  const r = record as SwineRecord & Record<string, unknown>;
  return [
    normalizeFarmerName(r.farmerName),
    normalizeBarangay(r.barangay),
    normalizeContact(r.farmerContact as string),
    dateKey(r.farmerBirthday ?? r.farmer_birthday),
    dateKey(r.birthDate ?? r.dateOfBirth ?? r.date_of_birth ?? r.dob),
    clean(r.breed),
    clean(r.gender ?? r.sex),
    clean(r.swineType ?? r.swineCategory),
    clean(r.farmScale ?? r.farmType),
    clean(r.biosecurityStatus),
    r.weightKg === null || r.weightKg === undefined || String(r.weightKg).trim() === '' ? '' : String(Number(r.weightKg)),
  ].join('|');
}

/**
 * Groups identical swine records (same raiser, barangay, birth date, breed, sex, type, scale,
 * biosecurity status and weight) into one row with a head count. Order follows the first record of
 * each group; records that differ in anything shown stay on their own rows.
 */
export function groupMasterlistRows(records: SwineRecord[]): MasterlistRow[] {
  const rows = new Map<string, MasterlistRow>();
  for (const record of records) {
    const key = masterlistRowKey(record);
    const weight = Number(record.weightKg);
    const hasWeight = record.weightKg !== null && record.weightKg !== undefined && Number.isFinite(weight);
    const row = rows.get(key);
    if (row) {
      row.records.push(record);
      row.heads += 1;
      if (hasWeight) row.totalWeightKg = (row.totalWeightKg ?? 0) + weight;
    } else {
      rows.set(key, { key, record, records: [record], heads: 1, totalWeightKg: hasWeight ? weight : null });
    }
  }
  return [...rows.values()];
}

/** Distinct raisers: names compared without case, accents or punctuation, per barangay. */
export function countDistinctRaisers(records: SwineRecord[]): number {
  return new Set(records
    .filter(record => normalizeFarmerName(record.farmerName))
    .map(record => `${normalizeFarmerName(record.farmerName)}|${normalizeBarangay(record.barangay)}`)).size;
}
