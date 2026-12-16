import { CertificateTemplate } from '../types';

export const INITIAL_CERTIFICATE_TEMPLATES: CertificateTemplate[] = [
  {
    id: 'tpl-nava-official',
    name: 'Barangay Nava Official Format (English • 3 Logos)',
    barangay: 'Nava',
    documentType: 'Barangay Certification',
    documentTitle: 'Barangay Certification',
    titleFont: 'gothic',
    language: 'english',
    pageSize: 'A4',
    orientation: 'portrait',
    header: {
      countryText: 'Republic of the Philippines',
      provinceText: 'PROVINCE OF SOUTHERN LEYTE',
      municipalityText: 'Municipality of Hinunangan',
      barangayText: 'BARANGAY NAVA',
      contactEmail: 'nava.hinunangan20@gmail.com',
      contactPhone: '09763070221',
      borderStyle: 'single',
    },
    logos: [
      {
        id: 'logo-nava-1',
        type: 'barangay',
        position: 'left',
        barangayName: 'NAVA',
        widthPx: 72,
        heightPx: 72,
        order: 1,
        visible: true,
      },
      {
        id: 'logo-nava-2',
        type: 'municipality',
        position: 'center',
        widthPx: 64,
        heightPx: 64,
        order: 2,
        visible: true,
      },
      {
        id: 'logo-nava-3',
        type: 'bagong_pilipinas',
        position: 'right',
        widthPx: 64,
        heightPx: 64,
        order: 3,
        visible: true,
      },
    ],
    watermark: {
      enabled: true,
      type: 'municipality',
      opacity: 0.12,
      position: 'center',
      size: 'large',
    },
    bodyTemplate: `TO WHOM IT MAY CONCERN:

This is to certify that {{resident_name}} is a bonifide resident of Barangay {{barangay}}, Hinunangan, Southern Leyte.

This certifies further that {{resident_name}} owned {{number_of_pigs}} heads pigs sold to {{buyer_name}} of {{destination}}. {{price_per_kilo}}

THIS CERTIFICATION is being issued upon the request of the below-named for whatever any legal purpose it may serve best.

Issued this {{date_issued}} at Barangay {{barangay}}, Hinunangan, Southern Leyte, Philippines.`,
    signatories: [
      {
        id: 'sig-nava-1',
        name: 'HON. VICENTE T. MADRONERO JR.',
        position: 'Punong Barangay',
        showSignatureImage: false,
        order: 1,
        alignment: 'center',
        section: 'left',
      },
      {
        id: 'sig-nava-2',
        name: 'RANDY N. BURLAZA, BBO',
        position: 'BBO',
        showSignatureImage: false,
        order: 2,
        alignment: 'center',
        section: 'middle',
      },
      {
        id: 'sig-nava-3',
        name: '{{resident_name}}',
        position: 'FARMER/OWNER',
        showSignatureImage: false,
        order: 3,
        alignment: 'center',
        section: 'right',
      },
    ],
    receipt: {
      showReceiptBox: true,
      formatStyle: 'nava',
      orNumber: '',
      amountPaid: '',
    },
    isActive: true,
    isDefaultPreset: true,
    createdAt: '2026-09-01T00:00:00.000Z',
    updatedAt: '2026-09-22T00:00:00.000Z',
  },
  {
    id: 'tpl-nueva-esperanza-bisaya',
    name: 'Barangay Nueva Esperanza Format (Bisaya Dialect)',
    barangay: 'Nueva Esperanza',
    documentType: 'Barangay Certification',
    documentTitle: 'BARANGAY CERTIFICATION',
    titleFont: 'serif_underline',
    language: 'bisaya',
    pageSize: 'A4',
    orientation: 'portrait',
    header: {
      countryText: 'Republic of the Philippines',
      provinceText: 'PROVINCE OF SOUTHERN LEYTE',
      municipalityText: 'Municipality of Hinunangan',
      barangayText: 'BARANGAY NUEVA ESPERANZA',
      officeTitle: 'OFFICE OF THE PUNONG BARANGAY',
      mottoOrSubtitle: 'o0o',
      borderStyle: 'single',
    },
    logos: [
      {
        id: 'logo-ne-1',
        type: 'barangay',
        position: 'left',
        barangayName: 'NUEVA ESPERANZA',
        widthPx: 75,
        heightPx: 75,
        order: 1,
        visible: true,
      },
    ],
    watermark: {
      enabled: true,
      type: 'municipality',
      opacity: 0.15,
      position: 'center',
      size: 'large',
    },
    bodyTemplate: `KINI NAGPAMATUOD NGA:

Ako si {{association_name}}, {{farmer_age_civil_status}} nagpuyo sa Bgy. {{barangay}}, Hinunangan, Southern Leyte, nag BALIGYA og ({{number_of_pigs}}) ka Baboy ngadto ni {{buyer_name}}, nga taga {{destination}}, sa kantidad nga ({{price_per_kilo}}).

Kini nga mga Baboy nag edad og {{swine_age}}, {{female_count}} ka Bajie og {{male_count}} ka Buok, og ang mga kulor niini, {{color_description}}, si {{association_name}}, ang legal nga tag-iya.

Gihimo ning {{date_issued}} dinhi sa Opisina sa Punong Barangay sa {{barangay}}, Hinunangan, So. Leyte.`,
    signatories: [
      {
        id: 'sig-ne-1',
        name: '{{buyer_name}}',
        position: 'Hing palit sa Baboy',
        showSignatureImage: false,
        order: 1,
        alignment: 'center',
        section: 'left',
      },
      {
        id: 'sig-ne-2',
        name: '{{association_name}}',
        position: 'Nagbaligya/Tag-iya sa Baboy',
        showSignatureImage: false,
        order: 2,
        alignment: 'center',
        section: 'right',
      },
      {
        id: 'sig-ne-3',
        name: 'HON. MARILYN C. CAGADO',
        position: 'Barangay Bio Officer',
        showSignatureImage: false,
        order: 3,
        alignment: 'center',
        section: 'noted_by',
        details: 'Noted by:',
      },
      {
        id: 'sig-ne-4',
        name: 'HON. ROMEO S. ROSELLO',
        position: 'Punong Barangay',
        showSignatureImage: false,
        order: 4,
        alignment: 'center',
        section: 'certified_by',
        details: 'Certified by:',
      },
    ],
    receipt: {
      showReceiptBox: true,
      formatStyle: 'standard',
      orNumber: '',
      amountPaid: '',
    },
    isActive: true,
    isDefaultPreset: true,
    createdAt: '2026-09-01T00:00:00.000Z',
    updatedAt: '2026-09-22T00:00:00.000Z',
  },
  {
    id: 'tpl-tuburan-transport',
    name: 'Barangay Tuburan Transport Certification (English)',
    barangay: 'Tuburan',
    documentType: 'Swine Transport Certification',
    documentTitle: 'BARANGAY CERTIFICATION',
    titleFont: 'serif_bold',
    language: 'english',
    pageSize: 'A4',
    orientation: 'portrait',
    header: {
      countryText: 'Republic of the Philippines',
      provinceText: 'PROVINCE OF SOUTHERN LEYTE',
      municipalityText: 'Municipality of Hinunangan',
      barangayText: 'BARANGAY TUBURAN',
      officeTitle: 'OFFICE OF THE PUNONG BARANGAY',
      borderStyle: 'green_line',
    },
    logos: [
      {
        id: 'logo-tub-1',
        type: 'barangay',
        position: 'left',
        barangayName: 'TUBURAN',
        widthPx: 75,
        heightPx: 75,
        order: 1,
        visible: true,
      },
      {
        id: 'logo-tub-2',
        type: 'municipality',
        position: 'right',
        widthPx: 75,
        heightPx: 75,
        order: 2,
        visible: true,
      },
    ],
    watermark: {
      enabled: false,
      type: 'municipality',
      opacity: 0.1,
      position: 'center',
      size: 'large',
    },
    bodyTemplate: `TO WHOM IT MAY CONCERN:

THIS IS TO CERTIFY that {{resident_name}} a bonafide resident of Barangay {{barangay}}, Hinunangan, Southern Leyte.

FURTHER CERTIFY that the above-named person Owned {{number_of_pigs}} Pigs and to be sold to {{buyer_name}}.

This certification is being issued to support for transporting this {{number_of_pigs}} pigs from Barangay {{barangay}}, Hinunangan Southern Leyte to {{destination}}.

Issued this {{date_issued}} .`,
    noteText: 'Note: This certification is not valid without official seal.',
    signatories: [
      {
        id: 'sig-tub-1',
        name: 'HON. EDGARDO L. BALEROS',
        position: 'Punong Brgy',
        showSignatureImage: false,
        order: 1,
        alignment: 'right',
        details: 'BY:',
      },
    ],
    receipt: {
      showReceiptBox: true,
      formatStyle: 'standard',
      orNumber: '',
      amountPaid: '',
    },
    isActive: true,
    isDefaultPreset: true,
    createdAt: '2026-09-01T00:00:00.000Z',
    updatedAt: '2026-09-22T00:00:00.000Z',
  },
  {
    id: 'tpl-da-gatepass',
    name: 'DA / MAO Veterinary Gate Pass & Biosecurity Clearance',
    barangay: 'All',
    documentType: 'Swine Transport Certification',
    documentTitle: 'BARANGAY LIVESTOCK BIOSECURITY CLEARANCE',
    titleFont: 'serif_bold',
    language: 'english',
    pageSize: 'A4',
    orientation: 'portrait',
    header: {
      countryText: 'Republic of the Philippines',
      provinceText: 'PROVINCE OF SOUTHERN LEYTE',
      municipalityText: 'Municipality of Hinunangan',
      barangayText: 'OFFICE OF THE MUNICIPAL AGRICULTURIST',
      officeTitle: 'LIVESTOCK INSPECTION & QUARANTINE DIVISION',
      contactEmail: 'agri.hinunangan@gmail.com',
      contactPhone: '(053) 578-2011',
      borderStyle: 'double',
    },
    logos: [
      {
        id: 'logo-da-1',
        type: 'da',
        position: 'left',
        widthPx: 72,
        heightPx: 72,
        order: 1,
        visible: true,
      },
      {
        id: 'logo-da-2',
        type: 'municipality',
        position: 'center',
        widthPx: 64,
        heightPx: 64,
        order: 2,
        visible: true,
      },
      {
        id: 'logo-da-3',
        type: 'bagong_pilipinas',
        position: 'right',
        widthPx: 64,
        heightPx: 64,
        order: 3,
        visible: true,
      },
    ],
    watermark: {
      enabled: true,
      type: 'da',
      opacity: 0.12,
      position: 'center',
      size: 'large',
    },
    bodyTemplate: `TO ALL CONCERNED QUARANTINE & CHECKPOINT OFFICERS:

THIS IS TO OFFICIALLY CERTIFY that the livestock holding belonging to {{resident_name}} of Barangay {{barangay}}, Hinunangan, Southern Leyte has been inspected by the Municipal Agriculture Office and verified to be compliant with national biosecurity standards, ASF-free zone clearances, and veterinary ante-mortem protocols.

Permission is hereby granted for the live dispatch and transport of {{number_of_pigs}} head(s) of swine to {{buyer_name}} destined for {{destination}}.

Issued this {{date_issued}} at Hinunangan, Southern Leyte, Philippines.`,
    signatories: [
      {
        id: 'sig-da-1',
        name: 'ENGR. ARNALDO M. VALDEZ',
        position: 'Municipal Agricultural Officer',
        showSignatureImage: false,
        order: 1,
        alignment: 'center',
        section: 'left',
      },
      {
        id: 'sig-da-2',
        name: 'HON. CIRILO B. MONTEJO',
        position: 'Municipal Mayor / Authorized Official',
        showSignatureImage: false,
        order: 2,
        alignment: 'center',
        section: 'right',
      },
    ],
    receipt: {
      showReceiptBox: true,
      formatStyle: 'standard',
      orNumber: '',
      amountPaid: '',
    },
    isActive: true,
    isDefaultPreset: true,
    createdAt: '2026-09-01T00:00:00.000Z',
    updatedAt: '2026-09-22T00:00:00.000Z',
  },
  {
    id: 'tpl-ownership-certification',
    name: 'Swine Ownership & Raiser Certification',
    barangay: 'All',
    documentType: 'Ownership Certification',
    documentTitle: 'CERTIFICATE OF SWINE OWNERSHIP',
    titleFont: 'serif_bold',
    language: 'english',
    pageSize: 'Letter',
    orientation: 'portrait',
    header: {
      countryText: 'Republic of the Philippines',
      provinceText: 'PROVINCE OF SOUTHERN LEYTE',
      municipalityText: 'Municipality of Hinunangan',
      barangayText: 'BARANGAY {{barangay}}',
      officeTitle: 'OFFICE OF THE PUNONG BARANGAY',
      borderStyle: 'single',
    },
    logos: [
      {
        id: 'logo-own-1',
        type: 'barangay',
        position: 'left',
        widthPx: 70,
        heightPx: 70,
        order: 1,
        visible: true,
      },
      {
        id: 'logo-own-2',
        type: 'municipality',
        position: 'right',
        widthPx: 70,
        heightPx: 70,
        order: 2,
        visible: true,
      },
    ],
    watermark: {
      enabled: true,
      type: 'municipality',
      opacity: 0.1,
      position: 'center',
      size: 'medium',
    },
    bodyTemplate: `TO WHOM IT MAY CONCERN:

THIS IS TO CERTIFY that {{resident_name}}, of legal age, Filipino, is a bonafide resident of Barangay {{barangay}}, Hinunangan, Southern Leyte.

THIS CERTIFIES FURTHER that the subject individual is the registered and lawful owner of {{number_of_pigs}} head(s) of {{animal_type}}, reared under compliant biosecurity standards within our barangay jurisdiction.

THIS CERTIFICATION is issued upon request of the interested party for {{purpose}}.

Issued this {{date_issued}} at Barangay {{barangay}}, Hinunangan, Southern Leyte.`,
    signatories: [
      {
        id: 'sig-own-1',
        name: 'HON. CIRILO B. MONTEJO',
        position: 'Punong Barangay',
        showSignatureImage: false,
        order: 1,
        alignment: 'right',
      },
    ],
    receipt: {
      showReceiptBox: true,
      formatStyle: 'standard',
      orNumber: '',
      amountPaid: '',
    },
    isActive: true,
    isDefaultPreset: true,
    createdAt: '2026-09-01T00:00:00.000Z',
    updatedAt: '2026-09-22T00:00:00.000Z',
  },
];

