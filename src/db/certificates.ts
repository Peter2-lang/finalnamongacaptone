import { db } from './index.ts';
import { issuedCertificates } from './schema.ts';
import { eq, or, sql } from 'drizzle-orm';

export function mapCertToDb(c: any) {
  return {
    id: c.id,
    controlNumber: c.controlNumber || c.certificateNumber || c.certificateNo || c.id,
    swineId: c.swineId || '',
    farmerName: c.farmerName || c.raiserName || '',
    barangay: c.barangay || c.farmerBarangay || c.issuingBarangay || '',
    issueDate: c.issueDate || new Date().toISOString(),
    purpose: c.purpose || c.certificateType || 'Transport / Slaughter Permit',
    destination: c.destination || '',
    inspectedBy: c.inspectedBy || c.issuedBy || 'Municipal Agriculturist',
    qrPayload: c.qrPayload || '',
    validUntil: c.validUntil || '',
    status: (c.status || 'VALID').toUpperCase(),
    metadata: c.metadata || c,
  };
}

export function mapDbToCert(row: any) {
  return {
    ...(row.metadata || {}),
    id: row.id,
    certificateNo: row.controlNumber,
    controlNumber: row.controlNumber,
    swineId: row.swineId || '',
    farmerName: row.farmerName,
    barangay: row.barangay,
    farmerBarangay: row.barangay,
    issuingBarangay: row.barangay,
    issueDate: row.issueDate,
    purpose: row.purpose,
    certificateType: row.purpose,
    destination: row.destination,
    inspectedBy: row.inspectedBy,
    qrPayload: row.qrPayload,
    validUntil: row.validUntil,
    status: row.status,
    createdAt: row.createdAt,
  };
}

export async function getAllCertificates() {
  try {
    const certs = await db.select().from(issuedCertificates);
    return certs.map(mapDbToCert);
  } catch (error) {
    console.error('Database query failed for getAllCertificates:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function getCertificateByIdOrControlNumber(idOrNumber: string) {
  try {
    const rows = await db
      .select()
      .from(issuedCertificates)
      .where(or(eq(issuedCertificates.id, idOrNumber), eq(issuedCertificates.controlNumber, idOrNumber)))
      .limit(1);
    return rows[0] ? mapDbToCert(rows[0]) : null;
  } catch (error) {
    console.error('Database query failed for getCertificateByIdOrControlNumber:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function insertCertificates(certs: any[]) {
  try {
    if (certs.length === 0) return [];
    const dbCerts = certs.map(mapCertToDb);
    const results = await db.insert(issuedCertificates).values(dbCerts).onConflictDoNothing().returning();
    return results.map(mapDbToCert);
  } catch (error) {
    console.error('Database query failed for insertCertificates:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function upsertCertificate(cert: any, options: { insertOnly?: boolean } = {}) {
  try {
    const dbCert = mapCertToDb(cert);
    if (options.insertOnly) {
      // New issuance: never update an existing row, so a known id cannot be used to overwrite another certificate.
      const inserted = await db.insert(issuedCertificates).values(dbCert).returning();
      return mapDbToCert(inserted[0]);
    }
    const result = await db
      .insert(issuedCertificates)
      .values(dbCert)
      .onConflictDoUpdate({
        target: issuedCertificates.id,
        set: dbCert,
      })
      .returning();
    return mapDbToCert(result[0]);
  } catch (error) {
    console.error('Database query failed for upsertCertificate:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function archiveCertificateByControlNumber(controlNumber: string): Promise<boolean> {
  const result = await db
    .update(issuedCertificates)
    .set({ status: 'ARCHIVED' })
    .where(or(eq(issuedCertificates.controlNumber, controlNumber), eq(issuedCertificates.id, controlNumber)))
    .returning({ id: issuedCertificates.id });
  return result.length > 0;
}

/** "HN-AMB-2026-" style prefix: municipality, first three letters of the barangay, year in Philippine time. */
export function certificateNumberPrefix(barangay: string, issuedAt = new Date()): string {
  const code = (barangay || 'MUN').normalize('NFD').replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase().padEnd(3, 'X');
  const year = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Manila', year: 'numeric' }).format(issuedAt);
  return `HN-${code}-${year}-`;
}

/**
 * Issues a new certificate with the next sequential control number for its barangay and year.
 * The number is assigned on the server inside one transaction holding an advisory lock, so two
 * users issuing at the same moment can never receive the same number. Any provisional number the
 * browser put into the rendered text is replaced with the assigned one.
 */
export async function insertCertificateWithAssignedNumber(cert: any, barangay: string): Promise<any> {
  const prefix = certificateNumberPrefix(barangay);
  const provisional = String(cert.controlNumber || cert.certificateNo || '');
  return db.transaction(async tx => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${'certificate-number:' + prefix}))`);
    const result = await tx.execute(sql`
      SELECT COALESCE(MAX(NULLIF(substring(control_number FROM ${'^' + prefix + '([0-9]+)$'}), '')::int), 0) AS last
        FROM public.issued_certificates
       WHERE control_number LIKE ${prefix + '%'}`);
    const last = Number((result as any).rows?.[0]?.last ?? 0);
    const assigned = `${prefix}${String(last + 1).padStart(4, '0')}`;
    const withNumber = provisional.length >= 6
      ? JSON.parse(JSON.stringify(cert).split(provisional).join(assigned))
      : cert;
    const dbCert = mapCertToDb({ ...withNumber, controlNumber: assigned, certificateNo: assigned });
    const inserted = await tx.insert(issuedCertificates).values(dbCert).returning();
    return mapDbToCert(inserted[0]);
  });
}
