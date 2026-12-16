/**
 * Converter for "Livestock Registry FULL BACKUP" JSON files produced by the
 * earlier barangay livestock registry app (farmers + batches with headCount).
 *
 * That format is not a flat records array, so the importer used to reject it with
 * "Provide a nonempty array of records". This module turns it into one swine row
 * per head (the registry is per-pig), using only farmer and batch data.
 *
 * Never imported: account PIN/code hashes, security questions, messages,
 * notifications, agents, ratings and sales. Deleted, inactive, empty and
 * non-swine batches are skipped and counted in the summary.
 */
import { classifyFarmScale } from './swineRegistryLogic';

export const LEGACY_BACKUP_MAX_HEADS = 20000;
/** A single batch above this is almost certainly a typo, so it is held back for review. */
export const LEGACY_BATCH_MAX_HEADS = 500;

export interface LegacyBackupSummary {
  source: 'livestock_registry_full_backup';
  appVersion: string;
  farmers: number;
  batches: number;
  swineBatchesImported: number;
  headsImported: number;
  farmersWithSwine: number;
  skipped: {
    nonSwineBatches: number;
    inactiveOrEmptyBatches: number;
    deletedRecords: number;
    orphanBatches: number;
    outsideScopeHeads: number;
    oversizedBatches: number;
  };
  ignoredSections: string[];
  byType: Record<'sow' | 'boar' | 'fattening', number>;
}

export interface LegacyConversionOptions {
  /** Focal persons only see rows for their own barangay. */
  barangayScope?: string;
  /** ISO date used for age-based staging; defaults to today. */
  today?: string;
}

const LEGACY_HEADERS = [
  'Farmer Name', 'Barangay', 'Contact Number', 'Birth Date', 'Breed',
  'Swine Type', 'Gender', 'Farm Scale', 'Notes',
] as const;

type LegacyFarmer = Record<string, any> & { id: string; name?: string; barangay?: string };
type LegacyBatch = Record<string, any> & { id: string; farmerId?: string; headCount?: number };

export function isLegacyLivestockBackup(input: unknown): input is { farmers: LegacyFarmer[]; batches: LegacyBatch[] } {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return false;
  const value = input as Record<string, unknown>;
  if (!Array.isArray(value.farmers) || !Array.isArray(value.batches)) return false;
  const sample = value.batches.find(item => item && typeof item === 'object') as Record<string, unknown> | undefined;
  // Only claim the file when batch rows look like the legacy shape.
  return !sample || ('headCount' in sample && 'farmerId' in sample);
}

const clean = (value: unknown) => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
const key = (value: string) => value.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const deletedId = (raw: string) => raw.split('|')[0];
/** The legacy app shortened the two island barangays; use the official names. */
const LEGACY_BARANGAY_NAMES: Record<string, string> = { sanpablo: 'San Pablo Island', sanpedro: 'San Pedro Island' };
const officialBarangay = (raw: string) => LEGACY_BARANGAY_NAMES[key(raw)] || raw;

/** "UPGRADED", "upgraded" and "Upgraded" become one value; acronyms like F1 stay. */
export function normalizeLegacyBreed(raw: unknown): string {
  const text = clean(raw);
  if (!text) return '';
  return text.toLowerCase().replace(/\b([a-z])([a-z]*)/g, (_, first: string, rest: string) => first.toUpperCase() + rest)
    .replace(/\bF(\d)\b/gi, 'F$1');
}

function isoDate(value: unknown, today: string): string {
  const text = clean(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return '';
  const parsed = new Date(`${text}T00:00:00Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== text || text > today) return '';
  return text;
}

/** DA-BAI growth matrix stages used across the registry (see swineMatrixCalculator). */
export function fatteningStageForBirthDate(birthDate: string, today: string): 'piglet' | 'grower' | 'finisher' {
  if (!birthDate) return 'finisher';
  const days = Math.floor((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${birthDate}T00:00:00Z`)) / 86400000);
  if (days <= 60) return 'piglet';
  if (days <= 120) return 'grower';
  return 'finisher';
}