/**
 * Certificate of compliance with Municipal Ordinance No. 2025-59
 * (Piggery and Poultry Regulation Ordinance). Ships as a DRAFT: an administrator must
 * enter the signatories' names and approve it in the Template Editor before it can be issued.
 */
export const ORDINANCE_COMPLIANCE_CERTIFICATE_TEMPLATE: CertificateTemplate = {
  id: 'tpl-ordinance-compliance-mo-2025-59',
  name: 'Ordinance Compliance Certificate (MO 2025-59 Piggery Regulation)',
  barangay: 'All',
  documentType: 'Ordinance Compliance Certificate',
  documentTitle: 'CERTIFICATE OF ORDINANCE COMPLIANCE',
  description: 'Certifies that a swine raiser complies with Hinunangan Municipal Ordinance No. 2025-59 (Piggery and Poultry Regulation Ordinance).',
  titleFont: 'serif_bold',
  language: 'english',
  pageSize: 'A4',
  orientation: 'portrait',
  reviewStatus: 'draft',
  header: {
    countryText: 'Republic of the Philippines',
    provinceText: 'PROVINCE OF SOUTHERN LEYTE',
    municipalityText: 'Municipality of Hinunangan',
    barangayText: 'OFFICE OF THE MUNICIPAL AGRICULTURIST',
    officeTitle: 'MUNICIPAL LIVESTOCK TASK FORCE',
    borderStyle: 'double',
  },
  logos: [
    { id: 'logo-ord-1', type: 'municipality', position: 'left', widthPx: 72, heightPx: 72, order: 1, visible: true },
    { id: 'logo-ord-2', type: 'da', position: 'center', widthPx: 64, heightPx: 64, order: 2, visible: true },
    { id: 'logo-ord-3', type: 'bagong_pilipinas', position: 'right', widthPx: 64, heightPx: 64, order: 3, visible: true },
  ],
  watermark: { enabled: true, type: 'municipality', opacity: 0.1, position: 'center', size: 'large' },
  templateFields: [
    { key: 'farm_classification', label: 'Farm classification under Section 3 (e.g. Backyard Piggery)', required: true, defaultValue: 'Backyard Piggery' },
    { key: 'inspection_date', label: 'Date of inspection', required: true },
    { key: 'compliance_valid_until', label: 'Valid until', required: true },
  ],
  bodyTemplate: `TO WHOM IT MAY CONCERN:

THIS IS TO CERTIFY that {{resident_name}}, a resident of Barangay {{barangay}}, Hinunangan, Southern Leyte, operates a {{farm_classification}} with {{number_of_pigs}} registered head(s) of swine ({{swine_identification}}).

FURTHER CERTIFY that the said farm was inspected on {{inspection_date}} and found COMPLIANT with Municipal Ordinance No. 2025-59, the Piggery and Poultry Regulation Ordinance of the Municipality of Hinunangan, including its locational, sanitation, waste-management and biosecurity requirements.

This certification is issued upon the request of the above-named person for {{purpose}}, and is valid until {{compliance_valid_until}} unless sooner revoked for violation of the said Ordinance.

Issued this {{date_issued}} at Hinunangan, Southern Leyte, Philippines.`,
  noteText: 'Note: Not valid without the official dry seal. Any violation of MO 2025-59 after issuance renders this certificate void.',
  signatories: [
    { id: 'sig-ord-1', name: '', position: 'Municipal Agriculturist', showSignatureImage: false, showSignatureLine: true, order: 1, alignment: 'center', section: 'left', details: 'Inspected and verified by:' },
    { id: 'sig-ord-2', name: '', position: 'Municipal Mayor / Chairman, Municipal Livestock Task Force', showSignatureImage: false, showSignatureLine: true, order: 2, alignment: 'center', section: 'right', details: 'Approved by:' },
  ],
  receipt: { showReceiptBox: true, formatStyle: 'standard', orNumber: '', amountPaid: '' },
  isActive: true,
  isDefaultPreset: true,
  createdAt: '2026-12-15T00:00:00.000Z',
  updatedAt: '2026-12-15T00:00:00.000Z',
};

