/** Never merge separate farmers using only a display name. */
export function farmerIdentity(record:{id?:string;farmerId?:string;farmerName?:string;farmerContact?:string;barangay?:string;farmerAddress?:string}) {
  if(record.farmerId)return `id:${record.farmerId}`;
  const contact=(record.farmerContact||'').replace(/\D/g,'');
  const normalize=(value?:string)=>(value||'').trim().toLowerCase();
  if(contact)return `contact:${contact}:${normalize(record.farmerName)}:${normalize(record.barangay)}:${normalize(record.farmerAddress)}`;
  // Legacy rows without verified identity cannot be safely deduplicated by name.
  return `unresolved:${record.id}`;
}

/**
 * One farmer = one person in one barangay.
 *
 * Imports often have no contact number, and earlier saves created a new farmer row for every
 * pig in that case, so the same raiser appeared many times ("MARILYN M. MONTON · 1 swine" × 21).
 * These rules decide when two records belong to the same farmer, and are shared by the
 * Records page grouping, the server save and the database clean-up migration:
 *  - names are compared without case, punctuation or repeated spaces ("Juan  Dela Cruz." = "JUAN DELA CRUZ");
 *  - the barangay must match;
 *  - contact numbers are compared by their last 10 digits (0917… = +63917…). Two DIFFERENT
 *    numbers mean two different people with the same name; a missing number never splits a farmer.
 */
export function normalizeFarmerName(name: string | null | undefined): string {
  return String(name || '')
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[.,;:'"`()\-_/\\]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeContact(contact: string | null | undefined): string {
  const digits = String(contact || '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

export function normalizeBarangay(barangay: string | null | undefined): string {
  return String(barangay || '').toLowerCase().replace(/^(brgy\.?|barangay)\s+/, '').replace(/\s+/g, ' ').trim();
}

/** Two farmer contacts are compatible when either is missing or both are the same number. */
export function contactsCompatible(a: string | null | undefined, b: string | null | undefined): boolean {
  const left = normalizeContact(a);
  const right = normalizeContact(b);
  return !left || !right || left === right;
}

export interface FarmerIdentityInput {
  id: string;
  farmerName?: string | null;
  farmerContact?: string | null;
  barangay?: string | null;
}

/**
 * Returns a stable group key per record. Records with the same name and barangay share a key,
 * except when that name has several different contact numbers in the barangay: then each number
 * is its own farmer, and records without a number join the farmer when exactly one number exists
 * (otherwise they stay together as "number not recorded").
 */
export function buildFarmerGroupKeys(records: FarmerIdentityInput[]): Map<string, string> {
  const contactsByIdentity = new Map<string, Set<string>>();
  for (const record of records) {
    const name = normalizeFarmerName(record.farmerName);
    if (!name) continue;
    const identity = `${name}|${normalizeBarangay(record.barangay)}`;
    const contact = normalizeContact(record.farmerContact);
    if (!contactsByIdentity.has(identity)) contactsByIdentity.set(identity, new Set());
    if (contact) contactsByIdentity.get(identity)!.add(contact);
  }
  const keys = new Map<string, string>();
  for (const record of records) {
    const name = normalizeFarmerName(record.farmerName);
    if (!name) { keys.set(record.id, `record:${record.id}`); continue; }
    const identity = `${name}|${normalizeBarangay(record.barangay)}`;
    const contacts = contactsByIdentity.get(identity)!;
    const contact = normalizeContact(record.farmerContact);
    if (contacts.size <= 1) keys.set(record.id, `farmer:${identity}`);
    else keys.set(record.id, `farmer:${identity}|${contact || 'no-contact'}`);
  }
  return keys;
}
