import type { RegistryFieldType } from '../types';

export const IMPORT_LIMITS = { bytes: 10 * 1024 * 1024, rows: 10000, columns: 150, cellChars: 20000, batch: 25 };
const forbidden = new Set(['__proto__', 'prototype', 'constructor']);
export function assertSafeImportKey(key: string) {
  if (!key.trim() || key.length > 120 || forbidden.has(key.toLowerCase()) || /[\x00-\x1f]/.test(key)) {
    throw new Error(`Unsupported import field name: ${JSON.stringify(key)}.`);
  }
}
export function assertSafeImportValue(value: unknown, depth = 0): void {
  if (depth > 8) throw new Error('Imported values are nested too deeply.');
  if (typeof value === 'string' && value.length > IMPORT_LIMITS.cellChars) throw new Error('An imported value exceeds 20,000 characters.');
  if (typeof value === 'number' && !Number.isFinite(value)) throw new Error('Imported numbers must be finite.');
  if (value && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) { assertSafeImportKey(key); assertSafeImportValue(item, depth + 1); }
  }
}
/**
 * The system's own full backup keeps swine under "swine" with nested helper objects
 * (age, biosecurity). Only scalar columns and custom fields are importable; accounts,
 * messages and settings in that backup are never read here.
 */
function registryBackupSwine(value: unknown): unknown {
  if (!Array.isArray(value)) return undefined;
  return value.map(row => {
    if (!row || typeof row !== 'object' || Array.isArray(row)) return row;
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(row)) {
      if (key === 'customFields' || item === null || typeof item !== 'object') out[key] = item;
    }
    return out;
  });
}
/** Both JSON and spreadsheet readers pass through the same dataset contract. */
export function normalizeImportDataset(input: unknown, options: { maxRows?: number } = {}): { rows: Record<string, any>[]; headers: string[] } {
  const maxRows = options.maxRows ?? IMPORT_LIMITS.rows;
  const container = input as {records?: unknown; data?: unknown; swine?: unknown};
  const data = Array.isArray(input) ? input : container?.records ?? container?.data ?? registryBackupSwine(container?.swine);
  if (!Array.isArray(data) || !data.length) {
    const keys = input && typeof input === 'object' && !Array.isArray(input) ? Object.keys(input).slice(0, 6) : [];
    throw new Error(`Unrecognized JSON layout${keys.length ? ` (top-level keys: ${keys.join(', ')})` : ''}. Use an array of records, an object with a "records" or "data" array, a DA Hinunangan system backup, or a Livestock Registry full backup.`);
  }
  if (data.length > maxRows) throw new Error(`A file supports up to ${maxRows.toLocaleString()} records. Split larger files before importing.`);
  const headers = new Set<string>();
  const rows = data.map((row, index) => {
    if (!row || typeof row !== 'object' || Array.isArray(row)) throw new Error(`Row ${index + 1} must be a record object.`);
    assertSafeImportValue(row);
    const flat = Object.create(null) as Record<string, any>;
    for (const [key, value] of Object.entries(row)) {
      if (key === 'customFields' || key === 'custom_fields') {
        if (value === null) continue;
        if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`Row ${index + 1}: ${key} must be an object.`);
        for (const [customKey, customValue] of Object.entries(value)) {
          if (Object.hasOwn(row, customKey) || Object.hasOwn(flat, customKey)) throw new Error(`Row ${index + 1}: conflicting field ${customKey}.`);
          flat[customKey] = customValue;
        }
      } else flat[key] = value;
    }
    Object.keys(flat).forEach(key => headers.add(key));
    return flat;
  });
  if (!headers.size || headers.size > IMPORT_LIMITS.columns) throw new Error(`Import supports 1–${IMPORT_LIMITS.columns} unique columns.`);
  return {rows, headers: [...headers]};
}
export function validIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
const MONTH_NAMES = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
const pad = (n: number) => String(n).padStart(2, '0');
const isoOf = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;
/** Spreadsheet Date cells are midnight local time; keep that calendar day. */
function localIsoDate(date: Date): string {
  return isoOf(date.getFullYear(), date.getMonth() + 1, date.getDate());
}
/**
 * Accepts the date styles found in barangay and DA lists: 2026-12-10, 2026/12/10, 12/10/2026 and
 * 12-10-2026 (month first, the Philippine convention; day first when the first number is above 12),
 * "Dec 10, 2026", "10 December 2026" and Excel serial numbers. Returns '' when unrecognised.
 */
export function parseFlexibleDate(text: string): string {
  const value = text.trim().replace(/\s+/g, ' ');
  if (!value) return '';
  let m = value.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (m) return isoOf(+m[1], +m[2], +m[3]);
  m = value.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/);
  if (m) {
    let [a, b] = [+m[1], +m[2]];
    const year = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    if (a > 12 && b <= 12) [a, b] = [b, a];
    return isoOf(year, a, b);
  }
  m = value.match(/^([a-z]+)\.? (\d{1,2})(?:st|nd|rd|th)?,? (\d{4})$/i);
  if (m && MONTH_NAMES.indexOf(m[1].slice(0, 3).toLowerCase()) >= 0) return isoOf(+m[3], MONTH_NAMES.indexOf(m[1].slice(0, 3).toLowerCase()) + 1, +m[2]);
  m = value.match(/^(\d{1,2})(?:st|nd|rd|th)? (?:day of )?([a-z]+)\.?,? (\d{4})$/i);
  if (m && MONTH_NAMES.indexOf(m[2].slice(0, 3).toLowerCase()) >= 0) return isoOf(+m[3], MONTH_NAMES.indexOf(m[2].slice(0, 3).toLowerCase()) + 1, +m[1]);
  if (/^\d{5}(\.\d+)?$/.test(value)) {
    // Excel serial date (days since 1899-12-30).
    const date = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(value)) * 86400000);
    return isoOf(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
  }
  return '';
}

export function coerceImportValue(value: any, type: RegistryFieldType): any {
  if (value === undefined || value === null || value === '') return value;
  if (type === 'number') {
    if (typeof value === 'boolean' || typeof value === 'object' || !Number.isFinite(Number(String(value).replace(/,/g, '')))) throw new Error('must be a valid number');
    return Number(String(value).replace(/,/g, ''));
  }
  if (type === 'checkbox' || type === 'yes_no') {
    if (typeof value === 'boolean') return value;
    const text = String(value).trim().toLowerCase();
    if (['true','yes','1','y','oo'].includes(text)) return true;
    if (['false','no','0','n','dili','hindi'].includes(text)) return false;
    throw new Error('must be true/false or yes/no');
  }
  if (type === 'date') {
    const text = value instanceof Date ? localIsoDate(value) : parseFlexibleDate(String(value).trim());
    if (!text || !validIsoDate(text)) throw new Error('must be a date such as 2026-12-10, 12/10/2026 or Dec 10, 2026');
    return text;
  }
  // Preserve source values for text/mixed JSON fields, including false and zero.
  return value;
}
export function stableImportFingerprint(row: Record<string, unknown>): string {
  const stable = (value: any): any => value && typeof value === 'object'
    ? Array.isArray(value) ? value.map(stable) : Object.fromEntries(Object.keys(value).sort().map(k => [k, stable(value[k])])) : value;
  return JSON.stringify(stable(row));
}
