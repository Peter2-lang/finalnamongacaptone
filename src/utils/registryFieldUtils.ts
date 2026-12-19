import { RegistryFormField, RegistryFormSchema, RegistryFormSection, SwineRecord } from '../types';

/**
 * Converts a label or id into a clean, normalized fieldKey (e.g. 'Vaccination Status' -> 'vaccination_status')
 */
export function toFieldKey(label: string, fallbackId?: string): string {
  if (!label && fallbackId) {
    return fallbackId.replace(/^fld_/, '').toLowerCase();
  }
  const clean = (label || '')
    .toLowerCase()
    .replace(/[^\w\s]/g, '')
    .trim()
    .replace(/\s+/g, '_');
  return clean || (fallbackId ? fallbackId.replace(/^fld_/, '') : 'custom_field');
}

/**
 * Returns the effective unique key for a field
 */
export function getFieldKey(field: RegistryFormField): string {
  if (field.fieldKey && field.fieldKey.trim()) {
    return field.fieldKey.trim();
  }
  return toFieldKey(field.label, field.id);
}

/**
 * Fields that are no longer collected or shown. RSBSA is outside the scope of the swine
 * registry; stored values are kept in the database but never displayed or entered.
 */
const RETIRED_FIELD_IDS = new Set(['fld_rsbsa_id']);
const RETIRED_FIELD_KEYS = new Set(['rsbsa', 'rsbsa_id', 'rsbsa_reference_number', 'rsbsa_no']);
export function isRetiredRegistryField(field: RegistryFormField): boolean {
  return RETIRED_FIELD_IDS.has(field.id) || RETIRED_FIELD_KEYS.has(getFieldKey(field).toLowerCase());
}

/** The ear tag is the Pig ID Tag the registry assigns on save; nobody types it in the single-entry form. */
export function isAutoAssignedTagField(field: RegistryFormField): boolean {
  return field.id === 'fld_ear_tag' || ['ear_tag', 'ear_tag_microchip_id', 'ear_tag_no', 'eartagno'].includes(getFieldKey(field).toLowerCase());
}

/** Registry fields already shown in the record summary (details window), so they are not listed twice. */
export const RECORD_SUMMARY_FIELD_IDS = new Set([
  'fld_ear_tag', 'fld_farmer_name', 'fld_barangay', 'fld_birth_date', 'fld_breed', 'fld_gender',
  'fld_weight_kg', 'fld_swine_category', 'fld_gps_coordinates', 'fld_ready_to_sell', 'fld_rsbsa_id',
]);
/** Fields already printed in the fixed list of a record card (records page, phone view). */
export const RECORD_CARD_FIELD_IDS = new Set([
  ...RECORD_SUMMARY_FIELD_IDS, 'fld_contact_phone', 'fld_residential_address', 'fld_farm_name',
  'fld_capacity', 'fld_farm_classification',
]);
/**
 * Fields the Swine Records table already shows in its fixed columns: Pig ID, Farmer (with contact),
 * Breed, Sex, Barangay, Birth Date/Age, Weight, Swine Type, Farm Scale and Status (with Ready).
 */
