import { CertificateTemplate } from '../types';
import { adaptTemplatesToBarangay } from './certificateTemplateReuse.ts';

export interface CertificateTemplateFilters {
  search: string;
  barangay: string;
  documentType: string;
  language: string;
}

export interface CertificateTemplateUserScope {
  isAdmin: boolean;
  barangayId: string;
  assignedBarangay: string;
}

export function isCertificateTemplateIssuable(template: CertificateTemplate): boolean {
  return template.isActive !== false &&
    (template.reviewStatus === undefined || template.reviewStatus === 'approved');
}

const normalize = (value: string | undefined) => (value || '').trim().toLocaleLowerCase();

/** Shared templates suit every barangay; the others only their own. */
export function isTemplateForBarangay(template: CertificateTemplate, barangay: string): boolean {
  const scope = normalize(template.barangay);
  return !scope || scope === 'all' || scope === normalize(barangay);
}

/**
 * The template to issue with: the current choice when it suits the barangay, then its own, then a shared one,
 * then the current choice or any other issuable template, so issuing is never blocked by scope.
 */
export function pickCertificateTemplate(
  templates: CertificateTemplate[],
  barangay: string,
  currentId = '',
): CertificateTemplate | undefined {
  const issuable = templates.filter(isCertificateTemplateIssuable);
  const suitable = issuable.filter(template => isTemplateForBarangay(template, barangay));
  const current = (list: CertificateTemplate[]) => list.find(template => template.id === currentId);
  const own = suitable.find(template => normalize(template.barangay) === normalize(barangay));
  return current(suitable) || own || suitable[0] || current(issuable) || issuable[0];
}

export function filterCertificateTemplates(
  templates: CertificateTemplate[],
  filters: CertificateTemplateFilters,
): CertificateTemplate[] {
  const search = normalize(filters.search);
  const barangayFilter = normalize(filters.barangay);
  const typeFilter = normalize(filters.documentType);
  const languageFilter = normalize(filters.language);

  return templates.filter(template => {
    const name = normalize(template.name);
    const barangay = normalize(template.barangay);
    const documentType = normalize(template.documentType);
    const documentTitle = normalize(template.documentTitle);
    const language = normalize(template.language);
    const matchesSearch = !search || [name, barangay, documentType, documentTitle, language]
      .some(value => value.includes(search));
    const matchesBarangay = !barangayFilter || !barangay || barangay === 'all' || barangay === barangayFilter;
    const matchesType = !typeFilter || !documentType || documentType === typeFilter;
    const matchesLanguage = !languageFilter || !language || language === languageFilter;
    return matchesSearch && matchesBarangay && matchesType && matchesLanguage;
  });
}

/**
 * Administrators get the saved templates. Everyone else can use every approved template, shown as their
 * own barangay's certificate (see adaptTemplateToBarangay); without a barangay, only shared templates.
 */
export function filterCertificateTemplatesForUser(
  templates: CertificateTemplate[],
  user: CertificateTemplateUserScope,
): CertificateTemplate[] {
  if (user.isAdmin) return templates;

  const issuable = templates.filter(isCertificateTemplateIssuable);
  const assignedBarangay = user.assignedBarangay?.trim()
    || issuable.find(template => template.barangayId && template.barangayId === user.barangayId)?.barangay
    || '';
  if (!assignedBarangay) return issuable.filter(template => isTemplateForBarangay(template, ''));
  return adaptTemplatesToBarangay(issuable, assignedBarangay);
}
