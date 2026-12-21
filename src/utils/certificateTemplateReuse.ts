import type { CertificateDynamicSignatory, CertificateLogoItem, CertificateTemplate } from '../types';

export const ALL_BARANGAYS = 'All';

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Keeps the letter case of the text being replaced (CANIPAAN → NAVA, Canipaan → Nava). */
function matchCase(found: string, replacement: string) {
  if (found === found.toUpperCase() && found !== found.toLowerCase()) return replacement.toUpperCase();
  return replacement;
}

// Signatories that belong to one barangay (their names are not valid in another barangay).
const BARANGAY_OFFICIAL = /barangay|brgy|kagawad|committee|punong|secretary|treasurer|captain|councilor/i;

const MUNICIPAL_OFFICIAL = /municipal|provincial|mayor|veterinar/i;
const normalize = (value: string | undefined) => (value || '').trim().toLowerCase();
const isShared = (barangay: string | undefined) => !normalize(barangay) || normalize(barangay) === 'all';

/** In a template of one barangay, every named person except municipal officials belongs to that barangay. */
function isBarangayPerson(signatory: CertificateDynamicSignatory, sharedTemplate: boolean) {
  const position = `${signatory.position} ${signatory.prefix || ''}`;
  if (sharedTemplate) return BARANGAY_OFFICIAL.test(position);
  const name = (signatory.name || '').trim();
  return Boolean(name) && !name.includes('{{') && !MUNICIPAL_OFFICIAL.test(position);
}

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
    if (sameBarangay || !isBarangayPerson(signatory, !pattern)) return { ...signatory };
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

/** "Punong Brgy" and "Punong Barangay", or "Comm. On Agriculture" and "Committee on Agriculture", are one role. */
function officialRole(position: string | undefined): string {
  const text = normalize(position);
  if (MUNICIPAL_OFFICIAL.test(text)) return '';
  if (/punong|captain/.test(text)) return 'punong barangay';
  if (/\bbbo\b|\bbio/.test(text)) return 'biosecurity officer';
  if (/agricul/.test(text)) return 'agriculture';
  if (/secretary/.test(text)) return 'secretary';
  if (/treasurer/.test(text)) return 'treasurer';
  return '';
}

/** Uploading over a seal used to change its type to "custom"; its barangay name still tells it apart. */
const isBarangaySeal = (image: { type: string; barangayName?: string }) =>
  image.type === 'barangay' || (image.type === 'custom' && Boolean(image.barangayName?.trim()));

const hasImage = (logo: { customUrl?: string; storagePath?: string } | undefined) => Boolean(logo?.customUrl || logo?.storagePath);

/**
 * Shows any template as the given barangay's certificate: the barangay's name in the title, header and
 * text, with its own seal and officials taken from the templates saved for that barangay. Details that
 * are not saved yet stay blank; another barangay's seal, contact details and officials are never shown.
 * The saved template is not changed and the result keeps its id.
 */
