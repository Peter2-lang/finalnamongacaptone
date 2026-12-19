import { ASFRegulatoryDocument } from '../types';
import { VERIFIED_MO_2025_59, VERIFIED_PO_2023_144, VERIFIED_RES_376_2026 } from './verifiedLegalDocuments';

// The Hinunangan ordinance, resolution and provincial ordinance are transcribed from their signed
// scanned copies in verifiedLegalDocuments.ts (the earlier summaries were unverified and inaccurate).
export const MUNICIPAL_ORDINANCE_2025_59 = VERIFIED_MO_2025_59;
export const MUNICIPAL_RESOLUTION_376_2026 = VERIFIED_RES_376_2026;
export const PROVINCIAL_ORDINANCE_2023_144 = VERIFIED_PO_2023_144;

export const DA_ADMIN_ORDER_06_2021: ASFRegulatoryDocument = {
  id: 'da-ao-06-2021',
  type: 'administrative_order',
  category: 'national_reference',
  title:
    'GUIDELINES ON THE IMPLEMENTATION OF THE "BANTAY ASF SA BARANGAY" (BABAY ASF) PROGRAM TO PREVENT AND CONTROL AFRICAN SWINE FEVER IN THE PHILIPPINES',
  knownAs: 'National BABay ASF Program Guidelines',
  officialNumber: 'DA Administrative Order No. 06, Series of 2021',
  seriesYear: 'Series of 2021',
  jurisdiction: 'Republic of the Philippines (National)',
  issuingAuthority: 'Department of Agriculture (DA) & Bureau of Animal Industry (BAI)',
  author: 'Department of Agriculture - National African Swine Fever Task Force',
  signatory: 'Secretary of Agriculture',
  signatoryTitle: 'Secretary, Department of Agriculture',
  dateEnacted: 'February 10, 2021',
  effectiveDate: 'February 10, 2021 (National Regulatory Standard)',
  status: 'active',
  shortSummary:
    'National policy framework establishing the Bantay ASF sa Barangay (BABay ASF) community biosecurity surveillance protocol, risk zoning standards, sentinel animal repopulation guidelines, and laboratory testing benchmarks for all local government units.',
  legalBasis: [
    'Republic Act No. 8485 (Animal Welfare Act)',
    'Republic Act No. 10611 (Food Safety Act of 2013)',
    'Executive Order No. 105, s. 2020 (Creating the National Task Force on Animal Diseases)',
  ],
  tags: ['DA', 'BAI', 'national reference', 'BABay ASF', 'biosecurity standards', 'sentinel repopulation', 'surveillance'],
  relatedDocumentIds: ['mo-hinunangan-2025-59', 'po-southern-leyte-2023-144'],
  keyArticles: [
    {
      number: 'Section 1',
      heading: 'Community-Based ASF Biosecurity & BBO Institutionalization',
      text: 'Empowers LGUs to designate Barangay Biosecurity Officers for syndromic disease surveillance.',
      mandateCategory: 'mandatory',
    },
    {
      number: 'Section 2',
      heading: 'Zoning Movement Protocols & Biosecurity Level 1-3 Certification',
      text: 'Sets the technical requirements for farm biosecurity upgrading from backyard to semi-commercial and commercial levels.',
      mandateCategory: 'mandatory',
    },
  ],
  setbackRules: [
    {
      target: 'Communal Water Resources',
      minimumDistance: 25,
      statutoryBasis: 'DA AO 06-2021 Biosecurity Standard',
      rationale: 'Prevents waterborne transmission of ASF virus between adjacent farms.',
    },
  ],
  penalties: [
    {
      offenseTier: 'Administrative Non-Compliance',
      finePhp: 0,
      punitiveActions: 'Revocation of farm biosecurity clearance and cancellation of livestock transport authority.',
    },
  ],
};

export const MUNICIPAL_ASF_CHECKPOINT_EO_DRAFT: ASFRegulatoryDocument = {
  id: 'eo-hinunangan-asf-checkpoints-2025',
  type: 'municipal_eo',
  category: 'executive_order',
  title: 'Executive Order for Municipal ASF Checkpoint Operations — Series of 2025',
  officialNumber: 'Unnumbered Executive Order (draft), Series of 2025',
  seriesYear: 'Series of 2025',
  jurisdiction: 'Municipality of Hinunangan, Southern Leyte',
  issuingAuthority: 'Office of the Municipal Mayor',
  signatory: '',
  signatoryTitle: 'Municipal Mayor',
  effectiveDate: '',
  status: 'draft',
  sourceCompleteness: 'metadata_only',
  shortSummary: 'Draft metadata placeholder. Source wording, number, date, and provisions are unavailable and unverified.',
  description: 'Draft / Pending Official Verification. Upload the source and verified signed final version before treating this document as official.',
  legalBasis: [],
  articles: [],
  keyArticles: [],
  setbackRules: [],
  penalties: [],
  sourceDocuments: [],
  versionHistory: [],
  auditLogs: [],
};

export const ALL_ASF_REGULATIONS: ASFRegulatoryDocument[] = [
  VERIFIED_MO_2025_59,
  VERIFIED_RES_376_2026,
  VERIFIED_PO_2023_144,
  MUNICIPAL_ASF_CHECKPOINT_EO_DRAFT,
  DA_ADMIN_ORDER_06_2021,
];