function legacyKind(type: unknown): 'sow' | 'boar' | 'fattening' | null {
  const text = clean(type).toLowerCase();
  if (!text.startsWith('swine')) return null;
  if (text.includes('sow')) return 'sow';
  if (text.includes('boar')) return 'boar';
  return 'fattening';
}

/** Stable marker that lets the importer recognise rows it already brought in. */
export const legacyHeadRef = (batchId: string, head: number) => `[legacy:${batchId}#${head}]`;
export const LEGACY_REF_PATTERN = /\[legacy:[A-Za-z0-9_-]{1,80}#\d{1,5}\]/g;

export function convertLegacyLivestockBackup(input: unknown, options: LegacyConversionOptions = {}) {
  if (!isLegacyLivestockBackup(input)) throw new Error('This is not a Livestock Registry full backup.');
  const today = options.today || new Date().toISOString().slice(0, 10);
  const backup = input as Record<string, any>;
  const deleted = new Set(Object.keys(backup.deletedIds && typeof backup.deletedIds === 'object' ? backup.deletedIds : {}).map(deletedId));
  const scope = options.barangayScope ? key(options.barangayScope) : '';

  const summary: LegacyBackupSummary = {
    source: 'livestock_registry_full_backup',
    appVersion: clean(backup.appVersion) || 'unknown',
    farmers: backup.farmers.length,
    batches: backup.batches.length,
    swineBatchesImported: 0,
    headsImported: 0,
    farmersWithSwine: 0,
    skipped: { nonSwineBatches: 0, inactiveOrEmptyBatches: 0, deletedRecords: 0, orphanBatches: 0, outsideScopeHeads: 0, oversizedBatches: 0 },
    ignoredSections: Object.keys(backup).filter(name => !['farmers', 'batches', 'barangays', 'deletedIds', 'rev', 'appVersion'].includes(name)),
    byType: { sow: 0, boar: 0, fattening: 0 },
  };

  const farmers = new Map<string, LegacyFarmer>();
  for (const farmer of backup.farmers as LegacyFarmer[]) {
    if (!farmer || typeof farmer !== 'object' || typeof farmer.id !== 'string') continue;
    if (deleted.has(farmer.id)) { summary.skipped.deletedRecords++; continue; }
    if (!clean(farmer.name) || !clean(farmer.barangay)) continue;
    farmers.set(farmer.id, farmer);
  }

  const eligible: { batch: LegacyBatch; farmer: LegacyFarmer; kind: 'sow' | 'boar' | 'fattening'; heads: number }[] = [];
  for (const batch of backup.batches as LegacyBatch[]) {
    if (!batch || typeof batch !== 'object' || typeof batch.id !== 'string') continue;
    if (deleted.has(batch.id)) { summary.skipped.deletedRecords++; continue; }
    const kind = legacyKind(batch.type);
    if (!kind) { summary.skipped.nonSwineBatches++; continue; }
    const heads = Number(batch.headCount);
    if (batch.active === false || !Number.isInteger(heads) || heads <= 0) { summary.skipped.inactiveOrEmptyBatches++; continue; }
    const farmer = farmers.get(String(batch.farmerId));
    if (!farmer) { summary.skipped.orphanBatches++; continue; }
    if (heads > LEGACY_BATCH_MAX_HEADS) { summary.skipped.oversizedBatches++; continue; }
    if (scope && key(officialBarangay(clean(batch.barangay) || clean(farmer.barangay))) !== scope) { summary.skipped.outsideScopeHeads += heads; continue; }
    eligible.push({ batch, farmer, kind, heads });
  }

  // Farm scale follows the farmer's total active swine headcount (RA/MO thresholds).
  const headsPerFarmer = new Map<string, number>();
  for (const item of eligible) headsPerFarmer.set(item.farmer.id, (headsPerFarmer.get(item.farmer.id) || 0) + item.heads);
  const total = eligible.reduce((sum, item) => sum + item.heads, 0);
  if (total > LEGACY_BACKUP_MAX_HEADS) {
    throw new Error(`This backup has ${total.toLocaleString()} active swine heads; the importer supports up to ${LEGACY_BACKUP_MAX_HEADS.toLocaleString()} per file.`);
  }

  const rows: Record<string, any>[] = [];
  for (const { batch, farmer, kind, heads } of eligible) {
    const birthDate = isoDate(batch.birthDate, today);
    const swineType = kind === 'fattening' ? fatteningStageForBirthDate(birthDate, today) : kind;
    const details = [
      clean(farmer.purok) && `Purok: ${clean(farmer.purok)}`,
      clean(batch.color) && `Color: ${clean(batch.color)}`,
      batch.insured === true && `Insured${isoDate(batch.dateInsured, today) ? ` ${isoDate(batch.dateInsured, today)}` : ''}`,
      clean(farmer.raiserType) && clean(farmer.raiserType) !== 'None' && `Raiser: ${clean(farmer.raiserType)}`,
      !birthDate && 'Birth date not recorded in backup',
    ].filter(Boolean).join('; ');
    summary.swineBatchesImported++;
    summary.byType[kind] += heads;
    for (let head = 1; head <= heads; head++) {
      rows.push({
        'Farmer Name': clean(farmer.name),
        Barangay: officialBarangay(clean(batch.barangay) || clean(farmer.barangay)),
        'Contact Number': clean(farmer.contact),
        'Birth Date': birthDate,
        Breed: normalizeLegacyBreed(batch.breed),
        'Swine Type': swineType,
        Gender: kind === 'sow' ? 'female' : kind === 'boar' ? 'male' : '',
        'Farm Scale': classifyFarmScale(headsPerFarmer.get(farmer.id)),
        Notes: `Imported from Livestock Registry backup ${legacyHeadRef(batch.id, head)} head ${head} of ${heads}${details ? `. ${details}` : ''}`,
      });
    }
  }
  summary.headsImported = rows.length;
  summary.farmersWithSwine = headsPerFarmer.size;
  if (!rows.length) {
    throw new Error(scope
      ? `The backup has no active swine for ${options.barangayScope}.`
      : 'The backup has no active swine batches to import.');
  }
  return { rows, headers: [...LEGACY_HEADERS], summary };
}

export function describeLegacySummary(summary: LegacyBackupSummary): string {
  const s = summary.skipped;
  const skipped = [
    s.nonSwineBatches && `${s.nonSwineBatches} non-swine batches (carabao, cattle, goats, poultry)`,
    s.inactiveOrEmptyBatches && `${s.inactiveOrEmptyBatches} sold-out, inactive or empty batches`,
    s.deletedRecords && `${s.deletedRecords} deleted records`,
    s.orphanBatches && `${s.orphanBatches} batches without a farmer`,
    s.oversizedBatches && `${s.oversizedBatches} batches over ${LEGACY_BATCH_MAX_HEADS} heads (check for typos)`,
    s.outsideScopeHeads && `${s.outsideScopeHeads.toLocaleString()} heads outside your barangay`,
  ].filter(Boolean);
  return `Livestock Registry backup (v${summary.appVersion}) detected: ${summary.headsImported.toLocaleString()} swine heads from ${summary.swineBatchesImported.toLocaleString()} batches of ${summary.farmersWithSwine.toLocaleString()} farmers `
    + `(${summary.byType.fattening.toLocaleString()} fattening, ${summary.byType.sow.toLocaleString()} sows, ${summary.byType.boar.toLocaleString()} boars). `
    + (skipped.length ? `Skipped: ${skipped.join(', ')}. ` : '')
    + 'Account PINs, security answers, messages, notifications, agents and sales history are not imported.';
}