export function adaptTemplateToBarangay(
  source: CertificateTemplate,
  barangay: string,
  templates: CertificateTemplate[],
): CertificateTemplate {
  const target = barangay.trim();
  if (isShared(target) || normalize(source.barangay) === normalize(target)) return source;

  const own = templates.filter(template => normalize(template.barangay) === normalize(target));
  const seal = own.flatMap(template => template.logos || []).find(logo => isBarangaySeal(logo) && hasImage(logo));
  const officials = own.flatMap(template => template.signatories || [])
    .filter(signatory => signatory.name?.trim() && !signatory.name.includes('{{'));

  const shared = isShared(source.barangay);
  const template = shared
    ? { ...source }
    : {
      ...reuseTemplateForBarangay({ ...source, templateVersions: undefined }, target, { id: source.id, now: source.updatedAt }).template,
      createdAt: source.createdAt,
      logoSettings: undefined,
    };
  template.basedOnTemplateId = source.id;
  if (!shared) {
    template.header = { ...template.header, contactEmail: undefined, contactPhone: undefined, mottoOrSubtitle: undefined };
    if (template.description) {
      template.description = template.description.replace(new RegExp(escapeRegExp(source.barangay.trim()), 'gi'), target);
    }
  }

  // Images belonging to the source barangay are removed; its seal is replaced by the target's.
  const ownImage = <T extends { type: string; barangayName?: string; customUrl?: string; storagePath?: string }>(image: T): T => {
    if (isBarangaySeal(image) && (!shared || !hasImage(image))) {
      return { ...image, barangayName: target, customUrl: seal?.customUrl, storagePath: seal?.storagePath };
    }
    if (!shared && (image.type === 'custom' || image.storagePath?.startsWith('barangays/'))) {
      return { ...image, customUrl: undefined, storagePath: undefined };
    }
    return image;
  };
  template.logos = (template.logos || []).map((logo): CertificateLogoItem => ownImage(logo));
  if (template.watermark) template.watermark = ownImage(template.watermark);

  template.signatories = (template.signatories || []).map(signatory => {
    if (signatory.name?.trim()) return signatory;
    const role = officialRole(signatory.position);
    const official = role && officials.find(item => officialRole(item.position) === role);
    if (official) return { ...signatory, name: official.name, position: official.position };
    // A position may carry the previous officer's ID number, e.g. "BBO SL-HM-BB-091".
    return role ? { ...signatory, position: signatory.position.replace(/\s+[A-Z]{2,}(?:-[A-Z0-9]+){2,}\b/g, '') } : signatory;
  });
  return template;
}

/**
 * What the editor opens for the certificate shown for a barangay: its own template, or a new copy for it.
 * Another barangay's template is never edited by accident; administrators still edit shared templates directly.
 */
export function templateForEditing(
  saved: CertificateTemplate,
  barangay: string,
  templates: CertificateTemplate[],
  options: { isAdmin: boolean; id: string; now?: string },
): CertificateTemplate {
  const target = barangay.trim();
  const isView = saved.basedOnTemplateId === saved.id;
  if (isShared(target)) return saved;
  if (normalize(saved.barangay) === normalize(target) && !isView) return saved;
  const shared = isShared(saved.barangay);
  if (shared && options.isAdmin) return saved;
  const now = options.now || new Date().toISOString();
  const view = adaptTemplateToBarangay(saved, target, templates);
  return {
    ...view,
    id: options.id,
    barangay: target,
    barangayId: undefined,
    basedOnTemplateId: saved.id,
    name: shared ? `${view.name.replace(/\s*\(All barangays\)\s*$/i, '')} (${target})` : view.name,
    isDefaultPreset: false,
    sourceDocument: undefined,
    templateVersions: undefined,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Every template as the given barangay's certificate, its own templates first. A format the barangay
 * has its own copy of is listed once, and copies made by other barangays are left out.
 */
export function adaptTemplatesToBarangay(templates: CertificateTemplate[], barangay: string): CertificateTemplate[] {
  if (isShared(barangay)) return templates;
  const isOwn = (template: CertificateTemplate) => normalize(template.barangay) === normalize(barangay);
  const own = templates.filter(isOwn);
  const others = templates.filter(template => {
    if (isOwn(template) || own.some(copy => copy.isActive !== false && copy.basedOnTemplateId === template.id)) return false;
    const base = template.basedOnTemplateId;
    return !base || base === template.id || !templates.some(item => item.id === base);
  });
  return [...own, ...others]
    .map(template => adaptTemplateToBarangay(template, barangay, templates));
}

/** Barangay details that print blank because they are not saved yet, e.g. ["barangay logo", "Punong Barangay"]. */
export function missingBarangayDetails(template: CertificateTemplate): string[] {
  const logo = (template.logos || []).some(item => item.visible && isBarangaySeal(item) && !hasImage(item));
  const officials = (template.signatories || [])
    .filter(signatory => !signatory.name?.trim() && (officialRole(signatory.position) || BARANGAY_OFFICIAL.test(signatory.position)))
    .map(signatory => signatory.position);
  return [...(logo ? ['barangay logo'] : []), ...new Set(officials)];
}
