import { INITIAL_REGISTRY_FORM_SCHEMA } from '../data/initialFormSchema.ts';
import {validateSwineMutation} from '../server/swineMutationValidation.ts';
import { getDatabaseDiagnostic } from './diagnostics.ts';
import { randomUUID } from 'node:crypto';
import { db, pool } from './index.ts';
import { barangays, farmers, swineRecords, registrySchema, systemSettings } from './schema.ts';
import { normalizeContact, normalizeFarmerName } from '../utils/farmerIdentity.ts';
import { eq, inArray, and, ilike, or, desc, sql } from 'drizzle-orm';
import { SwineRecord } from '../types.ts';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
import {
  calculateSwineAge,
  getEstimatedWeightRange,
  getBarangayASFZone,
  classifyFarmScale,
} from '../utils/swineRegistryLogic.ts';

/**
 * Safely convert a database boolean value.
 * Prevents Boolean("false") from becoming true.
 */
function toSafeBoolean(value: any, defaultValue = false): boolean {
  if (value === undefined || value === null || value === '') {
    return defaultValue;
  }

  if (typeof value === 'boolean') {
    return value;
  }

  if (typeof value === 'number') {
    return value !== 0;
  }

  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();

    if (
      normalized === 'false' ||
      normalized === '0' ||
      normalized === 'no' ||
      normalized === 'off'
    ) {
      return false;
    }

    if (
      normalized === 'true' ||
      normalized === '1' ||
      normalized === 'yes' ||
      normalized === 'on'
    ) {
      return true;
    }
  }

  return Boolean(value);
}

/**
 * Safely convert a value to a finite number.
 */
function toSafeNumber(
  value: any,
  fallback: number | null = null
): number | null {
  if (value === undefined || value === null || value === '') {
    return fallback;
  }

  const numberValue = Number(value);

  return Number.isFinite(numberValue) ? numberValue : fallback;
}

function sanitizeDatabaseDiagnostic(value: unknown): string {
  return String(value ?? '')
    .replace(/(postgres(?:ql)?:\/\/)[^\s/@]+@/gi, '$1[REDACTED]@')
    .replace(/\b(password|service[_ -]?key|api[_ -]?key|jwt|authorization|cookie)\s*[:=]\s*([^\s,;]+)/gi, '$1=[REDACTED]')
    .replace(/\bBearer\s+[^\s,;]+/gi, 'Bearer [REDACTED]');
}

function toJsonSafeValue(value: any, seen = new WeakSet<object>()): any {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') {
    return value;
  }

  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : undefined;
  }

  if (Array.isArray(value)) {
    if (seen.has(value)) return null;
    seen.add(value);
    return value.map(item => toJsonSafeValue(item, seen) ?? null);
  }

  if (typeof value === 'object') {
    if (seen.has(value)) return undefined;
    seen.add(value);
    const result: Record<string, unknown> = {};
    Object.entries(value).forEach(([key, item]) => {
      const safeValue = toJsonSafeValue(item, seen);
      if (safeValue !== undefined) result[key] = safeValue;
    });
    return result;
  }

  return undefined;
}

/**
 * Extract useful PostgreSQL information without exposing credentials.
 */