export const DOCUMENT_TYPE_OPTIONS = [
  'Barangay Certification',
  'Ownership Certification',
  'Swine Transport Certification',
  'Animal Sale Certification',
  'Ordinance Compliance Certificate',
  'Residency Certification',
  'Certificate of Indigency',
  'Business Certification',
  'Custom Certificate',
  'Other official barangay documents',
];

INITIAL_CERTIFICATE_TEMPLATES.push(ORDINANCE_COMPLIANCE_CERTIFICATE_TEMPLATE);

/**
 * Barangay formats transcribed from certifications issued in December 2026 (Canipaan,
 * Manalog, Pondol) and March 2026 (Manlico). Names of officials are as printed on those
 * documents; admins can update them in the Certificate Template Editor when officials change.
 */
const barangayHeader = (barangay: string) => ({
  countryText: 'Republic of the Philippines',
  provinceText: 'Province of Southern Leyte',
  municipalityText: 'Municipality of Hinunangan',
  barangayText: `BARANGAY ${barangay.toUpperCase()}`,
  officeTitle: 'OFFICE OF THE PUNONG BARANGAY',
  borderStyle: 'single' as const,
});
const ownerSignatory = (id: string, order: number, alignment: 'left' | 'right' = 'right') => ({
  id, name: '{{resident_name}}', position: 'Owner', showSignatureImage: false, showSignatureLine: true, order, alignment,
});
const standardReceipt = { showReceiptBox: true, formatStyle: 'standard' as const, orNumber: '', amountPaid: '' };
const created = '2026-12-17T00:00:00.000Z';

