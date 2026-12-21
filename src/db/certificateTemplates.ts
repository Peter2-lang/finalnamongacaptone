import { pool } from './index.ts';
import { CertificateTemplate } from '../types.ts';
import type { PoolClient } from 'pg';

interface CertificateTemplateRow {
  code: string;
  name: string;
  template_body: string;
  template_data: unknown;
  is_active: boolean;
  updated_at: Date | string | null;
  created_at: Date | string | null;
  barangay_id: string | null;
  barangay_name: string | null;
  css_styles: unknown;
  legacy_signatories: unknown;
}

function objectValue(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function dateValue(value: Date | string | null, fallback: string): string {
  if (!value) return fallback;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? fallback : date.toISOString();
}

function mapLegacySignatories(value: unknown): CertificateTemplate['signatories'] {
  if (!Array.isArray(value)) return [];
  return value.map((item, index) => {
    const signatory = objectValue(item);
    return {
      id: String(signatory.id || `legacy-signatory-${index + 1}`),
      name: String(signatory.name || ''),
      position: String(signatory.position || ''),
      signatureImageUrl: typeof signatory.signatureImageUrl === 'string' ? signatory.signatureImageUrl : undefined,
      showSignatureImage: Boolean(signatory.signatureImageUrl),
      showSignatureLine: true,
      order: Number(signatory.order) || index + 1,
    };
  });
}

const mapTemplate = (row: CertificateTemplateRow): CertificateTemplate => {
  const parsedValue: unknown = typeof row.template_data === 'string'
    ? JSON.parse(row.template_data)
    : row.template_data;
  if (parsedValue !== null && (typeof parsedValue !== 'object' || Array.isArray(parsedValue))) {
    throw new Error(`Saved certificate template "${row.code}" has invalid configuration data.`);
  }
  const templateData = objectValue(parsedValue);
  const cssStyles = objectValue(row.css_styles);
  const createdAt = dateValue(row.created_at, new Date(0).toISOString());
  const updatedAt = dateValue(row.updated_at, createdAt);
  const barangay = row.barangay_id
    ? row.barangay_name || (typeof templateData.barangay === 'string' ? templateData.barangay : '')
    : typeof templateData.barangay === 'string' && templateData.barangay
      ? templateData.barangay
      : 'All';
  const header = objectValue(templateData.header);
  const watermark = objectValue(templateData.watermark);
  const receipt = objectValue(templateData.receipt);
  const legacySignatories = mapLegacySignatories(row.legacy_signatories);

  if (typeof row.template_body !== 'string' || !row.template_body.trim()) {
    throw new Error(`Saved certificate template "${row.code}" has no certificate body.`);
  }

  return {
    ...templateData,
    id: row.code,
    name: row.name,
    barangay,
    barangayId: row.barangay_id || undefined,
    bodyTemplate: row.template_body,
    documentType: typeof templateData.documentType === 'string'
      ? templateData.documentType
      : typeof cssStyles.documentType === 'string' ? cssStyles.documentType : '',
    documentTitle: typeof templateData.documentTitle === 'string' && templateData.documentTitle
      ? templateData.documentTitle
      : row.name,
    titleFont: templateData.titleFont === 'gothic' || templateData.titleFont === 'serif_underline' ||
      templateData.titleFont === 'sans_bold' ? templateData.titleFont : 'serif_bold',
    language: templateData.language === 'bisaya' || templateData.language === 'filipino' ||
      templateData.language === 'custom' ? templateData.language : 'english',
    pageSize: templateData.pageSize === 'A4' || templateData.pageSize === 'Letter' || templateData.pageSize === 'Folio'
      ? templateData.pageSize
      : 'A4',
    orientation: templateData.orientation === 'landscape' ? 'landscape' : 'portrait',
    header: {
      countryText: typeof header.countryText === 'string' ? header.countryText : 'Republic of the Philippines',
      provinceText: typeof header.provinceText === 'string' ? header.provinceText : 'Province of Southern Leyte',
      municipalityText: typeof header.municipalityText === 'string' ? header.municipalityText : 'Municipality of Hinunangan',
      barangayText: typeof header.barangayText === 'string' ? header.barangayText : (barangay === 'All' ? '' : `Barangay ${barangay}`),
      ...header,
    },
    logos: Array.isArray(templateData.logos) ? templateData.logos : [],
    watermark: {
      enabled: false,
      type: 'municipality',
      opacity: 0.12,
      position: 'center',
      size: 'large',
      ...watermark,
    } as CertificateTemplate['watermark'],
    signatories: Array.isArray(templateData.signatories) ? templateData.signatories : legacySignatories,
    receipt: {
      showReceiptBox: false,
      ...receipt,
    } as CertificateTemplate['receipt'],
    isActive: row.is_active,
    createdAt,
    updatedAt,
  } as CertificateTemplate;
};

async function readStoredTemplates(client: PoolClient): Promise<CertificateTemplate[]> {
  const result = await client.query<CertificateTemplateRow>(
    `SELECT ct.code, ct.name, ct.template_body, ct.template_data, ct.css_styles,
            ct.is_active, ct.created_at, ct.updated_at, ct.barangay_id,
            b.name AS barangay_name,
            COALESCE((
              SELECT jsonb_agg(jsonb_build_object(
                'id', s.id,
                'name', s.full_name,
                'position', COALESCE(s.position_title, ''),
                'signatureImageUrl', s.signature_image_url,
                'order', cs.display_order
              ) ORDER BY cs.display_order)
              FROM public.certificate_signatories cs
              JOIN public.signatories s ON s.id = cs.signatory_id
              WHERE cs.template_id = ct.id AND s.is_active = TRUE
            ), '[]'::jsonb) AS legacy_signatories
     FROM public.certificate_templates ct
     LEFT JOIN public.barangays b ON b.id = ct.barangay_id
     WHERE ct.is_archived = FALSE
     ORDER BY ct.name`
  );
  return result.rows.map(mapTemplate);
}

export async function getCertificateTemplates(): Promise<CertificateTemplate[]> {
  const client = await pool.connect();
  try {
    const storedTemplates = await readStoredTemplates(client);
    if (storedTemplates.length > 0) return storedTemplates;

    const legacy = await client.query(
      "SELECT setting_value AS value FROM public.system_settings WHERE setting_key = 'certificate_templates' LIMIT 1"
    );
    const legacyData = legacy.rows[0]?.value;
    const templates = Array.isArray(legacyData)
      ? legacyData
      : typeof legacyData === 'string'
        ? JSON.parse(legacyData)
        : [];
    if (templates.length === 0) return [];

    // Read-through compatibility only. Moving these saved configurations belongs
    // to an independently reviewed data migration, never a GET request.
    if (!Array.isArray(templates) || templates.some(template =>
      !template || typeof template !== 'object' || !template.id || !template.name ||
      typeof template.bodyTemplate !== 'string' || !template.bodyTemplate.trim()
    )) throw new Error('Saved legacy certificate templates require operator review.');
    return templates as CertificateTemplate[];
  } finally {
    client.release();
  }
}

export interface CertificateTemplateWriteScope {
  role: string;
  assignedBarangay: string;
  isAdmin: boolean;
}

const focalError = (message: string) => Object.assign(new Error(`Focal Persons can only ${message}`), { code: '403' });
const sameName = (left: unknown, right: string) => typeof left === 'string' && left.trim().toLowerCase() === right.trim().toLowerCase();

/** Storage folder of a barangay's own certificate images (see uploadCertificateAsset). */
export function barangayAssetFolder(barangay: string): string {
  return barangay.trim().toLowerCase().replace(/[^a-z0-9 _-]/g, '_');
}

async function upsertTemplate(
  client: PoolClient,
  template: CertificateTemplate,
  scope: CertificateTemplateWriteScope,
): Promise<CertificateTemplate> {
  if (!template.id || !template.name || typeof template.bodyTemplate !== 'string' || !template.bodyTemplate.trim()) {
    throw new Error('Each certificate template requires an id, name, and body.');
  }
  if (!template.documentType?.trim()) {
    throw new Error('Each certificate template requires a certificate type.');
  }
  const isFocal = !scope.isAdmin && scope.role === 'focal' && Boolean(scope.assignedBarangay.trim());
  if (!scope.isAdmin && !isFocal) throw new Error('Only administrators and assigned focal persons can manage certificate templates.');
  if (isFocal && !sameName(template.barangay, scope.assignedBarangay)) {
    throw focalError(`save certificate templates for their own barangay (${scope.assignedBarangay.trim()}).`);
  }
  if (template.reviewStatus !== undefined && !['draft', 'approved'].includes(template.reviewStatus)) {
    throw new Error('Certificate template review status must be draft or approved.');
  }
  const barangayName = typeof template.barangay === 'string' ? template.barangay.trim() : '';
  const barangayResult = barangayName && barangayName.toLowerCase() !== 'all'
    ? await client.query(
      'SELECT id FROM public.barangays WHERE lower(name) = lower($1) LIMIT 1',
      [barangayName]
    )
    : null;
  if (barangayName && barangayName.toLowerCase() !== 'all' && !barangayResult?.rows[0]?.id) {
    throw new Error(`No database barangay matches the template scope "${barangayName}".`);
  }
  const barangayId = !barangayName
    ? template.barangayId || null
    : barangayName.toLowerCase() === 'all'
      ? null
      : barangayResult?.rows[0]?.id || null;
  const logoSettings = objectValue(template.logoSettings);
  const assetPaths = [
    ...(Array.isArray(template.logos) ? template.logos.map(logo => logo.storagePath) : []),
    template.watermark?.storagePath,
    ...(Array.isArray(template.signatories) ? template.signatories.map(signatory => signatory.signatureStoragePath) : []),
    logoSettings.leftLogoStoragePath,
    logoSettings.centerLogoStoragePath,
    logoSettings.rightLogoStoragePath,
    logoSettings.watermarkStoragePath,
  ].filter((path): path is string => typeof path === 'string' && path.length > 0);
  if (template.sourceDocument?.storagePath && (
    template.sourceDocument.storagePath.includes('..') ||
    !/^shared\/certificate-imports\/[a-z0-9-]+-[a-z0-9._-]+$/i.test(template.sourceDocument.storagePath)
  )) {
    throw new Error('The imported certificate source must reference a valid private Storage object.');
  }
  for (const path of assetPaths) {
    if (
      path.includes('..') ||
      !/^(?:shared\/certificate-assets|barangays\/[a-z0-9 _-]+\/certificate-assets)\/[a-z0-9._-]+$/i.test(path)
    ) {
      throw new Error('A certificate image must reference a valid Supabase Storage asset path.');
    }
    if (isFocal && path.startsWith('barangays/') && path.split('/')[1] !== barangayAssetFolder(scope.assignedBarangay)) {
      throw focalError('use certificate images of their own barangay.');
    }
  }
  const existing = await client.query<{ barangay_id: string | null; updated_at: Date | string | null; template_data: unknown }>(
    'SELECT barangay_id, updated_at, template_data FROM public.certificate_templates WHERE code = $1 FOR UPDATE',
    [template.id]
  );
  if (isFocal && existing.rows.length > 0) {
    const row = existing.rows[0];
    const isOwn = row.barangay_id
      ? row.barangay_id === barangayId
      : sameName(objectValue(row.template_data).barangay, scope.assignedBarangay);
    if (!isOwn) throw focalError('change certificate templates of their own barangay.');
  }
  if (existing.rows.length > 0) {
    const expectedUpdatedAt = template.updatedAt ? new Date(template.updatedAt).getTime() : Number.NaN;
    const currentUpdatedAt = existing.rows[0].updated_at
      ? new Date(existing.rows[0].updated_at).getTime()
      : Number.NaN;
    if (!Number.isFinite(expectedUpdatedAt) || expectedUpdatedAt !== currentUpdatedAt) {
      throw new Error('Certificate template changed in another session. Reload it before saving to avoid overwriting newer changes.');
    }
  }
  const previousData = objectValue(existing.rows[0]?.template_data);
  const previousSnapshot = Object.fromEntries(
    Object.entries(previousData).filter(([key]) => key !== 'templateVersions'),
  ) as Omit<CertificateTemplate, 'templateVersions'>;
  if (previousSnapshot.sourceDocument) {
    previousSnapshot.sourceDocument = { ...previousSnapshot.sourceDocument, url: undefined };
  }
  const priorVersions = Array.isArray(previousData.templateVersions)
    ? previousData.templateVersions as CertificateTemplate['templateVersions']
    : [];
  const templateVersions = existing.rows.length
    ? [
      ...priorVersions,
      {
        version: priorVersions.reduce((max, entry) => Math.max(max, Number(entry.version) || 0), 0) + 1,
        updatedAt: new Date().toISOString(),
        updatedBy: scope.role,
        snapshot: previousSnapshot,
      },
    ]
    : [];
  // Approval and the imported source file stay under the administrators' control.
  const reviewStatus = isFocal ? previousSnapshot.reviewStatus : template.reviewStatus;
  const isActive = isFocal ? previousSnapshot.isActive ?? true : template.isActive;
  const sourceDocument = isFocal ? previousSnapshot.sourceDocument : template.sourceDocument;
  const snapshot = {
    ...template,
    // A focal person's certificate always carries their own barangay's name.
    ...(isFocal ? { header: { ...template.header, barangayText: `BARANGAY ${scope.assignedBarangay.trim().toUpperCase()}` } } : {}),
    reviewStatus,
    isActive: reviewStatus === 'draft' ? false : isActive,
    sourceDocument: sourceDocument
      ? { ...sourceDocument, url: undefined }
      : undefined,
    templateVersions,
    updatedAt: new Date().toISOString(),
  };
  await client.query(
    `INSERT INTO public.certificate_templates
      (barangay_id, code, name, template_body, template_data, is_active, is_archived, updated_at)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6, FALSE, NOW())
     ON CONFLICT (code) DO UPDATE SET
       barangay_id = EXCLUDED.barangay_id,
       name = EXCLUDED.name,
       template_body = EXCLUDED.template_body,
       template_data = EXCLUDED.template_data,
       is_active = EXCLUDED.is_active,
       is_archived = FALSE,
       updated_at = NOW()`,
    [barangayId, template.id, template.name, template.bodyTemplate, JSON.stringify(snapshot), snapshot.isActive !== false]
  );
  const saved = (await readStoredTemplates(client)).find(item => item.id === template.id);
  if (!saved) throw new Error('Database did not return the saved certificate template.');
  return saved;
}

export async function saveCertificateTemplate(
  template: CertificateTemplate,
  scope: CertificateTemplateWriteScope,
): Promise<CertificateTemplate> {
  if (!template || typeof template !== 'object' || Array.isArray(template)) {
    throw new Error('A certificate template is required.');
  }
  try {
    return await saveInTransaction(template, scope);
  } catch (error) {
    if (!isMissingSharedTemplateScope(error)) throw error;
    // Older databases still require a barangay on every template (migration 002 makes it optional
    // so one template can serve all barangays). Apply that change once, then retry.
    try {
      await pool.query('ALTER TABLE public.certificate_templates ALTER COLUMN barangay_id DROP NOT NULL');
      console.info('[certificate-template] barangay_id made optional for all-barangay templates');
    } catch (repairError) {
      console.error('[certificate-template] unable to allow all-barangay templates', repairError);
      throw new Error('This database cannot store a template for all barangays yet. Choose one barangay for the template, or apply database migration 002.');
    }
    return saveInTransaction(template, scope);
  }
}

export function isMissingSharedTemplateScope(error: unknown): boolean {
  const failure = error as { code?: string; column?: string; message?: string };
  return failure?.code === '23502' && (failure.column === 'barangay_id' || /"barangay_id"/.test(failure.message || ''));
}

async function saveInTransaction(template: CertificateTemplate, scope: CertificateTemplateWriteScope) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const savedTemplate = await upsertTemplate(client, template, scope);
    await client.query('COMMIT');
    return savedTemplate;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

/** Takes a template out of use. Issued certificates keep their own copy of the template. */
export async function archiveCertificateTemplate(code: string, scope: { isAdmin: boolean }): Promise<boolean> {
  if (!scope.isAdmin) throw new Error('Only administrators can delete certificate templates.');
  const result = await pool.query(
    'UPDATE public.certificate_templates SET is_archived = TRUE, is_active = FALSE, updated_at = NOW() WHERE code = $1 AND is_archived = FALSE',
    [code],
  );
  return (result.rowCount || 0) > 0;
}