function getDatabaseErrorInfo(error: any) {
  const causes: any[] = [];
  const pending = [error];
  while (pending.length > 0 && causes.length < 8) {
    const current = pending.shift();
    if (!current || causes.includes(current)) continue;
    causes.push(current);
    if (current.cause) pending.push(current.cause);
    if (current.originalError) pending.push(current.originalError);
  }

  const firstDefined = (key: string) => causes
    .map(cause => cause?.[key])
    .find(value => value !== undefined && value !== null && value !== '');
  const rawCode = firstDefined('code') || 'UNKNOWN';
  const rawMessage = causes
    .map(cause => cause?.message)
    .find(message => typeof message === 'string' && message &&
      !/^Database .* failed \(/i.test(message) &&
      !/^Failed query:/i.test(message)) || 'Unknown database error';
  const rawDetail = firstDefined('detail') || '';
  const rawHint = firstDefined('hint') || '';
  const rawTable = firstDefined('table') || '';
  const rawColumn = firstDefined('column') || '';

  return {
    code: sanitizeDatabaseDiagnostic(rawCode) || 'UNKNOWN',
    message: sanitizeDatabaseDiagnostic(rawMessage) || 'Unknown database error',
    detail: sanitizeDatabaseDiagnostic(rawDetail),
    hint: sanitizeDatabaseDiagnostic(rawHint),
    table: sanitizeDatabaseDiagnostic(rawTable),
    column: sanitizeDatabaseDiagnostic(rawColumn),
  };
}

/**
 * Convert a database error into an Error that still contains
 * the original PostgreSQL code/details.
 *
 * IMPORTANT:
 * Do not replace database errors with generic
 * "Unable to connect" messages here.
 */
function createDatabaseError(
  operation: string,
  error: any
): Error {
  const info = getDatabaseErrorInfo(error);

  console.error('=================================================');
  console.error(`[DATABASE ERROR] ${operation}`);
  console.error('PostgreSQL code:', info.code);
  console.error('Message:', info.message);

  if (info.detail) {
    console.error('Detail:', info.detail);
  }

  if (info.hint) {
    console.error('Hint:', info.hint);
  }

  if (info.table) {
    console.error('Table:', info.table);
  }

  if (info.column) {
    console.error('Column:', info.column);
  }

  console.error('=================================================');

  const databaseError = new Error(
    `Database ${operation} failed (${info.code}): ${info.message}`,
    {
      cause: error,
    }
  );

  const dbError = databaseError as any;

  dbError.code = info.code;
  dbError.detail = info.detail;
  dbError.hint = info.hint;
  dbError.table = info.table;
  dbError.column = info.column;

  return databaseError;
}

/**
 * Convert a PostgreSQL/Drizzle row into the application's SwineRecord format.
 */
export function mapDbToSwine(row: any): SwineRecord {
  const birthDate =
    row.birthDate ??
    row.birth_date ??
    row.dateOfBirth ??
    row.date_of_birth ??
    row.dob ??
    '';

  const age = calculateSwineAge(birthDate);

  const safeDays = age.isValid
    ? age.totalDays
    : (
        row.ageDays ??
        row.age_days ??
        0
      );

  const safeMonths = age.isValid
    ? age.totalMonths
    : (
        row.ageMonths ??
        row.age_months ??
        0
      );

  const estimatedWeightRange = getEstimatedWeightRange(
    Number(safeDays) || 0
  );

  const rawCustom =
    row.customFields ??
    row.custom_fields ??
    {};

  const custom =
    rawCustom &&
    typeof rawCustom === 'object' &&
    !Array.isArray(rawCustom)
      ? rawCustom
      : {};

  const actualWeightRaw =
    row.actualWeightKg ??
    row.actual_weight_kg ??
    custom.weightKg ??
    null;

  const actualWeightNum = toSafeNumber(
    actualWeightRaw,
    null
  );

  const weightNum =
    actualWeightNum !== null
      ? actualWeightNum
      : 60;

  const barangayName =
    row.barangay ||
    'Ambacon';

  const farmScale =
    row.farmScale ||
    row.farm_scale ||
    classifyFarmScale(
      Number(custom.penCapacity) || 5
    );

  const asfZone =
    row.asfZone ||
    row.asf_zone ||
    getBarangayASFZone(
      barangayName
    );

  const pigIdTag =
    row.pigIdTag ||
    row.pig_id_tag ||
    row.computedPigId ||
    row.computed_pig_id ||
    row.id;

  const farmerAddress =
    custom.farmerAddress ||
    row.farmName ||
    row.farm_name ||
    '';

  const barangayId = row.barangayId || row.barangay_id || custom.barangayId || '';

  const latitude =
    custom.latitude !== undefined &&
    custom.latitude !== null
      ? (
          toSafeNumber(
            custom.latitude,
            0
          ) ?? 0
        )
      : 0;

  const longitude =
    custom.longitude !== undefined &&
    custom.longitude !== null
      ? (
          toSafeNumber(
            custom.longitude,
            0
          ) ?? 0
        )
      : 0;

  const registeredBy =
    custom.registeredBy ||
    'Municipal Agriculture Officer';

  const priceValue =
    row.priceEstimate ??
    row.price_estimate ??
    null;

  const estimatedPricePhp =
    toSafeNumber(priceValue, null);

  return {
    ...custom,
    id: String(row.id),
    farmerId: row.farmerId || row.farmer_id || undefined,

    pigIdTag,

    earTagNo:
      row.earTagNo ||
      row.ear_tag_no ||
      pigIdTag,

    registry_id: pigIdTag,

    farmerName:
      row.farmerName ||
      row.farmer_name ||
      'No farmer assigned',

    farmerContact:
      row.farmerContact ||
      row.farmer_contact ||
      '',

    farmerAddress,

    farmName:
      row.farmName ||
      row.farm_name ||
      '',

    barangay: barangayName,

    barangay_id: row.barangayId || row.barangay_id || barangayId,

    farmType:
      farmScale === 'BACKYARD'
        ? 'backyard'
        : 'commercial',

    farmScale,

    asfZone,

    swineType:
      (
        row.swineType ||
        row.swine_type ||
        'grower'
      ).toLowerCase() as any,

    breed:
      row.breed ||
      custom.breed ||
      'Large White Cross',

    ageWeeks:
      Math.round(
        Number(safeDays) / 7
      ),

    ageDays:
      Number(safeDays) || 0,

    ageMonths:
      Number(safeMonths) || 0,

    birthDate,

    dateOfBirth: birthDate,

    date_of_birth: birthDate,

    dob: birthDate,

    age: {
      years: age.years,
      months: age.months,
      days: age.days,
      totalDays: age.totalDays,
      totalMonths: age.totalMonths,
      display: age.display,
      isValid: age.isValid,
    },

    weightKg: weightNum,

    actualWeightKg: actualWeightNum,

    estimatedWeightKg:
      estimatedWeightRange,

    gender:
      (
        row.gender ||
        custom.gender ||
        'castrated'
      ) as any,

    photoUrl:
      row.photoUrl ||
      row.photo_url ||
      '',

    latitude,

    longitude,

    status:
      (
        row.status ||
        'healthy'
      ).toLowerCase() as any,

    readyToSell:
      toSafeBoolean(
        row.readyToSell ??
        row.ready_to_sell
      ),

    estimatedPricePhp:
      estimatedPricePhp !== null
        ? estimatedPricePhp
        : undefined,

    isArchived:
      toSafeBoolean(
        row.isArchived ??
        row.is_archived
      ),

    biosecurity:
      custom.biosecurity ||
      {
        perimeterFence: true,
        footbathInstalled: true,
        disinfectionRoutine: true,
        quarantinePenAvailable: false,
        potableWaterSource: true,
        standardFeedStorage: true,
        asfVaccinationOrTesting: true,
        noSwillFeeding: true,
        visitorLogbook: false,
        wasteLagoonOrCompost: true,
      },

    notes:
      custom.notes || '',

    registeredBy,

    registeredAt:
      row.registeredAt ||
      row.registered_at ||
      row.createdAt?.toISOString?.() || row.created_at || '',

    updatedAt:
      row.updatedAt ||
      row.updated_at ||
      row.createdAt ||
      row.created_at ||
      new Date().toISOString(),

    customFields: custom,

    isSynced: true,
  };
}

/**
 * Convert application's SwineRecord into the PostgreSQL schema format.
 */
export function mapSwineToDb(s: any) {
  const record = s && typeof s === 'object' ? s : {};
  const birthDate =
    record.birthDate ||
    record.dateOfBirth ||
    record.date_of_birth ||
    record.dob ||
    '';

  // DATE columns accept an ISO calendar date, not an arbitrary display string.
  const normalizedBirthDate = birthDate
    ? String(birthDate).trim().slice(0, 10)
    : null;
  if (normalizedBirthDate && !/^\d{4}-\d{2}-\d{2}$/.test(normalizedBirthDate)) {
    throw new Error('Birth date must use YYYY-MM-DD for the Supabase DATE column.');
  }
  const age =
    calculateSwineAge(normalizedBirthDate || '');

  const safeDays =
    age.isValid
      ? age.totalDays
      : (
          typeof record.ageDays === 'number' && Number.isFinite(record.ageDays)
            ? Math.trunc(record.ageDays)
            : null
        );

  // public.swine_records.age_months is INTEGER. Preserve unknown ages as NULL.
  const fallbackMonths = toSafeNumber(record.ageMonths, null);
  const safeMonths = age.isValid
    ? Math.trunc(age.totalMonths)
    : fallbackMonths === null ? null : Math.trunc(fallbackMonths);

  const estimatedWeightRange =
    getEstimatedWeightRange(
      safeDays || 0
    );

  const weightValue =
    toSafeNumber(
      record.actualWeightKg ??
      record.weightKg,
      null
    );

  const candidateId = String(record.id || '');
  const id = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(candidateId)
    ? candidateId
    : randomUUID();
  const computedPigId = String(
    record.pigIdTag || record.earTagNo || record.computedPigId || id
  );

  /**
   * Keep extra application fields inside JSONB.
   */
  const knownSwineKeys = new Set([
    'id', 'farmerId', 'farmer_id', 'computedPigId', 'computed_pig_id', 'pigIdTag', 'pig_id_tag',
    'earTagNo', 'ear_tag_no', 'farmerName', 'farmer_name', 'farmName', 'farm_name',
    'farmerContact', 'farmer_contact', 'farmerAddress', 'farmer_address',
    'barangay', 'barangay_id', 'birthDate', 'birth_date', 'dateOfBirth', 'date_of_birth',
    'dob', 'ageDays', 'age_days', 'ageMonths', 'age_months', 'estimatedWeightKg', 'estimated_weight_kg',
    'actualWeightKg', 'actual_weight_kg', 'weightKg', 'weight_kg', 'swineType', 'swine_type',
    'farmScale', 'farm_scale', 'farmType', 'farm_type', 'asfZone', 'asf_zone',
    'biosecurityWarning', 'biosecurity_warning', 'status', 'readyToSell', 'ready_to_sell',
    'priceEstimate', 'price_estimate', 'estimatedPricePhp', 'photoUrl', 'photo_url',
    'isArchived', 'is_archived', 'registeredAt', 'registered_at', 'registeredBy', 'registered_by',
    'createdAt', 'created_at', 'updatedAt', 'updated_at', 'customFields', 'custom_fields',
    'biosecurity', 'notes', 'breed', 'gender', 'latitude', 'longitude', 'penCapacity',
    'rsbsaId', 'registry_id', 'isSynced', 'age', 'setbackCompliant', 'distanceToWaterSourceMeters',
    'distanceToTourismSchoolMeters', 'distanceToBuiltUpMeters'
  ]);
  const dynamicExtraFields: Record<string, any> = {};
  for (const [k, v] of Object.entries(record)) {
    if (!knownSwineKeys.has(k) && v !== undefined && typeof v !== 'function') {
      dynamicExtraFields[k] = v;
    }
  }

  const rawCustomPayload = {
    ...dynamicExtraFields,
    ...(record.customFields &&
    typeof record.customFields === 'object' &&
    !Array.isArray(record.customFields)
      ? record.customFields
      : {}),

    farmerAddress:
      record.farmerAddress || '',

    barangayId:
      record.barangay_id ||
      record.barangayId ||
      '',

    registeredBy:
      record.registeredBy ||
      'Municipal Agriculture Officer',

    latitude:
      toSafeNumber(
        record.latitude,
        0
      ),

    longitude:
      toSafeNumber(
        record.longitude,
        0
      ),

    weightKg:
      weightValue !== null
        ? weightValue
        : 60,

    biosecurity:
      record.biosecurity,

    breed:
      record.breed,

    gender:
      record.gender,

    notes:
      record.notes,

    penCapacity:
      record.penCapacity,

    rsbsaId:
      record.rsbsaId,

    distanceToWaterSourceMeters:
      record.distanceToWaterSourceMeters,

    distanceToTourismSchoolMeters:
      record.distanceToTourismSchoolMeters,

    distanceToBuiltUpMeters:
      record.distanceToBuiltUpMeters,

    setbackCompliant:
      record.setbackCompliant,
  };
  const customPayload = toJsonSafeValue(rawCustomPayload);

  return {
    id,
    farmerId: UUID_REGEX.test(String(record.farmerId || '')) ? String(record.farmerId) : undefined,

    computedPigId,

    pigIdTag:
      String(record.pigIdTag || record.earTagNo || id),

    earTagNo:
      String(record.earTagNo || record.pigIdTag || id),

    farmerName:
      String(record.farmerName ||
      'No farmer assigned',
      ),

    farmName:
      record.farmName ||
      record.farmerAddress ||
      '',

    farmerContact:
      record.farmerContact ||
      '',

    barangay:
      String(record.barangay ||
      'Ambacon',
      ),

    birthDate: normalizedBirthDate,

    ageDays:
      safeDays,

    ageMonths:
      safeMonths,

    estimatedWeightKg:
      estimatedWeightRange,

    actualWeightKg:
      weightValue !== null
        ? String(weightValue)
        : null,

    swineType:
      (
        record.swineType ||
        'grower'
      ).toUpperCase(),

    farmScale:
      (
        record.farmScale ||
        'BACKYARD'
      ).toUpperCase(),

    asfZone:
      (
        record.asfZone ||
        'RED'
      ).toUpperCase(),

    biosecurityWarning:
      toSafeBoolean(
        record.biosecurityWarning ||
        record.hasWarning
      ),

    status:
      (
        record.status ||
        'HEALTHY'
      ).toUpperCase(),

    readyToSell:
      toSafeBoolean(
        record.readyToSell
      ),

    priceEstimate:
      toSafeNumber(
        record.estimatedPricePhp ??
        record.priceEstimate,
        null
      ) !== null
        ? String(
            toSafeNumber(
              record.estimatedPricePhp ??
              record.priceEstimate,
              null
            )
          )
        : null,

    photoUrl:
      record.photoUrl ||
      '',

    isArchived:
      toSafeBoolean(
        record.isArchived
      ),

    registeredAt:
      String(record.registeredAt ||
      new Date().toISOString(),
      ),

    customFields:
      customPayload,
  };
}

/**
 * Get all swine records.
 */
export async function getAllSwineRecords(
  filters?: {
    barangay?: string;
    farmerId?: string;
    search?: string;
    status?: string;
    readyToSell?: boolean;
    isArchived?: boolean;
    page?: number;
    perPage?: number;
  }
): Promise<{
  records: SwineRecord[];
  total: number;
}> {
  try {
    const conditions: any[] = [];

    if (filters?.farmerId) {
      conditions.push(eq(swineRecords.farmerId, filters.farmerId));
    }

    if (
      filters?.barangay &&
      filters.barangay !== 'all'
    ) {
      conditions.push(
        ilike(
          swineRecords.barangay,
          filters.barangay
        )
      );
    }

    if (
      filters?.status &&
      filters.status !== 'all'
    ) {
      conditions.push(
        ilike(
          swineRecords.status,
          filters.status
        )
      );
    }

    if (
      filters?.readyToSell !== undefined
    ) {
      conditions.push(
        eq(
          swineRecords.readyToSell,
          filters.readyToSell
        )
      );
    }

    if (
      filters?.isArchived !== undefined
    ) {
      conditions.push(
        eq(
          swineRecords.isArchived,
          filters.isArchived
        )
      );
    }

    if (
      filters?.search &&
      filters.search.trim()
    ) {
      const q =
        `%${filters.search.trim()}%`;

      conditions.push(
        or(
          ilike(
            swineRecords.pigIdTag,
            q
          ),
          ilike(
            swineRecords.earTagNo,
            q
          ),
          ilike(
            swineRecords.farmerName,
            q
          ),
          ilike(
            swineRecords.farmName,
            q
          ),
          ilike(
            swineRecords.barangay,
            q
          )
        )
      );
    }

    const whereClause =
      conditions.length > 0
        ? and(...conditions)
        : undefined;

    let query =
      db
        .select()
        .from(swineRecords);

    if (whereClause) {
      query =
        query.where(
          whereClause
        ) as any;
    }

    query =
      query.orderBy(
        desc(
          swineRecords.createdAt
        )
      ) as any;

    if (
      filters?.page &&
      filters?.perPage
    ) {
      const offset =
        (
          filters.page - 1
        ) *
        filters.perPage;

      query =
        query
          .limit(filters.perPage)
          .offset(offset) as any;
    }

    const rawRows =
      await query;

    const records =
      rawRows.map(
        mapDbToSwine
      );

    let countQuery =
      db
        .select({
          count:
            sql<number>`count(*)`,
        })
        .from(swineRecords);

    if (whereClause) {
      countQuery =
        countQuery.where(
          whereClause
        ) as any;
    }

    const countResult =
      await countQuery;

    const total =
      Number(
        countResult[0]?.count ??
        records.length
      );

    return {
      records,
      total,
    };
  } catch (error: any) {
    throw createDatabaseError(
      'query',
      error
    );
  }
}

/**
 * Atomic, concurrency-safe Pig ID Tag generator using PostgreSQL sequence.
 * Format: HIN-YYYY-XXXX (e.g. HIN-2026-0001)
 */
export async function getNextAuthoritativePigIdTag(readSequence = async () => {
  const result = await pool.query("SELECT nextval('public.swine_tag_seq'::regclass) AS seq");
  return result.rows[0]?.seq;
}): Promise<string> {
  const currentYear = new Date().getFullYear();
  try {
    // The sequence is created and initialized by an explicitly reviewed migration.
    const value = String(await readSequence() || '');
    if (!/^[1-9][0-9]*$/.test(value)) throw new Error('Invalid sequence result.');
    return `HIN-${currentYear}-${value.padStart(4, '0')}`;
  } catch (error) {
    console.error('[DATABASE] swine_tag_allocation_failed', getDatabaseDiagnostic(error));
    throw new Error('Swine tag allocation is unavailable. Review the sequence migration before retrying.', { cause: error });
  }
}

/**
 * Get one swine record by ID, Pig ID, or computed Pig ID.
 * Prevents PostgreSQL 22P02 error by checking UUID validity before querying id column.
 */
export async function getSwineRecordById(
  id: string
): Promise<SwineRecord | null> {
  try {
    const trimmedId = (id || '').trim();
    if (!trimmedId) return null;

    const queryConditions = [
      eq(swineRecords.pigIdTag, trimmedId),
      eq(swineRecords.computedPigId, trimmedId),
      eq(swineRecords.earTagNo, trimmedId),
    ];

    if (UUID_REGEX.test(trimmedId)) {
      queryConditions.unshift(eq(swineRecords.id, trimmedId));
    }

    const rows = await db
      .select()
      .from(swineRecords)
      .where(or(...queryConditions))
      .limit(1);

    if (rows.length === 0) {
      return null;
    }

    return mapDbToSwine(rows[0]);
  } catch (error: any) {
    throw createDatabaseError(
      'lookup',
      error
    );
  }
}

/**
 * Insert or update one swine record.
 *
 * IMPORTANT:
 * The update set intentionally excludes the primary key "id".
 */
/** PostgreSQL twin of normalizeFarmerName's separator class (punctuation and whitespace). */
const FARMER_NAME_SEPARATORS_SQL = "[.,;:'\"`()_/\\\\[:space:]-]+";

/**
 * Choose the farmer a new swine belongs to among same-name farmers of the barangay.
 * Exact number first; otherwise a farmer without a number; with no incoming number, the
 * single known farmer (or the one without a number when several numbers exist).
 */
export function pickExistingFarmer<T extends { id: string; contactNumber: string | null }>(candidates: T[], contact: string): T | undefined {
  if (!candidates.length) return undefined;
  const withoutNumber = candidates.find(candidate => !normalizeContact(candidate.contactNumber));
  if (contact) return candidates.find(candidate => normalizeContact(candidate.contactNumber) === contact) || withoutNumber;
  const numbers = new Set(candidates.map(candidate => normalizeContact(candidate.contactNumber)).filter(Boolean));
  if (numbers.size <= 1) return candidates.find(candidate => normalizeContact(candidate.contactNumber)) || candidates[0];
  return withoutNumber;
}

export async function upsertSwineRecord(
  record: any,
  executor: Pick<typeof db, 'transaction'> = db
): Promise<SwineRecord> {
  try {
    validateSwineMutation(record);
    const dbRecord = mapSwineToDb(record);
    const saved = await executor.transaction(async tx => {
      const [barangay] = await tx
        .select({ id: barangays.id })
        .from(barangays)
        .where(sql`lower(${barangays.name}) = lower(${dbRecord.barangay})`)
        .limit(1);

      if (!barangay) {
        throw new Error(`Cannot save swine record: barangay "${dbRecord.barangay}" is not registered.`);
      }

      let farmerId: string | undefined;
      if (UUID_REGEX.test(String(record.farmerId || ''))) {
        const [existingFarmer] = await tx
          .select({ id: farmers.id })
          .from(farmers)
          .where(and(eq(farmers.id, record.farmerId), eq(farmers.barangayId, barangay.id)))
          .limit(1);
        if (!existingFarmer) {
          throw new Error('The selected farmer does not belong to the swine record barangay.');
        }
        farmerId = existingFarmer.id;
      } else {
        const name = String(record.farmerName || '').trim().replace(/\s+/g, ' ');
        if (!name) throw new Error('A registered farmer name is required to save a swine record.');
        const nameParts = name.split(' ');
        const normalizedName = normalizeFarmerName(name);
        const contact = normalizeContact(dbRecord.farmerContact);
        // Serialise saves for the same person so parallel imports cannot create twins.
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${barangay.id}), hashtext(${normalizedName}))`);
        // Same person = same normalised name in the same barangay with a compatible contact
        // (a missing number never splits a farmer; two different numbers do).
        const candidates = await tx
          .select({ id: farmers.id, contactNumber: farmers.contactNumber })
          .from(farmers)
          .where(and(
            eq(farmers.barangayId, barangay.id),
            sql`btrim(regexp_replace(lower(concat_ws(' ', ${farmers.firstName}, ${farmers.middleName}, ${farmers.lastName}, ${farmers.suffix})), ${FARMER_NAME_SEPARATORS_SQL}, ' ', 'g')) = ${normalizedName}`,
          ))
          .orderBy(farmers.createdAt);
        const existingFarmer = pickExistingFarmer(candidates, contact);
        if (existingFarmer && contact && !normalizeContact(existingFarmer.contactNumber)) {
          await tx.update(farmers).set({ contactNumber: dbRecord.farmerContact, updatedAt: new Date() }).where(eq(farmers.id, existingFarmer.id));
        }
        farmerId = existingFarmer?.id;
        if (!farmerId) {
          const [createdFarmer] = await tx
            .insert(farmers)
            .values({
              barangayId: barangay.id,
              firstName: nameParts[0],
              middleName: nameParts.length > 2 ? nameParts.slice(1, -1).join(' ') : null,
              lastName: nameParts.length > 1 ? nameParts[nameParts.length - 1] : nameParts[0],
              farmName: String(record.farmName || '').trim() || null,
              farmAddress: String(record.farmerAddress || '').trim() || null,
              contactNumber: dbRecord.farmerContact || null,
              email: String(record.email || record.farmerEmail || '').trim() || null,
            })
            .returning({ id: farmers.id });
          farmerId = createdFarmer?.id;
        }
      }

      if (!farmerId) throw new Error('The database did not return the registered farmer ID.');

    console.log(
      '[SWINE SAVE] Attempting database save:',
      JSON.stringify({
        id:
          dbRecord.id,

        computedPigId:
          dbRecord.computedPigId,

        pigIdTag:
          dbRecord.pigIdTag,

        earTagNo:
          dbRecord.earTagNo,

        farmerName:
          dbRecord.farmerName,
        farmerId,

        farmerContact:
          dbRecord.farmerContact,

        barangay:
          dbRecord.barangay,
      })
    );

    const result =
      await tx
        .insert(swineRecords)
        .values({ ...dbRecord, barangayId: barangay.id, farmerId })
        .onConflictDoUpdate({
          target:
            swineRecords.id,

          set: {
            computedPigId:
              dbRecord.computedPigId,

            pigIdTag:
              dbRecord.pigIdTag,

            earTagNo:
              dbRecord.earTagNo,

            farmerId,

            farmerName:
              dbRecord.farmerName,

            farmName:
              dbRecord.farmName,

            farmerContact:
              dbRecord.farmerContact,

            barangay:
              dbRecord.barangay,

            barangayId:
              barangay.id,

            birthDate:
              dbRecord.birthDate,

            ageDays:
              dbRecord.ageDays,

            ageMonths:
              dbRecord.ageMonths,

            estimatedWeightKg:
              dbRecord.estimatedWeightKg,

            actualWeightKg:
              dbRecord.actualWeightKg,

            swineType:
              dbRecord.swineType,

            farmScale:
              dbRecord.farmScale,

            asfZone:
              dbRecord.asfZone,

            biosecurityWarning:
              dbRecord.biosecurityWarning,

            status:
              dbRecord.status,

            readyToSell:
              dbRecord.readyToSell,

            priceEstimate:
              dbRecord.priceEstimate,

            photoUrl:
              dbRecord.photoUrl,

            isArchived:
              dbRecord.isArchived,

            registeredAt:
              dbRecord.registeredAt,

            customFields:
              dbRecord.customFields,
          },
        })
        .returning();

    if (
      !result ||
      result.length === 0
    ) {
      throw new Error(
        'PostgreSQL did not return the saved swine record.'
      );
    }

      const savedRecord =
      mapDbToSwine(
        result[0]
      );

      return savedRecord;
    });
    console.log('[SWINE SAVE] Database save successful:', saved.id);
    return saved;
  } catch (error: any) {
    throw createDatabaseError(
      'save',
      error
    );
  }
}

/**
 * Insert/update multiple swine records.
 *
 * Uses the same safe explicit update list as the single-record operation.
 */
export async function batchUpsertSwineRecords(
  records: any[]
): Promise<SwineRecord[]> {
  if (
    !records ||
    records.length === 0
  ) {
    return [];
  }

  try {
    return await db.transaction(async tx => {
      const results: SwineRecord[] = [];
      for (const record of records) results.push(await upsertSwineRecord(record, tx));
      return results;
    });
  } catch (error: any) {
    throw createDatabaseError(
      'batch save',
      error
    );
  }
}

export async function setSwineArchiveStatus(id: string, isArchived: boolean): Promise<SwineRecord | null> {
  if (!UUID_REGEX.test(id)) {
    throw new Error('A valid swine record ID is required to change archive status.');
  }
  try {
    const result = await pool.query(
      'UPDATE public.swine_records SET is_archived = $1 WHERE id = $2::uuid RETURNING *',
      [isArchived, id],
    );
    return result.rows[0] ? mapDbToSwine(result.rows[0]) : null;
  } catch (error: any) {
    throw createDatabaseError('archive status update', error);
  }
}

/**
 * Delete one swine record.
 * Delete one swine record by UUID or Pig ID.
 */
export async function deleteSwineRecordById(
  id: string
): Promise<boolean> {
  try {
    const trimmedId = (id || '').trim();
    if (!trimmedId) return false;

    if (UUID_REGEX.test(trimmedId)) {
      await db
        .delete(swineRecords)
        .where(eq(swineRecords.id, trimmedId));
    } else {
      await db
        .delete(swineRecords)
        .where(
          or(
            eq(swineRecords.pigIdTag, trimmedId),
            eq(swineRecords.computedPigId, trimmedId),
            eq(swineRecords.earTagNo, trimmedId)
          )
        );
    }

    return true;
  } catch (error: any) {
    throw createDatabaseError(
      'delete',
      error
    );
  }
}

export class SwinePermanentDeleteError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = 'SwinePermanentDeleteError';
  }
}

function quotePostgresIdentifier(identifier: string): string {
  return `"${identifier.replaceAll('"', '""')}"`;
}

/**
 * Permanently remove an archived swine only when no retained records reference it.
 * The delete and its audit event commit atomically.
 */
export async function permanentlyDeleteArchivedSwineRecord(
  id: string,
  actorId: string,
): Promise<void> {
  if (!UUID_REGEX.test(id)) {
    throw new SwinePermanentDeleteError('A valid swine record ID is required.', 400);
  }
  if (!UUID_REGEX.test(actorId)) {
    throw new SwinePermanentDeleteError('A verified actor ID is required for the audit event.', 403);
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const found = await client.query<{
      id: string;
      barangay_id: string | null;
      is_archived: boolean;
      old_data: Record<string, unknown>;
    }>(
      `SELECT sr.id, sr.barangay_id, sr.is_archived, to_jsonb(sr) AS old_data
       FROM public.swine_records sr
       WHERE sr.id = $1::uuid
       FOR UPDATE`,
      [id],
    );
    const record = found.rows[0];
    if (!record) throw new SwinePermanentDeleteError('Swine record not found.', 404);
    if (!record.is_archived) {
      throw new SwinePermanentDeleteError('Archive this record before permanently deleting it.', 409);
    }

    const foreignKeyReferences = await client.query<{
      table_schema: string;
      table_name: string;
      column_name: string;
    }>(
      `SELECT DISTINCT ns.nspname AS table_schema, tbl.relname AS table_name, col.attname AS column_name
       FROM pg_constraint fk
       JOIN pg_class tbl ON tbl.oid = fk.conrelid
       JOIN pg_namespace ns ON ns.oid = tbl.relnamespace
       JOIN LATERAL unnest(fk.conkey) WITH ORDINALITY AS local_key(attnum, position) ON true
       JOIN LATERAL unnest(fk.confkey) WITH ORDINALITY AS remote_key(attnum, position)
         ON remote_key.position = local_key.position
       JOIN pg_attribute col ON col.attrelid = tbl.oid AND col.attnum = local_key.attnum
       JOIN pg_attribute remote_col ON remote_col.attrelid = fk.confrelid AND remote_col.attnum = remote_key.attnum
       WHERE fk.contype = 'f'
         AND fk.confrelid = 'public.swine_records'::regclass
         AND remote_col.attname = 'id'
         AND tbl.oid <> fk.confrelid`,
    );

    const references = new Map<string, {
      table_schema: string;
      table_name: string;
      column_name: string;
      has_related_table?: boolean;
    }>();
    for (const reference of foreignKeyReferences.rows) {
      references.set(`${reference.table_schema}.${reference.table_name}.${reference.column_name}`, reference);
    }

    const legacyReferences = await client.query<{
      table_schema: string;
      table_name: string;
      column_name: string;
      has_related_table: boolean;
    }>(
      `SELECT source.table_schema, source.table_name, source.column_name,
              EXISTS (
                SELECT 1 FROM information_schema.columns discriminator
                WHERE discriminator.table_schema = source.table_schema
                  AND discriminator.table_name = source.table_name
                  AND discriminator.column_name = 'related_table'
              ) AS has_related_table
       FROM information_schema.columns source
       WHERE source.table_schema = 'public'
         AND source.table_name <> 'swine_records'
         AND source.table_name <> 'audit_logs'
         AND source.column_name IN ('swine_id', 'swine_record_id', 'pig_id_tag', 'related_record_id')`,
    );
    for (const reference of legacyReferences.rows) {
      references.set(`${reference.table_schema}.${reference.table_name}.${reference.column_name}`, reference);
    }

    const tagValues = [
      id,
      record.old_data.pig_id_tag,
      record.old_data.computed_pig_id,
    ].filter((value): value is string => typeof value === 'string' && value.length > 0);

    for (const reference of references.values()) {
      const table = `${quotePostgresIdentifier(reference.table_schema)}.${quotePostgresIdentifier(reference.table_name)}`;
      const column = quotePostgresIdentifier(reference.column_name);
      const isPrintedDocumentReference = reference.table_name === 'printed_documents' &&
        reference.column_name === 'related_record_id' &&
        reference.has_related_table;
      const printedDocumentScope = isPrintedDocumentReference
        ? ` AND related_table = 'swine_records'`
        : '';
      const dependent = await client.query(
        `SELECT 1 FROM ${table} WHERE ${column}::text = ANY($1::text[])${printedDocumentScope} LIMIT 1`,
        [tagValues],
      );
      if (dependent.rowCount) {
        throw new SwinePermanentDeleteError(
          `This archived record is still referenced by ${reference.table_name}; retain it in Record Archives.`,
          409,
        );
      }
    }

    await client.query(
      `INSERT INTO public.audit_logs
         (user_id, barangay_id, action, table_name, record_id, old_data, new_data, created_at)
       VALUES ($1::uuid, $2::uuid, 'permanent_delete', 'swine_records', $3::uuid,
         $4::jsonb, jsonb_build_object('deleted', true, 'actor_id', $1::text, 'record_id', $3::text,
           'deleted_at', now()), now())`,
      [actorId, record.barangay_id, id, JSON.stringify(record.old_data)],
    );
    const deleted = await client.query('DELETE FROM public.swine_records WHERE id = $1::uuid', [id]);
    if (deleted.rowCount !== 1) {
      throw new SwinePermanentDeleteError('Swine record was not deleted; refresh and try again.', 409);
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export async function wasSwinePermanentlyDeleted(id: string): Promise<boolean> {
  if (!UUID_REGEX.test(id)) return false;
  const result = await pool.query(
    `SELECT 1
     FROM public.audit_logs
     WHERE table_name = 'swine_records'
       AND action = 'permanent_delete'
       AND record_id = $1::uuid
     LIMIT 1`,
    [id],
  );
  return Boolean(result.rowCount);
}

/**
 * Delete multiple swine records.
 * Delete multiple swine records by UUIDs or Pig IDs.
 */
export async function deleteSwineRecordsByIds(
  ids: string[]
): Promise<number> {
  try {
    if (!ids || ids.length === 0) {
      return 0;
    }

    const validUuids = ids.map(i => (i || '').trim()).filter(i => UUID_REGEX.test(i));
    const nonUuids = ids.map(i => (i || '').trim()).filter(i => i && !UUID_REGEX.test(i));

    let totalDeleted = 0;

    if (validUuids.length > 0) {
      const result = await db
        .delete(swineRecords)
        .where(inArray(swineRecords.id, validUuids))
        .returning({ id: swineRecords.id });
      totalDeleted += result.length;
    }

    if (nonUuids.length > 0) {
      const result = await db
        .delete(swineRecords)
        .where(
          or(
            inArray(swineRecords.pigIdTag, nonUuids),
            inArray(swineRecords.computedPigId, nonUuids),
            inArray(swineRecords.earTagNo, nonUuids)
          )
        )
        .returning({ id: swineRecords.id });
      totalDeleted += result.length;
    }

    return totalDeleted;
  } catch (error: any) {
    throw createDatabaseError(
      'bulk delete',
      error
    );
  }
}

/** Import-only persistence: additive fields and bounded record batches share a
 * transaction. Receipts make retrying an uncertain HTTP response idempotent. */
export async function persistSwineImportBatch(
  records: any[],
  fields: import('../types').RegistryFormField[],
  sectionId: string,
  receiptKey: string,
  requestHash: string,
  metadata: {sourceIndexes: number[]; failures: {index:number; reason:string}[]; skipped:number[]},
  baseSchema: import('../types').RegistryFormSchema = INITIAL_REGISTRY_FORM_SCHEMA,
) {
  return db.transaction(async tx => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${receiptKey}))`);
    const [receipt] = await tx.select().from(systemSettings).where(eq(systemSettings.key, receiptKey)).limit(1);
    if (receipt) {
      const prior = receipt.value as any;
      if (prior.requestHash !== requestHash) throw new Error('This import batch was already submitted with different data. Start a new import.');
      return prior.result as {data: SwineRecord[]; failures: {index:number; reason:string}[]; skipped:number[]; newFields: string[]};
    }
    const newFields: string[] = [];
    if (fields.length) {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('registry_form_schema'))`);
      const existing = await tx.select().from(registrySchema);
      const [schemaSetting] = await tx.select().from(systemSettings).where(eq(systemSettings.key,'registry_form_schema')).limit(1);
      const stored = schemaSetting?.value as import('../types').RegistryFormSchema | undefined;
      const published = structuredClone(stored?.sections?.length ? stored : baseSchema);
      const targetSection = published.sections.find(section => section.id === sectionId) || published.sections[0];
      if (!targetSection) throw new Error('No registry section is available for imported fields.');
      for (const field of fields) {
        const found = existing.find(item => item.fieldKey === field.fieldKey || item.id === field.id);
        if (found) {
          if (found.fieldType !== field.type) throw new Error(`Field ${field.label} already exists with a different type. Reload the schema and review mappings.`);
          continue;
        }
        await tx.insert(registrySchema).values({id: field.id, fieldKey: field.fieldKey!, label: field.label, fieldType: field.type, required: Boolean(field.required), visible: true, options: field.options || null, sectionId, fieldOrder: existing.length + newFields.length + 1, helpText: 'Confirmed custom field from records import'});
        newFields.push(field.fieldKey!);
        if (!published.sections.some(section => section.fields.some(item => item.fieldKey === field.fieldKey))) targetSection.fields.push({...field});
      }
      published.lastUpdated = new Date().toISOString();
      published.isPublished = true;
      await tx.insert(systemSettings).values({key:'registry_form_schema',value:published,updatedAt:new Date()}).onConflictDoUpdate({target:systemSettings.key,set:{value:published,updatedAt:new Date()}});
    }
    const data: SwineRecord[] = [];
    const failures: {index:number; reason:string}[] = [];
    for (let index = 0; index < records.length; index++) {
      try { data.push(await upsertSwineRecord(records[index], tx)); }
      catch (error) {
        const diagnostic = getDatabaseErrorInfo(error);
        failures.push({index, reason: diagnostic.code === '23505' ? 'Swine ID or ear tag already exists.' : diagnostic.code === '23503' ? 'Farmer or barangay reference is invalid.' : diagnostic.message});
      }
    }
    const result = {data, failures: [...metadata.failures, ...failures.map(failure => ({...failure,index:metadata.sourceIndexes[failure.index]}))], skipped: metadata.skipped, newFields};
    await tx.insert(systemSettings).values({key: receiptKey, value: {requestHash, result}, updatedAt: new Date()});
    return result;
  });
}

/**
 * Returns which legacy-backup head markers ("[legacy:bat_x#3]") already exist in
 * swine notes, so re-importing the same Livestock Registry backup does not duplicate heads.
 */
export async function findExistingLegacyRefs(refs: string[]): Promise<Set<string>> {
  const unique = [...new Set(refs.filter(ref => /^\[legacy:[A-Za-z0-9_-]{1,80}#\d{1,5}\]$/.test(ref)))];
  if (!unique.length) return new Set();
  const patterns = unique.map(ref => `%${ref.replace(/[\\%_]/g, char => `\\${char}`)}%`);
  const result = await pool.query(
    "SELECT custom_fields->>'notes' AS notes FROM public.swine_records WHERE custom_fields->>'notes' LIKE ANY($1::text[])",
    [patterns],
  );
  const found = new Set<string>();
  for (const row of result.rows) for (const ref of unique) if (String(row.notes || '').includes(ref)) found.add(ref);
  return found;
}