export const BARANGAY_SALE_TRANSPORT_TEMPLATES: CertificateTemplate[] = [
  {
    id: 'tpl-canipaan-sale',
    name: 'Barangay Canipaan Certification of Live Pig Sale',
    barangay: 'Canipaan',
    documentType: 'Animal Sale Certification',
    documentTitle: 'BARANGAY CERTIFICATION',
    description: 'Ownership, sale and transport of live pigs as issued by Barangay Canipaan.',
    titleFont: 'serif_bold',
    language: 'english',
    pageSize: 'A4',
    orientation: 'portrait',
    header: barangayHeader('Canipaan'),
    logos: [
      { id: 'logo-can-1', type: 'barangay', position: 'left', barangayName: 'CANIPAAN', widthPx: 75, heightPx: 75, order: 1, visible: true },
    ],
    watermark: { enabled: true, type: 'barangay', opacity: 0.1, position: 'center', size: 'large' },
    templateFields: [
      { key: 'resident_profile', label: 'Nationality, sex, age and civil status (e.g. Filipino, male, of legal age, single)', required: true, defaultValue: 'Filipino, of legal age' },
      { key: 'purok', label: 'Purok (e.g. Purok E)', required: true },
      { key: 'swine_class', label: 'Class of pigs (e.g. FATTENING)', required: true, defaultValue: 'FATTENING' },
      { key: 'ctc_number', label: 'Community Tax Certificate No.', required: false },
    ],
    bodyTemplate: `TO WHOM IT MAY CONCERN:

THIS IS TO CERTIFY that {{resident_name}}, {{resident_profile}}, is a bonafide resident of {{purok}}, Barangay {{barangay}}, Hinunangan, Southern Leyte.

THIS CERTIFIES FURTHER that the above-named person is the owner of {{number_of_pigs_words}} ({{number_of_pigs}}) LIVE PIG ({{swine_class}}), which were sold to {{buyer_name}} at a price of {{price_per_kilo}} per kilo and are currently being transported to {{destination}}.

THIS CERTIFICATION is being issued upon request of the herein interested person for whatever legal purpose this may serve.

DONE and ISSUED this {{date_issued_long}} at Barangay {{barangay}}, Hinunangan, Southern Leyte.

Comm. Tax Cert. No.: {{ctc_number}}`,
    signatories: [
      { id: 'sig-can-1', name: 'HON. FELMAR G. SISICAN', position: 'Punong Barangay', showSignatureImage: false, showSignatureLine: true, order: 1, alignment: 'right', section: 'right' },
      { id: 'sig-can-2', name: 'HON. DEXTER C. BUTA, SR.', position: 'Committee on Agriculture', showSignatureImage: false, showSignatureLine: true, order: 2, alignment: 'left', section: 'left' },
      ownerSignatory('sig-can-3', 3),
    ],
    receipt: standardReceipt,
    isActive: true,
    isDefaultPreset: true,
    createdAt: created,
    updatedAt: created,
  },
  {
    id: 'tpl-manalog-sale',
    name: 'Barangay Manalog Certification of Hog Sale and Transport',
    barangay: 'Manalog',
    documentType: 'Animal Sale Certification',
    documentTitle: 'BARANGAY CERTIFICATION',
    description: 'Hog raising, sale and transport certification as issued by Barangay Manalog.',
    titleFont: 'serif_underline',
    language: 'english',
    pageSize: 'A4',
    orientation: 'portrait',
    header: barangayHeader('Manalog'),
    logos: [
      { id: 'logo-man-1', type: 'barangay', position: 'left', barangayName: 'MANALOG', widthPx: 75, heightPx: 75, order: 1, visible: true },
      { id: 'logo-man-2', type: 'bagong_pilipinas', position: 'right', widthPx: 70, heightPx: 70, order: 2, visible: true },
    ],
    watermark: { enabled: true, type: 'barangay', opacity: 0.1, position: 'center', size: 'large' },
    templateFields: [
      { key: 'resident_profile', label: 'Age, civil status and citizenship (e.g. of legal age, married, Filipino citizen)', required: true, defaultValue: 'of legal age, Filipino citizen' },
      { key: 'purok', label: 'Purok (e.g. Purok 2)', required: true },
    ],
    bodyTemplate: `TO WHOM IT MAY CONCERN:

This is to CERTIFY that {{resident_name}}, {{resident_profile}}, is a resident of {{purok}}, Barangay {{barangay}}, Hinunangan, Southern Leyte.

This FURTHER CERTIFIES that the aforementioned is engaged in hog raising/fattening of hogs as an alternative source of income located in the same address.

This CERTIFIES FINALLY that {{buyer_name}}, a resident of {{buyer_address}}, bought {{number_of_pigs}} head(s) fattening from the above-mentioned person, and is planning to transport them to {{destination}}.

This certification is issued upon the request of the herein interested party for transport purposes or any legal purposes this may serve best.

Given and issued this {{date_issued_long}} at Barangay {{barangay}}, Hinunangan, Southern Leyte.`,
    noteText: 'Not Valid Without Official Seal',
    signatories: [
      { id: 'sig-man-1', name: 'HON. MARK NIÑO T. MARIANO', position: 'Punong Barangay', showSignatureImage: false, showSignatureLine: true, order: 1, alignment: 'right', section: 'right' },
      { id: 'sig-man-2', name: 'DANILO P. DATOY', position: 'Comm. On Agriculture', showSignatureImage: false, showSignatureLine: true, order: 2, alignment: 'left', section: 'left' },
    ],
    receipt: standardReceipt,
    isActive: true,
    isDefaultPreset: true,
    createdAt: created,
    updatedAt: created,
  },
  {
    id: 'tpl-manlico-transport',
    name: 'Barangay Manlico Certification for Transport of Purchased Swine',
    barangay: 'Manlico',
    documentType: 'Swine Transport Certification',
    documentTitle: 'CERTIFICATION',
    description: "Issued to the buyer to transport swine purchased from a Manlico raiser, with the barangay's no-ASF-symptoms statement.",
    titleFont: 'serif_bold',
    language: 'english',
    pageSize: 'A4',
    orientation: 'portrait',
    header: barangayHeader('Manlico'),
    logos: [
      { id: 'logo-mlc-1', type: 'barangay', position: 'left', barangayName: 'MANLICO', widthPx: 70, heightPx: 70, order: 1, visible: true },
      { id: 'logo-mlc-2', type: 'municipality', position: 'center', widthPx: 70, heightPx: 70, order: 2, visible: true },
      { id: 'logo-mlc-3', type: 'bagong_pilipinas', position: 'right', widthPx: 70, heightPx: 70, order: 3, visible: true },
    ],
    watermark: { enabled: false, type: 'barangay', opacity: 0.1, position: 'center', size: 'large' },
    bodyTemplate: `TO WHOM IT MAY CONCERN:

THIS IS TO CERTIFY that {{buyer_name}}, legal age with resident address at {{buyer_address}}.

This is to certify further that the subject person would like to travel with his/her {{number_of_pigs}} heads purchased swine owned by {{resident_name}} from Bgy. {{barangay}}, Hinunangan, So. Leyte to {{destination}} and the undersigned has no comment on it.

This is to Certify Further that the swine purchased has no symptoms of African Swine Fever (ASF).

This Certification is being issued upon the request of the above-named person to support to transport the said purchased Swine.

Done this {{date_issued_long}} at the Barangay {{barangay}}, Hinunangan, Southern Leyte, Philippines.`,
    noteText: 'BARANGAY MANLICO, HINUNANGAN, SOUTHERN LEYTE • blgumanlico.hinunangan17@gmail.com',
    signatories: [
      { id: 'sig-mlc-1', name: 'HON. AMELITO J. BORLAZA', position: 'Punong Barangay', showSignatureImage: false, showSignatureLine: true, order: 1, alignment: 'right', section: 'right' },
      { id: 'sig-mlc-2', name: 'HON. FLORA VILLA B. CAPAPAS', position: 'BBO SL-HM-BB-091', showSignatureImage: false, showSignatureLine: true, order: 2, alignment: 'right', section: 'right', details: 'By:' },
    ],
    receipt: standardReceipt,
    isActive: true,
    isDefaultPreset: true,
    createdAt: created,
    updatedAt: created,
  },
  {
    id: 'tpl-pondol-sale',
    name: 'Barangay Pondol Certification of Live Pig Sale (ASF-free)',
    barangay: 'Pondol',
    documentType: 'Animal Sale Certification',
    documentTitle: 'CERTIFICATION',
    description: 'Sale of live pigs with price, total weight and the barangay ASF-free statement, as issued by Barangay Pondol.',
    titleFont: 'gothic',
    language: 'english',
    pageSize: 'A4',
    orientation: 'portrait',
    header: barangayHeader('Pondol'),
    logos: [
      { id: 'logo-pon-1', type: 'barangay', position: 'left', barangayName: 'PONDOL', widthPx: 70, heightPx: 70, order: 1, visible: true },
      { id: 'logo-pon-2', type: 'bagong_pilipinas', position: 'right', widthPx: 70, heightPx: 70, order: 2, visible: true },
    ],
    watermark: { enabled: false, type: 'barangay', opacity: 0.1, position: 'center', size: 'large' },
    templateFields: [
      { key: 'purok', label: 'Purok (e.g. Purok Nangka)', required: true },
      { key: 'swine_class', label: 'Class of pigs (e.g. fattening)', required: true, defaultValue: 'fattening' },
      { key: 'total_kgs', label: 'Total weight sold (kg)', required: true },
    ],
    bodyTemplate: `TO WHOM IT MAY CONCERN:

THIS IS TO CERTIFY that {{resident_name}}, of legal age, is a resident of {{purok}}, Barangay {{barangay}}, Hinunangan, Southern Leyte.

THIS CERTIFIES FURTHER that the above-named person is the owner of {{number_of_pigs_words}} ({{number_of_pigs}}) live pig ({{swine_class}}) which are sold to {{buyer_name}} of {{buyer_address}} and that Barangay {{barangay}} is free of African Swine Fever and therefore the {{number_of_pigs_words}} ({{number_of_pigs}}) heads of live pigs ({{swine_class}}) are free from African Swine Fever.

OWNER: {{resident_name}} | NO. OF HEADS: {{number_of_pigs}} | PRICE PER KILO: {{price_per_kilo}} | TOTAL KGS.: {{total_kgs}} | TOTAL PRICE: {{total_price}}

THIS CERTIFICATION is issued upon request of the herein interested party for traveling to {{destination}} and for whatever legal intent and purpose this may serve.

ISSUED this {{date_issued_long}} at {{barangay}}, Hinunangan, Southern Leyte, Philippines.`,
    signatories: [
      ownerSignatory('sig-pon-1', 1, 'left'),
      { id: 'sig-pon-2', name: '{{buyer_name}}', position: 'Buyer', showSignatureImage: false, showSignatureLine: true, order: 2, alignment: 'right' },
      { id: 'sig-pon-3', name: 'HON. ANNABELLE L. BAYANO', position: 'Kagawad/Comm. On Agriculture', showSignatureImage: false, showSignatureLine: true, order: 3, alignment: 'left', section: 'left' },
      { id: 'sig-pon-4', name: 'HON. GREGY L. FIEL', position: 'Punong Barangay', showSignatureImage: false, showSignatureLine: true, order: 4, alignment: 'right', section: 'certified_by' },
    ],
    receipt: standardReceipt,
    isActive: true,
    isDefaultPreset: true,
    createdAt: created,
    updatedAt: created,
  },
];

INITIAL_CERTIFICATE_TEMPLATES.push(...BARANGAY_SALE_TRANSPORT_TEMPLATES);