export const RECORD_TABLE_FIELD_IDS = new Set([
  'fld_ear_tag', 'fld_farmer_name', 'fld_contact_phone', 'fld_barangay', 'fld_birth_date', 'fld_breed',
  'fld_gender', 'fld_weight_kg', 'fld_swine_category', 'fld_farm_classification', 'fld_ready_to_sell', 'fld_rsbsa_id',
]);
const RECORD_TABLE_FIELD_KEYS = new Set([
  'pig_id_tag', 'computed_pig_id', 'ear_tag', 'ear_tag_no', 'ear_tag_microchip_id', 'farmer', 'farmer_name', 'farmer_full_name',
  'contact', 'contact_number', 'farmer_contact', 'barangay', 'barangay_location', 'breed', 'swine_breed', 'sex', 'gender',
  'gender_castration_status', 'birth_date', 'date_of_birth', 'estimated_farrowing_birth_date', 'age', 'weight', 'weight_kg',
  'live_weight_kg', 'estimated_weight', 'actual_weight', 'swine_type', 'swine_category', 'swine_classification_stage',
  'farm_scale', 'farm_classification', 'asf_zone', 'status', 'ready_to_sell', 'ready_for_takeoff_commercial_sale',
]);
const normalizedLabel = (field: RegistryFormField) => (field.label || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * Extra (admin-configured) columns for the Swine Records table: fields not already shown in a fixed
 * column, not retired, and each label only once.
 */
/** Labels of the table's fixed columns (a custom field with the same name would be a second copy). */
const RECORD_TABLE_FIXED_LABELS = [
  'pig id tag', 'pig id', 'ear tag', 'farmer', 'farmer name', 'farmer full name', 'contact', 'contact number', 'breed', 'swine breed',
  'sex', 'gender', 'barangay', 'barangay location', 'birth date', 'date of birth', 'age', 'est weight', 'estimated weight',
  'actual weight', 'weight', 'weight kg', 'live weight kg', 'swine type', 'type', 'farm scale', 'asf zone', 'status', 'ready to sell',
];

export function recordTableExtraColumns<T extends { field: RegistryFormField; fieldKey: string }>(items: T[]): T[] {
  const seen = new Set<string>(RECORD_TABLE_FIXED_LABELS);
  return items.filter(item => {
    const key = (item.fieldKey || getFieldKey(item.field)).toLowerCase();
    if (RECORD_TABLE_FIELD_IDS.has(item.field.id) || RECORD_TABLE_FIELD_KEYS.has(key) || isRetiredRegistryField(item.field)) return false;
    const label = normalizedLabel(item.field) || key;
    if (seen.has(label)) return false;
    seen.add(label);
    return true;
  });
}

/**
 * Columns offered when printing records: the Pig ID Tag is always the first printed column, so the
 * ear-tag field is not offered again; retired fields are left out; each label once.
 */
export function recordPrintColumns<T extends { field: RegistryFormField; fieldKey: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  return items.filter(item => {
    if (isRetiredRegistryField(item.field) || isAutoAssignedTagField(item.field)) return false;
    const label = normalizedLabel(item.field) || (item.fieldKey || getFieldKey(item.field)).toLowerCase();
    if (seen.has(label)) return false;
    seen.add(label);
    return true;
  });
}

/** True when the field is shown elsewhere already or retired. */
export function isDuplicateOrRetiredField(field: RegistryFormField, shownIds: Set<string>): boolean {
  return shownIds.has(field.id) || isRetiredRegistryField(field);
}

/**
 * Cleans a saved/cloud form schema: one "Breed" and one "Sex" field label, no RSBSA field or
 * RSBSA wording in help texts. Pure; returns a new schema when anything changed.
 */
export function normalizeRegistrySchema(schema: RegistryFormSchema): RegistryFormSchema {
  if (!schema?.sections) return schema;
  const stripRsbsa = (text?: string) => text?.replace(/\s*[/,]?\s*RSBSA\b/gi, '').trim();
  return {
    ...schema,
    sections: schema.sections.map(section => ({
      ...section,
      fields: (section.fields || []).map(field => {
        const next: RegistryFormField = { ...field, helpText: stripRsbsa(field.helpText) };
        if (field.id === 'fld_breed') { next.label = 'Breed'; if (/swine breed/i.test(field.placeholder || '')) next.placeholder = 'Select breed'; }
        if (field.id === 'fld_gender') next.label = 'Sex';
        if (isRetiredRegistryField(field)) next.visible = false;
        return next;
      }),
    })),
  };
}

export interface ActiveFieldItem {
  field: RegistryFormField;
  section: RegistryFormSection;
  fieldKey: string;
}

/**
 * Extracts all active (visible) fields across all visible sections in the schema
 */
export function getAllActiveFields(schema: RegistryFormSchema): ActiveFieldItem[] {
  if (!schema || !schema.sections) return [];
  const activeFields: ActiveFieldItem[] = [];

  for (const section of schema.sections) {
    if (section.visible === false) continue;
    for (const field of section.fields || []) {
      if (field.visible === false || isRetiredRegistryField(field)) continue;
      activeFields.push({
        field,
        section,
        fieldKey: getFieldKey(field),
      });
    }
  }

  return activeFields;
}

/**
 * Maps standard field IDs and keys to SwineRecord core properties
 */
export function getFieldValue(record: SwineRecord, field: RegistryFormField): any {
  if (!record) return undefined;
  const fId = field.id;
  const key = getFieldKey(field);

  // 1. Farm Info Fields
  if (fId === 'fld_farm_name' || key === 'farm_name' || key === 'farm_piggery_business_name') {
    return record.farmName || record.customFields?.['fld_farm_name'] || record.customFields?.['farm_name'];
  }
  if (fId === 'fld_farm_classification' || key === 'farm_classification') {
    return (
      record.customFields?.['farmClassification'] ||
      record.customFields?.['fld_farm_classification'] ||
      record.customFields?.['farm_classification'] ||
      (record.farmType === 'commercial' ? 'Commercial Breeder (50+ heads)' : 'Backyard (1-10 heads)')
    );
  }
  if (fId === 'fld_barangay' || key === 'barangay' || key === 'barangay_location') {
    return record.barangay;
  }
  if (fId === 'fld_sitio' || key === 'sitio' || key === 'sitio_purok_zone' || key === 'purok') {
    return record.customFields?.['fld_sitio'] || record.customFields?.['sitio'] || record.customFields?.['purok'];
  }
  if (fId === 'fld_capacity' || key === 'capacity' || key === 'total_pen_capacity_heads' || key === 'pen_capacity') {
    return record.penCapacity || record.customFields?.['fld_capacity'] || record.customFields?.['penCapacity'];
  }

  // 2. Farmer Info Fields
  if (fId === 'fld_farmer_name' || key === 'farmer_name' || key === 'farmer_full_name' || key === 'farmer') {
    return record.farmerName;
  }
  if (fId === 'fld_contact_phone' || key === 'contact_number' || key === 'contact' || key === 'farmer_contact' || key === 'phone') {
    return record.farmerContact;
  }
  if (fId === 'fld_rsbsa_id' || key === 'rsbsa_id' || key === 'rsbsa_reference_number' || key === 'rsbsa') {
    return record.rsbsaId;
  }
  if (fId === 'fld_email' || key === 'email' || key === 'email_address' || key === 'farmer_email') {
    return record.email || record.customFields?.['fld_email'] || record.customFields?.['email'];
  }
  if (fId === 'fld_residential_address' || key === 'residential_address' || key === 'farmer_residential_address') {
    return record.residentialAddress || record.farmerAddress;
  }

  // 3. Swine Info Fields
  if (fId === 'fld_ear_tag' || key === 'ear_tag' || key === 'ear_tag_microchip_id' || key === 'ear_tag_no' || key === 'eartagno') {
    return record.earTagNo;
  }
  if (fId === 'fld_breed' || key === 'breed' || key === 'swine_breed') {
    return record.breed;
  }
  if (fId === 'fld_swine_category' || key === 'swine_category' || key === 'swine_classification_stage' || key === 'category' || key === 'swine_type') {
    return record.swineType;
  }
  if (fId === 'fld_weight_kg' || key === 'weight_kg' || key === 'live_weight_kg' || key === 'weight') {
    return record.weightKg;
  }
  if (fId === 'fld_gender' || key === 'gender' || key === 'gender_castration_status' || key === 'sex') {
    return record.gender;
  }
  if (fId === 'fld_birth_date' || key === 'birth_date' || key === 'estimated_farrowing_birth_date') {
    return record.birthDate;
  }
  if (fId === 'fld_swine_photo' || key === 'swine_photo' || key === 'swine_live_photo' || key === 'photo') {
    return record.photoUrl;
  }

  // 4. Biosecurity Checklists
  if (fId === 'fld_fence_installed' || key === 'perimeter_barrier_pen_enclosure_installed' || key === 'perimeter_fence') {
    const val = record.biosecurity?.perimeterFence ?? record.customFields?.['fld_fence_installed'];
    return val !== undefined ? val : true;
  }
  if (fId === 'fld_footbath_active' || key === 'disinfectant_footbath_operational' || key === 'footbath_installed') {
    const val = record.biosecurity?.footbathInstalled ?? record.customFields?.['fld_footbath_active'];
    return val !== undefined ? val : true;
  }
  if (fId === 'fld_no_swill_ban' || key === 'strict_noswill_kaninbaboy_compliance' || key === 'no_swill_feeding') {
    const val = record.biosecurity?.noSwillFeeding ?? record.customFields?.['fld_no_swill_ban'];
    return val !== undefined ? val : true;
  }
  if (fId === 'fld_asf_clearance_status' || key === 'asf_biosurveillance_status' || key === 'asf_clearance_status') {
    return (
      record.customFields?.['asfClearanceStatus'] ||
      record.customFields?.['fld_asf_clearance_status'] ||
      'Cleared (Green Zone Active)'
    );
  }
  if (fId === 'fld_health_notes' || key === 'veterinary_observations_medication_record' || key === 'health_notes' || key === 'notes') {
    return record.notes || record.customFields?.['fld_health_notes'] || record.customFields?.['health_notes'];
  }

  // 5. Documents
  if (fId === 'fld_brgy_clearance_file' || key === 'barangay_certification_of_raiser') {
    return record.customFields?.['fld_brgy_clearance_file'] || record.customFields?.[key];
  }
  if (fId === 'fld_vet_cert_file' || key === 'veterinary_health_inspection_sheet') {
    return record.customFields?.['fld_vet_cert_file'] || record.customFields?.[key];
  }

  // 6. Additional Info
  if (fId === 'fld_gps_coordinates' || key === 'gps_coordinates_pen_location' || key === 'gps') {
    if (record.latitude && record.longitude) {
      return `${record.latitude.toFixed(4)}, ${record.longitude.toFixed(4)}`;
    }
    return record.customFields?.['fld_gps_coordinates'] || record.customFields?.[key];
  }
  if (fId === 'fld_ready_to_sell' || key === 'ready_for_takeoff_commercial_sale' || key === 'ready_to_sell') {
    return record.readyToSell;
  }
  if (fId === 'fld_estimated_price' || key === 'estimated_market_price_php' || key === 'estimated_price') {
    return record.estimatedPricePhp;
  }
  if (fId === 'fld_target_sell_date' || key === 'target_slaughter_pickup_date' || key === 'target_sell_date') {
    return record.targetSellDate;
  }

  // 7. General Custom Fields (check ID, fieldKey, normalized variants)
  if (record.customFields) {
    if (record.customFields[fId] !== undefined) return record.customFields[fId];
    if (record.customFields[key] !== undefined) return record.customFields[key];
    const camel = key.replace(/_([a-z])/g, (_, g) => g.toUpperCase());
    if (record.customFields[camel] !== undefined) return record.customFields[camel];
  }

  // 8. Direct property match on record object
  const anyRec = record as any;
  if (anyRec[fId] !== undefined) return anyRec[fId];
  if (anyRec[key] !== undefined) return anyRec[key];

  return undefined;
}

/** Extracts the ten local digits from local or canonical Philippine mobile numbers. */
export function getPhilippineLocalContactDigits(val: string | null | undefined): string {
  if (!val) return '';
  const digits = String(val).replace(/\D/g, '');
  if (!digits) return '';

  let localDigits = digits;
  if (digits.startsWith('63') && digits.length === 12) {
    localDigits = digits.slice(2);
  }
  if (localDigits.startsWith('0')) {
    localDigits = localDigits.slice(1);
  }
  if (localDigits.length === 10) return localDigits;
  return '';
}

export function sanitizePhilippinePhoneNumber(val: string | null | undefined): string {
  const digits = getPhilippineLocalContactDigits(val);
  if (digits.length !== 10 || !/^9\d{9}$/.test(digits)) return '';
  return digits;
}

/** Normalizes a valid Philippine mobile number to canonical '+63 9XX XXX XXXX'. */
export function normalizePhilippinePhoneNumber(val: string | null | undefined): string {
  const digits = sanitizePhilippinePhoneNumber(val);
  if (!digits) return '';
  return `+63 ${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`;
}

/**
 * Validates if the phone number is a valid 10-digit Philippine mobile number
 */
export function isValidPhilippinePhoneNumber(val: string | null | undefined): boolean {
  const digits = sanitizePhilippinePhoneNumber(val);
  return digits.length === 10 && /^9\d{9}$/.test(digits);
}

/**
 * Formats a field's value for display in table cells, exports, and print summaries
 */
export function formatFieldValue(value: any, field: RegistryFormField): string {
  if (value === null || value === undefined || value === '') {
    return '—';
  }

  if (field.type === 'phone' || field.id === 'fld_contact_phone' || getFieldKey(field) === 'contact_number' || getFieldKey(field) === 'contact') {
    return normalizePhilippinePhoneNumber(value) || String(value);
  }

  if (field.type === 'yes_no' || typeof value === 'boolean') {
    return value ? 'Yes' : 'No';
  }

  if (Array.isArray(value)) {
    return value.join(', ');
  }

  if (field.id === 'fld_estimated_price' || field.type === 'number' && field.label.toLowerCase().includes('price')) {
    const num = Number(value);
    if (!isNaN(num)) return `₱${num.toLocaleString()}`;
  }

  if (field.id === 'fld_weight_kg') {
    return `${value} kg`;
  }

  if (field.type === 'image') {
    return typeof value === 'string' && value.startsWith('data:') ? '[Photo Attached]' : value ? '[Photo Attached]' : '—';
  }

  if (field.type === 'file') {
    return typeof value === 'string' ? value : '[Document Attached]';
  }

  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}

/**
 * Searches across all dynamic fields for a query
 */
export function matchRecordSearch(
  record: SwineRecord,
  query: string,
  activeFields: ActiveFieldItem[]
): boolean {
  if (!query || !query.trim()) return true;
  const q = query.toLowerCase().trim();

  // Check core top-level fields
  if (
    (record.earTagNo || '').toLowerCase().includes(q) ||
    (record.farmerName || '').toLowerCase().includes(q) ||
    (record.farmerContact || '').toLowerCase().includes(q) ||
    (record.barangay || '').toLowerCase().includes(q) ||
    (record.breed || '').toLowerCase().includes(q) ||
    (record.swineType || '').toLowerCase().includes(q) ||
    (record.rsbsaId || '').toLowerCase().includes(q) ||
    (record.farmName || '').toLowerCase().includes(q) ||
    (record.notes || '').toLowerCase().includes(q)
  ) {
    return true;
  }

  // Check every active dynamic field value
  for (const item of activeFields) {
    const val = getFieldValue(record, item.field);
    if (val !== undefined && val !== null) {
      const strVal = String(val).toLowerCase();
      if (strVal.includes(q)) return true;
    }
  }

  return false;
}
