import type { CertificateTemplate } from '../types';

export const ALL_BARANGAYS = 'All';

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Keeps the letter case of the text being replaced (CANIPAAN → NAVA, Canipaan → Nava). */
function matchCase(found: string, replacement: string) {
  if (found === found.toUpperCase() && found !== found.toLowerCase()) return replacement.toUpperCase();
  return replacement;
}

// Signatories that belong to one barangay (their names are not valid in another barangay).
const BARANGAY_OFFICIAL = /barangay|brgy|kagawad|committee|punong|secretary|treasurer|captain|councilor/i;

export interface ReusedTemplateResult {
  template: CertificateTemplate;
  /** Signatory positions whose names were cleared because they are officials of the source barangay. */
  clearedSignatories: string[];
}

/**
 * Makes a copy of a certificate template for another barangay — or for all barangays, where the
 * issuing barangay fills in {{barangay}} when a certificate is issued.
 */
export function reuseTemplateForBarangay(
  source: CertificateTemplate,
  target: string,
  options: { id: string; now?: string },
): ReusedTemplateResult {
  const forAll = !target || target.toLowerCase() === 'all';
  const from = (source.barangay || '').trim();
  const sameBarangay = !forAll && from.toLowerCase() === target.trim().toLowerCase();
  const now = options.now || new Date().toISOString();
  const pattern = from && from.toLowerCase() !== 'all'
    ? new RegExp(`(?<![\\p{L}])${escapeRegExp(from)}(?![\\p{L}])`, 'giu')
    : null;
  // Body text: the barangay becomes {{barangay}} (all barangays) or the new barangay's name.
  const inBody = (text: string | undefined) =>
    text && pattern ? text.replace(pattern, found => (forAll ? '{{barangay}}' : matchCase(found, target))) : text || '';
  // Names and labels: for all barangays, "Barangay X" becomes just "Barangay".
  const inLabel = (text: string | undefined) => {
    if (!text || !pattern) return text || '';
    if (!forAll) return text.replace(pattern, found => matchCase(found, target));
    return text
      .replace(new RegExp(`(barangay|brgy\\.?)\\s+${escapeRegExp(from)}(?![\\p{L}])`, 'giu'), '$1')
      .replace(pattern, '')
      .replace(/\(\s*\)/g, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
  };

  const clearedSignatories: string[] = [];
  const signatories = (source.signatories || []).map(signatory => {
    if (sameBarangay || !BARANGAY_OFFICIAL.test(`${signatory.position} ${signatory.prefix || ''}`)) return { ...signatory };
    clearedSignatories.push(signatory.position);
    return { ...signatory, name: '', signatureImageUrl: undefined, signatureStoragePath: undefined, showSignatureImage: false };
  });

  const template: CertificateTemplate = {
    ...JSON.parse(JSON.stringify(source)) as CertificateTemplate,
    id: options.id,
    barangay: forAll ? ALL_BARANGAYS : target,
    barangayId: undefined,
    name: forAll
      ? `${inLabel(source.name) || 'Certificate'} (All barangays)`
      : inLabel(source.name) === source.name ? `${source.name} (${target})` : inLabel(source.name),
    documentTitle: inLabel(source.documentTitle),
    bodyTemplate: inBody(source.bodyTemplate),
    noteText: source.noteText === undefined ? undefined : inBody(source.noteText),
    header: {
      ...source.header,
      // Empty prints "BARANGAY <issuing barangay>" automatically.
      barangayText: forAll ? '' : inLabel(source.header?.barangayText),
      officeTitle: inLabel(source.header?.officeTitle) || source.header?.officeTitle,
      mottoOrSubtitle: source.header?.mottoOrSubtitle,
    },
    logos: (source.logos || []).map(logo => ({
      ...logo,
      // A barangay seal follows the certificate's barangay; its uploaded image belonged to the old one.
      ...(logo.type === 'barangay' && !sameBarangay
        ? { barangayName: forAll ? '' : target, customUrl: undefined, storagePath: undefined }
        : {}),
    })),
    templateFields: source.templateFields?.map(field => ({ ...field, defaultValue: field.defaultValue && inBody(field.defaultValue) })),
    signatories,
    sourceDocument: undefined,
    templateVersions: undefined,
    isDefaultPreset: false,
    createdAt: now,
    updatedAt: now,
  };
  return { template, clearedSignatories };
}
