import { logExportEvent } from '../../services/activityLogApi';
import { PrintLogoRow, PrintLogoSlot } from '../common/PrintLogos';
import { PrintLogoManager } from '../common/PrintLogoManager';
import { ReportWorkspace } from '../reports/ReportWorkspace';
import { usePrintLogos } from '../../hooks/usePrintLogos';
import { orderedEnabledLogos } from '../../utils/printLogos';
import type { ReportColumnDef, ReportRow } from '../../utils/reportDraft';
import {usePagePreference,text,dateFilter,choice} from '../../hooks/usePagePreference';
import { groupMasterlistRows } from '../../utils/masterlistGrouping';
import { LocalizedFeedback } from '../../i18n/LocalizedFeedback';
import { InterfaceText, translateInterfaceText } from '../../i18n/interfaceText';
import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import {
  Printer,
  FileText,
  FileSpreadsheet,
  Edit3,
  RefreshCw,
  Columns as ColumnsIcon,
  Globe,
  CheckCircle2,
  ChevronDown,
  X,
  ShieldCheck,
  Layers,
  Search,
  Sliders,
  Plus,
  Trash2,
  Eye,
  Award,
  BookOpen,
  Send,
  FileCheck,
  Sparkles,
  Download,
  ShieldAlert,
  Lock,
  Image as ImageIcon,
} from 'lucide-react';
import {
  SwineRecord,
  UserAccount,
  IssuedCertificate,
  CertificateTypeDefinition,
  CertificateTemplate,
  Barangay,
} from '../../types';
import { certificatesApi, moduleDataApi } from '../../services/api';
import { HINUNANGAN_BARANGAYS } from '../../data/barangays';
import {
  SealBagongPilipinas,
  SealDA,
  SealMunicipality,
} from '../common/OfficialSeals';
import {
  BarangayCertificateView,
  CertificateData,
} from './BarangayCertificateView';
import {
  CertificateLogoSettings,
} from './CertificateLogoCustomizer';
import { CreateCertificateModal } from './CreateCertificateModal';
import { CertificateTemplateEditor } from './CertificateTemplateEditor';
import { TransmittalLetterManager } from './TransmittalLetterManager';
import { calculateSwineAge, formatDobDisplay } from '../../utils/swineRegistryLogic';
import { downloadElementAsPdf } from '../../utils/pdfUtils';
import { printDocument } from '../../utils/printUtils';
import { downloadCsv } from '../../utils/exportEncoding';
import { DocumentExportBar } from './DocumentExportBar';
import { filterCertificateTemplates, isTemplateForBarangay, pickCertificateTemplate } from '../../utils/certificateTemplateFilters';
import { adaptTemplatesToBarangay, adaptTemplateToBarangay, missingBarangayDetails, templateForEditing } from '../../utils/certificateTemplateReuse';
import { useCertificateTemplateSync } from '../../hooks/useCertificateTemplateSync';
import { InfoHint } from '../common/InfoHint';

interface CertificateManagerProps {
  swineList: SwineRecord[];
  barangays: Barangay[];
  currentUser: UserAccount | null;
  selectedSwineInitial?: SwineRecord | null;
}

// Built-in Standard Individual Certificate Formats
const STANDARD_CERTIFICATE_TYPES: CertificateTypeDefinition[] = [
  {
    id: 'barangay-certification',
    name: 'Barangay Certification (Market Sale / Transfer)',
    title: 'BARANGAY CERTIFICATION',
    formatType: 'barangay_cert',
    letterBody: `TO WHOM IT MAY CONCERN:

This is to certify that {farmerName} is a bonafide resident of Barangay {barangay}, Hinunangan, Southern Leyte.

This certifies further that {farmerName} owned {numberOfHeads} heads of pigs sold to {buyerName} of {destination}.

This certification is being issued upon the request of the named person for whatever legal purpose it may serve best.

Issued this {issueDate} at Barangay {barangay}, Hinunangan, Southern Leyte, Philippines.`,
    termsAndConditions: [
      'This Barangay Certification serves as proof of origin, ownership, and clearance for livestock sale and transit.',
      'The livestock originates from a registered ASF-Free (Green Zone) holding with zero clinical fever symptoms.',
      'Official Receipt (O.R.) payment is recorded under Barangay Regulatory Fees Ordinance.',
      'Subject to presentation at the Municipal Agriculture Office and Animal Quarantine Checkpoints.',
    ],
    signatories: [
      { id: 'sig-1', name: 'HON. VICENTE T. MADRONERO JR.', title: 'Punong Barangay', office: 'Office of the Punong Barangay', order: 1 },
      { id: 'sig-2', name: 'RANDY N. BURLAZA, BBO', title: 'Barangay Biosecurity Officer', office: 'Committee on Agriculture', order: 2 },
      { id: 'sig-3', name: '{farmerName}', title: 'FARMER/OWNER', office: 'Conforme', order: 3 },
    ],
  },
  {
    id: 'biosecurity-transit',
    name: 'Livestock Biosecurity Clearance & Transit Permit',
    title: 'OFFICIAL BARANGAY LIVESTOCK BIOSECURITY CLEARANCE & TRANSFER PERMIT',
    formatType: 'biosecurity',
    letterBody: `THIS IS TO CERTIFY that the swine described herein has undergone comprehensive biosecurity inspection and is officially cleared for live animal transit, transfer, and commercial trade in accordance with Municipal Agriculture ordinances and African Swine Fever (ASF) biosecurity protocols.

The registered farm lot has been inspected and certified as ASF-Free (Green Zone Status), with zero history of clinical febrile outbreaks, zero swill feeding practices, and standard perimeter disinfection setbacks verified.`,
    termsAndConditions: [
      'This clearance is strictly valid for seventy-two (72) hours from official timestamp of issuance.',
      'Transport vehicle must be sanitized and disinfected before loading livestock at the municipal checkpoint.',
      'Any unauthorized route deviation or offloading in uncertified red/pink buffer zones revokes this permit immediately.',
      'Carrier must present this physical or digital QR certificate at all designated DA quarantine checkpoints.',
    ],
    signatories: [
      { id: 'sig-1', name: 'HON. CIRILO B. MONTEJO', title: 'Punong Barangay / Council Chair', office: 'Barangay Local Government Unit', order: 1 },
      { id: 'sig-2', name: 'ENGR. ARNALDO M. VALDEZ', title: 'Municipal Agricultural Officer', office: 'Office of the Municipal Agriculturist', order: 2 },
      { id: 'sig-3', name: 'DR. MARICEL P. TANYAG', title: 'Veterinary Biosecurity Inspector', office: 'Municipal Agriculture & Veterinary Services', order: 3 },
    ],
  },
  {
    id: 'vhc-clinical',
    name: 'Veterinary Health Certificate (VHC)',
    title: 'VETERINARY HEALTH CERTIFICATE (VHC) FOR SWINE TRANSIT & INSPECTION',
    formatType: 'health',
    letterBody: `THIS IS TO CERTIFY that I have personally conducted a comprehensive ante-mortem veterinary clinical examination on the live swine identified by the Ear Tag registered below.

Upon rigorous physical examination, the animal exhibited normal physiological parameters (rectal temperature within 38.5°C–39.5°C), normal mucosal membranes, clear ocular/nasal passages, absence of cutaneous hemorrhages or cyanosis, and exhibited zero clinical signs compatible with African Swine Fever (ASF), Hog Cholera, or other contagious viral diseases.`,
    termsAndConditions: [
      'Clinical certification is valid for 72 hours from the completion of ante-mortem physical examination.',
      'The livestock originates from a non-quarantined herd with verified vaccination and biosecurity audit records.',
      'Must be accompanied by the designated driver and carrier vehicle listed in the livestock manifest.',
    ],
    signatories: [
      { id: 'sig-1', name: 'DR. MARICEL P. TANYAG, DVM', title: 'Municipal Veterinary Officer', office: 'Provincial Veterinary Field Unit • Southern Leyte', order: 1 },
      { id: 'sig-2', name: 'ENGR. ARNALDO M. VALDEZ', title: 'Municipal Agricultural Officer (MAO)', office: 'Office of the Municipal Agriculturist - Hinunangan', order: 2 },
    ],
  },
  {
    id: 'slaughter-pass',
    name: 'Municipal Slaughter & Movement Permit',
    title: 'MUNICIPAL SLAUGHTER & LIVESTOCK DISPATCH PERMIT',
    formatType: 'slaughter',
    letterBody: `PERMISSION IS HEREBY GRANTED to transport, transfer, and deliver the live market swine detailed hereunder to the designated Municipal Slaughterhouse or accredited meat processing facility.

Ante-mortem clearance has been established, fees have been recorded, and the carcass is cleared for regulated processing in strict adherence to National Meat Inspection Service (NMIS) standards.`,
    termsAndConditions: [
      'Permit valid strictly for direct transit to the accredited slaughter facility specified herein.',
      'Slaughter without ante-mortem inspection tag constitutes a violation of Municipal Health Ordinance.',
      'Valid for 48 hours from dispatch schedule.',
    ],
    signatories: [
      { id: 'sig-1', name: 'ENGR. ARNALDO M. VALDEZ', title: 'Municipal Agricultural Officer', office: 'Office of the Municipal Agriculturist', order: 1 },
      { id: 'sig-2', name: 'ROBERTO L. TAN', title: 'Meat Inspection Officer / Abattoir Supervisor', office: 'Municipal Slaughterhouse Division', order: 2 },
    ],
  },
];

const DEFAULT_CERTIFICATE_LOGO_SETTINGS: CertificateLogoSettings = {
  leftLogoType: 'barangay',
  leftBarangayName: 'NAVA',
  centerLogoType: 'municipality',
  rightLogoType: 'bagong_pilipinas',
  showWatermark: true,
  watermarkType: 'municipality',
  watermarkOpacity: 0.12,
  barangayEmail: 'nava.hinunangan20@gmail.com',
  barangayPhone: '09763070221',
  headerMotto: '',
};

// Helper to parse Full Name into Family Name, Given Name, Middle Name
function parseFullName(fullName: string): { familyName: string; givenName: string; middleName: string } {
  if (!fullName || !fullName.trim()) {
    return { familyName: '', givenName: '', middleName: '' };
  }
  const clean = fullName.trim();
  if (clean.includes(',')) {
    const [last, rest] = clean.split(',').map(s => s.trim());
    const restParts = (rest || '').split(' ').filter(Boolean);
    const middle = restParts.length > 1 ? restParts.pop() || '' : '';
    const given = restParts.join(' ') || (rest || '');
    return {
      familyName: last.toUpperCase(),
      givenName: given.toUpperCase(),
      middleName: (middle || '-').toUpperCase(),
    };
  }

  const parts = clean.split(' ').filter(Boolean);
  if (parts.length === 1) {
    return { familyName: parts[0].toUpperCase(), givenName: parts[0].toUpperCase(), middleName: '-' };
  }
  if (parts.length === 2) {
    return { familyName: parts[1].toUpperCase(), givenName: parts[0].toUpperCase(), middleName: '-' };
  }
  const family = parts.pop() || '';
  const middle = parts.length > 1 ? parts.pop() || '' : '';
  const given = parts.join(' ');
  return {
    familyName: family.toUpperCase(),
    givenName: given.toUpperCase(),
    middleName: (middle || '-').toUpperCase(),
  };
}


function getFarmerBirthday(swine: SwineRecord): string {
  const savedBirthday = swine.customFields?.farmerBirthDate || swine.customFields?.farmer_birth_date;
  return typeof savedBirthday === 'string' && savedBirthday ? formatDobDisplay(savedBirthday) : '—';
}

function toCsvCell(value: unknown): string {
  return `"${String(value ?? '').replace(/"/g, '""')}"`;
}

export type DocumentType =
  | 'barangay_certification'
  | 'issued_archive'
  | 'official_reports'
  | 'masterlist'
  | 'transmittal'
  | 'directory'
  | 'biosecurity_report'
  | 'complete_package';

export type PaperSize = 'folio' | 'letter' | 'a4' | 'legal';
export type Orientation = 'landscape' | 'portrait';
export type MarginsSetting = 'normal' | 'compact' | 'wide';
export type DensitySetting = 'compact' | 'standard' | 'spacious';

/** Cropping seasons around today (Dry: Jan–May, Wet: Jun–Dec), newest first; `current` is today's. */
export function masterlistSeasonOptions(today: Date) {
  const year = today.getFullYear();
  const label = (wet: boolean, y: number) => wet ? `Wet Season (WS) ${y} (June – Dec)` : `Dry Season (DS) ${y} (Jan – May)`;
  const all = [label(false, year + 1), label(true, year), label(false, year), label(true, year - 1), label(false, year - 1)];
  return { all, current: label(today.getMonth() >= 5, year) };
}


interface ColumnConfig {
  key: string;
  label: string;
  visible: boolean;
}

/** Opens the certificate editor as a pop-up over the page (no scrolling down to find it). */
const CertificateEditorDialog: React.FC<{ onClose: () => void; children: React.ReactNode }> = ({ onClose, children }) => {
  // The editor keeps its own Close button; Escape is not used so unsaved edits are never lost by accident.
  void onClose;
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; };
  }, []);
  return (
    <div className="certificate-editor-dialog fixed inset-0 z-[60] flex items-stretch justify-center bg-black/60 p-2 backdrop-blur-xs sm:p-4" role="dialog" aria-modal="true" aria-label="Edit certificate template">
      <div className="h-full w-full max-w-[1600px]">{children}</div>
    </div>
  );
};

/** Certificate form values taken from a swine record and its farmer (no certificate number yet). */
export function buildCertificateDraftFromSwine(swine: SwineRecord): Record<string, unknown> {
  const age = calculateSwineAge(swine.birthDate || swine.dateOfBirth || swine.date_of_birth || swine.dob);
  const custom = (swine.customFields || {}) as Record<string, unknown>;
  const colour = [custom.color, custom.colour, custom.Color].find(value => typeof value === 'string' && value.trim()) as string | undefined;
  return {
    barangay: swine.barangay,
    farmerBarangay: swine.barangay,
    farmerName: swine.farmerName,
    farmerId: swine.farmerId,
    farmerAddress: swine.farmerAddress || '',
    swineIds: [swine.id],
    swineAge: age.hasDob ? age.display : '',
    femaleCount: swine.gender === 'female' ? 1 : 0,
    maleCount: swine.gender === 'male' || swine.gender === 'castrated' ? 1 : 0,
    colorDescription: colour || swine.breed || '',
    issueDate: new Date().toISOString().substring(0, 10),
  };
}

export const CertificateManager: React.FC<CertificateManagerProps> = ({
  swineList,
  barangays,
  currentUser,
  selectedSwineInitial,
}) => {
  const isUserAdmin = currentUser?.role === 'admin' || currentUser?.role === 'super_admin';
  const canManageTemplates = isUserAdmin;
  const userAssignedBarangay = currentUser?.assignedBarangay || '';
  // A focal person edits certificates and logos of their own barangay (the server enforces it).
  const canEditTemplates = isUserAdmin || (currentUser?.role === 'focal' && Boolean(userAssignedBarangay));
  const userBarangayId = currentUser?.barangay_id || '';

  const preferenceOwner=`${currentUser?.id||'guest'}:${currentUser?.role||''}:${userAssignedBarangay}`;
  // Main Report & Document Type Selection (Default to Barangay Certification)
  const [documentType, setDocumentType] = usePagePreference<DocumentType>(preferenceOwner,'certificates','documentType','barangay_certification',choice(['barangay_certification','issued_archive','official_reports','masterlist','transmittal','directory','biosecurity_report','complete_package'] as const));

  // Filter Bar Controls
  const [selectedBarangayScope,setSelectedBarangayScope]=usePagePreference(preferenceOwner,'certificates','selectedBarangayScope',!isUserAdmin&&userAssignedBarangay?userAssignedBarangay:'all',value=>!isUserAdmin&&userAssignedBarangay?userAssignedBarangay:text(value));

  // Security Access Denied Modal State
  const [accessDeniedMessage, setAccessDeniedMessage] = useState<string | null>(null);

  // Official Certificate Report Generator States
  const [reportBarangayFilter,setReportBarangayFilter]=usePagePreference(preferenceOwner,'certificates','reportBarangayFilter',!isUserAdmin&&userAssignedBarangay?userAssignedBarangay:'all',value=>!isUserAdmin&&userAssignedBarangay?userAssignedBarangay:text(value));
  const [reportCertTypeFilter, setReportCertTypeFilter] = usePagePreference(preferenceOwner,'certificates','reportCertTypeFilter','all',text);
  const [reportDateFrom, setReportDateFrom] = usePagePreference(preferenceOwner,'certificates','reportDateFrom',`${new Date().getFullYear()}-01-01`,dateFilter);
  const [reportDateTo, setReportDateTo] = usePagePreference(preferenceOwner,'certificates','reportDateTo',new Date().toISOString().substring(0, 10),dateFilter);
  const croppingSeasonOptions = useMemo(() => masterlistSeasonOptions(new Date()), []);
  const [croppingSeason, setCroppingSeason] = usePagePreference(preferenceOwner,'certificates','croppingSeason',croppingSeasonOptions.current,choice(croppingSeasonOptions.all));

  // Masterlist Column Visibility Controls
  // Signatory & Official Customization Modal State
  const [isSignatoryModalOpen, setIsSignatoryModalOpen] = useState(false);
  const [preparedByName, setPreparedByName] = useState('ROB PETER E. MADAJE');
  const [preparedByTitle, setPreparedByTitle] = useState('Field Inspector / BBO');
  const [verifiedByName, setVerifiedByName] = useState('ENGR. ARNALDO M. VALDEZ');
  const [verifiedByTitle, setVerifiedByTitle] = useState('Municipal Agricultural Officer');
  const [approvedByName, setApprovedByName] = useState('HON. VICENTE T. MADRONERO JR.');
  const [approvedByTitle, setApprovedByTitle] = useState('Municipal Mayor');

  // Transmittal Memorandum Custom Fields
  const [transmittalRefNo, setTransmittalRefNo] = useState('DA-MAO-HN-2026-TR-0982');
  const [transmittalRecipient, setTransmittalRecipient] = useState(
    'DR. ILUMINADO C. TANYAG, DVM\nProvincial Veterinary Officer\nProvincial Veterinary Office, Maasin City, Southern Leyte'
  );
  const [transmittalSubject, setTransmittalSubject] = useState(
    'TRANSMITTAL OF OFFICIAL REGISTERED SWINE RAISERS MASTERLIST & GIS BIOSECURITY AUDIT REPORT (CY 2026)'
  );

  // Logo & Seal Customizer Modal State
  const [logoSettings, setLogoSettings] = useState<CertificateLogoSettings>(DEFAULT_CERTIFICATE_LOGO_SETTINGS);

  // Dynamic Certificate Templates State
  const [templates, setTemplates] = useState<CertificateTemplate[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('tpl-nava-official');
  const [archivedTemplateOverride, setArchivedTemplateOverride] = useState<CertificateTemplate | null>(null);
  const [isLoadingTemplates, setIsLoadingTemplates] = useState(true);
  const [templateLoadError, setTemplateLoadError] = useState<string | null>(null);
  const templateLoadSequence = useRef(0);
  // Barangay whose own template is preferred when the list loads (e.g. the chosen swine's barangay).
  const preferredBarangay = useRef(selectedSwineInitial?.barangay || '');
  const loadTemplates = useCallback(async () => {
    const sequence = ++templateLoadSequence.current;
    setIsLoadingTemplates(true);
    try {
      const savedTemplates = await moduleDataApi.get<CertificateTemplate[]>('certificate_templates');
      if (sequence !== templateLoadSequence.current) return;
      setTemplates(savedTemplates);
      setTemplateLoadError(null);
      setSelectedTemplateId(current => savedTemplates.some(template => template.id === current)
        ? current
        : (preferredBarangay.current && pickCertificateTemplate(savedTemplates, preferredBarangay.current)?.id)
          || savedTemplates[0]?.id || '');
    } catch (error) {
      if (sequence === templateLoadSequence.current) {
        console.error('Unable to load report templates from database:', error);
        setTemplateLoadError(error instanceof Error ? error.message : 'Unable to load templates from the database.');
      }
    } finally {
      if (sequence === templateLoadSequence.current) setIsLoadingTemplates(false);
    }
  }, [currentUser?.id]);
  const [isTemplateEditorOpen, setIsTemplateEditorOpen] = useState(false);
  const [isPrintLogoManagerOpen, setIsPrintLogoManagerOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<CertificateTemplate | undefined>(undefined);
  const [latestSavedTemplate, setLatestSavedTemplate] = useState<CertificateTemplate | null>(null);

  // The open editor keeps the templates in sync itself; avoid a second subscription and poll.
  useCertificateTemplateSync(loadTemplates, Boolean(currentUser?.id) && !isTemplateEditorOpen);

  // Template Search & Filters in Manager
  const [tplSearchQuery, setTplSearchQuery] = useState('');
  const [tplBarangayFilter, setTplBarangayFilter] = useState('all');
  const [tplDocTypeFilter, setTplDocTypeFilter] = useState('all');
  const [tplLanguageFilter, setTplLanguageFilter] = useState('all');

  // Every template serves every barangay: the chosen barangay (always their own, for focal users)
  // decides whose name, seal and officials the certificates show.
  const templateBarangay = !isUserAdmin && userAssignedBarangay
    ? userAssignedBarangay
    : tplBarangayFilter === 'all' ? '' : tplBarangayFilter;
  const scopedTemplates = useMemo(
    () => adaptTemplatesToBarangay(templates, templateBarangay),
    [templates, templateBarangay],
  );

  const filteredTemplates = useMemo(() => {
    return filterCertificateTemplates(scopedTemplates, {
      search: tplSearchQuery,
      barangay: '',
      documentType: tplDocTypeFilter === 'all' ? '' : tplDocTypeFilter,
      language: tplLanguageFilter === 'all' ? '' : tplLanguageFilter,
    });
  }, [scopedTemplates, tplSearchQuery, tplDocTypeFilter, tplLanguageFilter]);

  const templateOptions = useMemo(() => {
    if (filteredTemplates.some(template => template.id === selectedTemplateId)) {
      return filteredTemplates;
    }
    const selectedTemplate = scopedTemplates.find(template => template.id === selectedTemplateId);
    return selectedTemplate ? [selectedTemplate, ...filteredTemplates] : filteredTemplates;
  }, [filteredTemplates, selectedTemplateId, scopedTemplates]);

  // The saved template, as edited in the template editor. The preview uses previewTemplate below.
  const activeTemplate = useMemo(() => {
    if (archivedTemplateOverride?.id === selectedTemplateId) return archivedTemplateOverride;
    return templates.find(t => t.id === selectedTemplateId);
  }, [archivedTemplateOverride, templates, selectedTemplateId]);
  const canManageActiveTemplate = Boolean(activeTemplate && canEditTemplates);

  useEffect(() => {
    setLogoSettings(activeTemplate?.logoSettings || DEFAULT_CERTIFICATE_LOGO_SETTINGS);
  }, [activeTemplate?.id, activeTemplate?.updatedAt, activeTemplate?.logoSettings]);

  // Create Certificate Modal State
  const [isCreateCertModalOpen, setIsCreateCertModalOpen] = useState(false);
  const [certificateToEdit, setCertificateToEdit] = useState<IssuedCertificate | null>(null);
  // New certificate prefilled from a swine record (Swine Records → Actions → Generate Certificate).
  const [certificateDraftFromRecord, setCertificateDraftFromRecord] = useState<Record<string, unknown> | null>(null);

  const handleEditCertificate = (cert: IssuedCertificate) => {
    setCertificateToEdit(cert);
    setIsCreateCertModalOpen(true);
  };

  // Empty preview data avoids presenting example values as an official certificate.
  const [activeCertData, setActiveCertData] = useState<CertificateData>({
    templateStyle: 'nava',
    barangay: selectedSwineInitial?.barangay || '',
    farmerName: selectedSwineInitial?.farmerName || '',
    buyerName: '',
    destination: '',
    numberOfHeads: 0,
    orNumber: '',
    amountPaid: '',
    issueDate: new Date().toISOString().substring(0, 10),
    issuedAt: '',
    punongBarangay: '',
    bboName: '',
  });

  // An issued certificate keeps its barangay; otherwise the chosen barangay, then the farmer's or template's.
  const savedScope = activeTemplate && !isTemplateForBarangay(activeTemplate, '') ? activeTemplate.barangay : '';
  const previewBarangay = (activeCertData.certificateNo ? activeCertData.barangay : templateBarangay || activeCertData.barangay) || savedScope;
  const previewTemplate = useMemo(() => {
    if (!activeTemplate || archivedTemplateOverride?.id === activeTemplate.id) return activeTemplate;
    return adaptTemplateToBarangay(activeTemplate, previewBarangay, templates);
  }, [activeTemplate, archivedTemplateOverride, previewBarangay, templates]);
  const missingDetails = previewTemplate && previewBarangay && !activeCertData.certificateNo ? missingBarangayDetails(previewTemplate) : [];

  // Edits what the preview shows: the barangay's own template, or a new copy of this one for it.
  const openTemplateEditor = () => {
    const saved = templates.find(template => template.id === selectedTemplateId) || activeTemplate;
    if (!saved) return;
    setEditingTemplate(templateForEditing(saved, previewBarangay, templates, {
      isAdmin: isUserAdmin,
      id: `tpl-custom-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    }));
    setIsTemplateEditorOpen(true);
  };

  // The barangay filter decides which barangay the certificate is for.
  const handleTemplateBarangayFilter = (barangay: string) => {
    setTplBarangayFilter(barangay);
    const sameBarangay = activeCertData.barangay.toLowerCase() === barangay.toLowerCase();
    if (activeCertData.certificateNo && (sameBarangay || barangay === 'all')) return; // keep the issued certificate shown
    setArchivedTemplateOverride(null);
    if (barangay === 'all') {
      // Back to each template's own barangay, unless a farmer is loaded.
      setActiveCertData(prev => prev.farmerName ? prev : { ...prev, barangay: '' });
      return;
    }
    setSelectedTemplateId(current => pickCertificateTemplate(templates, barangay, current)?.id || current);
    // A farmer of another barangay does not belong on this barangay's certificate.
    if (!sameBarangay) setActiveCertData(prev => ({
      templateStyle: prev.templateStyle,
      barangay,
      farmerName: '',
      buyerName: '',
      destination: '',
      numberOfHeads: 0,
      orNumber: '',
      amountPaid: '',
      issueDate: new Date().toISOString().substring(0, 10),
      punongBarangay: '',
      bboName: '',
    }));
    setCertificateDraftFromRecord(null);
  };

  // Issued Certificates Archive
  const [issuedCertificates, setIssuedCertificates] = useState<IssuedCertificate[]>([]);
  const [archiveSearchQuery, setArchiveSearchQuery] = useState('');
  const [certToDelete, setCertToDelete] = useState<IssuedCertificate | null>(null);

  // PDF Export Feedback State
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const printableReportRef = useRef<HTMLDivElement>(null);
  const archiveReportRef = useRef<HTMLDivElement>(null);
  const [exportingTab, setExportingTab] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const refresh = () => certificatesApi.getAll().then(records => {
      if (active) setIssuedCertificates(records);
    }).catch(error => {
      if (active) setExportNotice(error instanceof Error ? error.message : 'Unable to load issued certificates from database.');
    });
    void refresh();
    // Issued certificates change rarely; refresh only while the page is on screen.
    const intervalId = window.setInterval(() => { if (document.visibilityState === 'visible') void refresh(); }, 60000);
    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, [currentUser?.id]);

  // If selectedSwineInitial changes, sync farmer details
  useEffect(() => {
    if (selectedSwineInitial) {
      const calculatedAge = calculateSwineAge(
        selectedSwineInitial.birthDate ||
          selectedSwineInitial.dateOfBirth ||
          selectedSwineInitial.date_of_birth ||
          selectedSwineInitial.dob
      );
      const draft = buildCertificateDraftFromSwine(selectedSwineInitial);
      // Show the certificate for this swine's barangay, on that barangay's own template when it has one.
      preferredBarangay.current = selectedSwineInitial.barangay || '';
      setTplBarangayFilter('all');
      setArchivedTemplateOverride(null);
      setSelectedTemplateId(current => pickCertificateTemplate(templates, selectedSwineInitial.barangay || '', current)?.id || current);
      // The preview (and Print Document) shows this farmer and swine even before the form is saved.
      setActiveCertData(prev => ({
        ...prev,
        certificateNo: undefined,
        templateId: undefined,
        farmerName: selectedSwineInitial.farmerName,
        farmerAddress: String(draft.farmerAddress || ''),
        farmerId: selectedSwineInitial.farmerId,
        swineIds: [selectedSwineInitial.id],
        barangay: selectedSwineInitial.barangay || prev.barangay,
        numberOfHeads: 1,
        swineAge: calculatedAge.hasDob ? calculatedAge.display : prev.swineAge,
        femaleCount: Number(draft.femaleCount) || 0,
        maleCount: Number(draft.maleCount) || 0,
        colorDescription: String(draft.colorDescription || ''),
        issueDate: new Date().toISOString().substring(0, 10),
      }));
      setLogoSettings(prev => ({
        ...prev,
        leftBarangayName: selectedSwineInitial.barangay || prev.leftBarangayName,
      }));
      // Open the issuing form straight away, filled from the farmer and this swine. The saved
      // "Document" choice might be another report, so switch to the certificate view.
      setDocumentType('barangay_certification');
      setCertificateToEdit(null);
      setCertificateDraftFromRecord(draft);
      setIsCreateCertModalOpen(true);
    }
  }, [selectedSwineInitial]);

  // Opening "Create / Issue" from the preview carries its farmer and swine. Memoised so the form
  // is not reset with these values on every re-render while the person edits it.
  const certificateDraftFromPreview = useMemo(() => ({
    barangay: previewBarangay,
    farmerName: activeCertData.farmerName,
    farmerId: activeCertData.farmerId,
    farmerAddress: activeCertData.farmerAddress,
    swineIds: activeCertData.swineIds,
    swineAge: activeCertData.swineAge,
    femaleCount: activeCertData.femaleCount,
    maleCount: activeCertData.maleCount,
    colorDescription: activeCertData.colorDescription,
    buyerName: activeCertData.buyerName,
    destination: activeCertData.destination,
    numberOfHeads: activeCertData.numberOfHeads,
  }), [previewBarangay, activeCertData.farmerName, activeCertData.farmerId, activeCertData.farmerAddress,
    activeCertData.swineIds, activeCertData.swineAge, activeCertData.femaleCount, activeCertData.maleCount,
    activeCertData.colorDescription, activeCertData.buyerName, activeCertData.destination, activeCertData.numberOfHeads]);

  const roleScopedSwineList = useMemo(() => {
    if (isUserAdmin) return swineList;
    if (!userAssignedBarangay) return [];
    return swineList.filter(swine => (swine.barangay || '').toLowerCase() === userAssignedBarangay.toLowerCase());
  }, [isUserAdmin, swineList, userAssignedBarangay]);

  // Filtered swine dataset based on barangay scope
  const filteredSwineList = useMemo(() => {
    if (!isUserAdmin) {
      if (!userAssignedBarangay) return [];
      return swineList.filter(
        swine => (swine.barangay || '').toLowerCase() === userAssignedBarangay.toLowerCase()
      );
    }
    if (selectedBarangayScope === 'all') return swineList;
    return swineList.filter(
      s => (s.barangay || '').toLowerCase() === selectedBarangayScope.toLowerCase()
    );
  }, [isUserAdmin, swineList, selectedBarangayScope, userAssignedBarangay]);

  const biosecurityReportBarangays = useMemo(() => {
    if (!isUserAdmin) {
      return HINUNANGAN_BARANGAYS.filter(
        barangay => barangay.name.toLowerCase() === userAssignedBarangay.toLowerCase()
      );
    }
    if (selectedBarangayScope !== 'all') {
      return HINUNANGAN_BARANGAYS.filter(
        barangay => barangay.name.toLowerCase() === selectedBarangayScope.toLowerCase()
      );
    }
    return HINUNANGAN_BARANGAYS;
  }, [isUserAdmin, selectedBarangayScope, userAssignedBarangay]);

  // Aggregate Stats
  // Same raiser typed differently ("VERGIE A. TAMPOS" / "Vergie A Tampos") counts once.
  // Identical swine of one raiser become one masterlist row with a head count.
  const masterlistRows = useMemo(() => groupMasterlistRows(filteredSwineList), [filteredSwineList]);

  // Filtered Archive
  const filteredArchive = useMemo(() => {
    if (!archiveSearchQuery.trim()) return issuedCertificates;
    const q = archiveSearchQuery.toLowerCase();
    return issuedCertificates.filter(
      c =>
        (c.certificateNo || '').toLowerCase().includes(q) ||
        (c.farmerName || '').toLowerCase().includes(q) ||
        (c.barangay || '').toLowerCase().includes(q) ||
        (c.buyerName || '').toLowerCase().includes(q) ||
        (c.orNumber || '').toLowerCase().includes(q)
    );
  }, [issuedCertificates, archiveSearchQuery]);



  // Barangays with their record counts, for the scope picker (focal users see only their barangay).
  const masterlistBarangayOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const record of swineList) {
      const name = (record.barangay || '').trim();
      if (!name) continue;
      if (!isUserAdmin && userAssignedBarangay && name.toLowerCase() !== userAssignedBarangay.toLowerCase()) continue;
      counts.set(name, (counts.get(name) || 0) + 1);
    }
    for (const barangay of barangays || []) {
      const name = (barangay.name || '').trim();
      if (!name || [...counts.keys()].some(key => key.toLowerCase() === name.toLowerCase())) continue;
      if (!isUserAdmin && userAssignedBarangay && name.toLowerCase() !== userAssignedBarangay.toLowerCase()) continue;
      counts.set(name, 0);
    }
    return [...counts.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => a.name.localeCompare(b.name));
  }, [swineList, barangays, isUserAdmin, userAssignedBarangay]);


  // Reset the scope and season filters (each report keeps its own paper, column and row settings).
  const handleResetFilters = () => {
    setSelectedBarangayScope(!isUserAdmin && userAssignedBarangay ? userAssignedBarangay : 'all');
    setCroppingSeason(croppingSeasonOptions.current);
  };

  // Switch format template (supports dynamic template IDs and legacy styles)
  const handleSelectTemplate = (templateIdOrStyle: string) => {
    if (!templateIdOrStyle) return;
    const matched = templates.find(
      t => t.id === templateIdOrStyle ||
        t.id.toLowerCase().includes(templateIdOrStyle.toLowerCase()) ||
        (t.barangay || '').toLowerCase() === templateIdOrStyle.toLowerCase()
    );
    if (matched) {
      setArchivedTemplateOverride(null);
      setSelectedTemplateId(matched.id);
      setActiveCertData(prev => ({
        ...prev,
        templateId: matched.id,
        templateStyle: matched.id.includes('esperanza') ? 'nueva_esperanza' : matched.id.includes('tuburan') ? 'tuburan' : matched.id.includes('da') ? 'da_veterinary' : 'nava',
        // Only a loaded farmer fixes the barangay; otherwise it follows the filter or the template shown.
        barangay: prev.farmerName ? prev.barangay : '',
        punongBarangay: matched.signatories?.find(s => s.position?.toLowerCase().includes('punong') || s.section === 'certified_by')?.name || prev.punongBarangay,
        bboName: matched.signatories?.find(s => s.position?.toLowerCase().includes('bbo') || s.section === 'noted_by')?.name || prev.bboName,
      }));
    }
  };

  // Execute Native Print
  const triggerScopedPrint = (target: string) => {
    try {
      printDocument(target);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to open the browser print dialog.';
      setExportNotice(message);
    }
  };

  const handleTriggerPrint = () => {
    if (!activeTemplate) {
      setExportNotice('Choose a certificate template first.');
      return;
    }
    triggerScopedPrint('certificate');
  };

  const handleExportPdf = async () => {
    const element = printableReportRef.current;
    if (!element || !activeTemplate) {
      setExportNotice('Choose a certificate template first.');
      return;
    }
    setIsExportingPdf(true);
    setExportNotice('Generating high-resolution official PDF document...');

    try {
      await downloadElementAsPdf(
        element,
        `DA-Hinunangan-Barangay-Certification-${previewBarangay}-${Date.now()}.pdf`,
        { format: 'letter', orientation: 'portrait', marginMm: 10 }
      );

      setExportNotice('Official Certificate PDF downloaded successfully!');
      setTimeout(() => setExportNotice(null), 3500);
    } catch (err) {
      setExportNotice(err instanceof Error ? `Certificate PDF generation failed: ${err.message}` : 'Certificate PDF generation failed.');
    } finally {
      setIsExportingPdf(false);
    }
  };

  // Export CSV Data

  const handleCertificateIssuedFromModal = (cert: IssuedCertificate, printNow = false) => {
    setIssuedCertificates(previous => [cert, ...previous.filter(item => item.id !== cert.id)]);
    certificatesApi.getAll().then(setIssuedCertificates).catch(error => {
      setExportNotice(error instanceof Error ? error.message : 'Certificate was saved, but the archive could not be refreshed.');
    });
    setArchivedTemplateOverride(cert.templateSnapshot || null);
    if (cert.templateSnapshot) setSelectedTemplateId(cert.templateSnapshot.id);
    else if (cert.templateId) setSelectedTemplateId(cert.templateId);
    setActiveCertData({
      certificateNo: cert.certificateNo,
      templateId: cert.templateSnapshot?.id || cert.templateId,
      templateStyle: 'nava',
      barangay: cert.farmerBarangay || cert.issuingBarangay || '',
      farmerName: cert.farmerName,
      buyerName: cert.buyerName || '',
      destination: cert.destinationBarangay || cert.destinationMunicipality || '',
      numberOfHeads: cert.numberOfHeads ?? 0,
      orNumber: cert.orNumber || '',
      amountPaid: cert.amountPaid ?? '',
      issueDate: cert.issueDate,
      punongBarangay: cert.punongBarangay || cert.authorizedBy || '',
      bboName: cert.bboName || '',
    });
    setDocumentType('barangay_certification');
    setExportNotice(`Certificate #${cert.certificateNo} successfully issued and saved!`);
    setTimeout(() => setExportNotice(null), 3500);

    if (printNow) {
      setTimeout(() => {
        triggerScopedPrint('certificate');
      }, 400);
    }
  };

  const handleDeleteCertificate = async (certNo: string) => {
    if (confirm('Are you sure you want to delete this issued certificate record?')) {
      try {
        await certificatesApi.archive(certNo);
        setIssuedCertificates(await certificatesApi.getAll());
        setExportNotice('Certificate archived.');
        setTimeout(() => setExportNotice(null), 2500);
      } catch (error) {
        setExportNotice(error instanceof Error ? error.message : 'Unable to archive certificate.');
      }
    }
  };

  // Official Certificate Report dataset
  const officialReportRecords = useMemo(() => {
    let list = !isUserAdmin
      ? userAssignedBarangay
        ? issuedCertificates.filter(c =>
            (c.farmerBarangay || c.issuingBarangay || '').toLowerCase() === userAssignedBarangay.toLowerCase() ||
            (!!userBarangayId && c.barangay_id === userBarangayId)
          )
        : []
      : issuedCertificates;
    if (reportBarangayFilter && reportBarangayFilter !== 'all') {
      list = list.filter(
        c =>
          (c.farmerBarangay && c.farmerBarangay.toLowerCase() === reportBarangayFilter.toLowerCase()) ||
          (c.issuingBarangay && c.issuingBarangay.toLowerCase() === reportBarangayFilter.toLowerCase()) ||
          (c.barangay_id && c.barangay_id.toLowerCase() === reportBarangayFilter.toLowerCase())
      );
    }
    if (reportCertTypeFilter && reportCertTypeFilter !== 'all') {
      list = list.filter(
        c =>
          (c.certificateType || '').toLowerCase().includes(reportCertTypeFilter.toLowerCase()) ||
          (c.formatType || '').toLowerCase() === reportCertTypeFilter.toLowerCase()
      );
    }
    if (reportDateFrom) {
      list = list.filter(c => (c.issueDate || '') >= reportDateFrom);
    }
    if (reportDateTo) {
      list = list.filter(c => (c.issueDate || '') <= reportDateTo);
    }
    return list;
  }, [isUserAdmin, userAssignedBarangay, userBarangayId, reportBarangayFilter, reportCertTypeFilter, reportDateFrom, reportDateTo, issuedCertificates]);

  const documentOptions: Array<{ value: DocumentType; label: string }> = [
    { value: 'barangay_certification', label: 'Barangay Certification (Official Format)' },
    { value: 'issued_archive', label: `Issued Archive (${issuedCertificates.length})` },
    { value: 'masterlist', label: 'Masterlist Registry' },
    { value: 'transmittal', label: 'Transmittal Letter' },
    { value: 'directory', label: 'Raisers Directory' },
    { value: 'biosecurity_report', label: 'Biosecurity Report' },
    { value: 'official_reports', label: `Official Reports (${officialReportRecords.length})` },
  ];

  const printLogos = usePrintLogos();
  const exportLogos = useMemo(() => orderedEnabledLogos(printLogos).map(logo => ({ imageUrl: logo.imageUrl, position: logo.position })), [printLogos]);
  const reportStorageScope = preferenceOwner.replace(/[^A-Za-z0-9_-]+/g, '_');
  const reportSignatories = useMemo(() => [
    { role: 'Prepared by:', name: preparedByName, title: preparedByTitle },
    { role: 'Verified by:', name: verifiedByName, title: verifiedByTitle },
    { role: 'Approved by:', name: approvedByName, title: approvedByTitle },
  ], [preparedByName, preparedByTitle, verifiedByName, verifiedByTitle, approvedByName, approvedByTitle]);
  const officeHeaderLines = useMemo(() => [
    'Republic of the Philippines • Province of Southern Leyte',
    'Municipality of Hinunangan',
    'Office of the Municipal Agriculturist',
  ], []);

  // Official report: every column can be switched on/off; rows can be edited for the report only.
  const officialReportColumns = useMemo<ReportColumnDef[]>(() => [
    { key: 'certificateNo', label: 'Certificate No.', weight: 14, bold: true, mono: true },
    { key: 'issueDate', label: 'Date Issued', weight: 10, align: 'center' },
    { key: 'certificateType', label: 'Certificate Type', weight: 16 },
    { key: 'farmerName', label: 'Hog Raiser / Farmer', weight: 20, bold: true, uppercase: true },
    { key: 'barangay', label: 'Barangay', weight: 11 },
    { key: 'heads', label: 'Heads', weight: 5, align: 'center', numeric: true },
    { key: 'buyer', label: 'Buyer / Recipient', weight: 16 },
    { key: 'destination', label: 'Destination', weight: 13 },
    { key: 'orNumber', label: 'O.R. No.', weight: 9, mono: true },
    { key: 'amount', label: 'Fee (PHP)', weight: 9, align: 'right', numeric: true },
    { key: 'signatory', label: 'Authorized Signatory', weight: 15 },
    { key: 'status', label: 'Status', weight: 8, defaultHidden: true },
  ], []);
  const officialReportRows = useMemo<ReportRow[]>(() => officialReportRecords.map((cert, index) => ({
    id: String(cert.id || cert.certificateNo || `row-${index}`),
    cells: {
      certificateNo: cert.certificateNo || '',
      issueDate: cert.issueDate || '',
      certificateType: cert.certificateType || '',
      farmerName: cert.farmerName || '',
      barangay: cert.farmerBarangay || cert.issuingBarangay || '',
      heads: cert.numberOfHeads == null ? '' : String(cert.numberOfHeads),
      buyer: cert.buyerName || '',
      destination: cert.destinationBarangay || cert.destinationMunicipality || '',
      orNumber: cert.orNumber || '',
      amount: cert.amountPaid == null ? '' : Number(cert.amountPaid).toFixed(2),
      signatory: cert.punongBarangay || cert.authorizedBy || '',
      status: cert.status || '',
    },
  })), [officialReportRecords]);
  const officialReportSummary = useCallback((rows: ReportRow[]) => {
    const sum = (key: string) => rows.reduce((total, row) => total + (Number(String(row.cells[key] || '').replace(/[^0-9.-]/g, '')) || 0), 0);
    return [
      { label: 'Certificates issued', value: rows.length.toLocaleString('en-US') },
      { label: 'Swine heads cleared', value: sum('heads').toLocaleString('en-US') },
      { label: 'Fees collected', value: `₱${sum('amount').toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` },
      { label: 'Jurisdiction', value: isUserAdmin ? 'Municipal scope' : `Brgy. ${userAssignedBarangay}` },
    ];
  }, [isUserAdmin, userAssignedBarangay]);
  const officialReportScopeText = `Scope: ${reportBarangayFilter === 'all' ? 'All municipal barangays' : `Barangay ${reportBarangayFilter}`} • Period: ${reportDateFrom || 'start'} to ${reportDateTo || 'today'}`;

  // Masterlist: every listed column can be switched on/off; identical swine are one row with a head count.
  const masterlistColumns = useMemo<ReportColumnDef[]>(() => [
    { key: 'name', label: 'Farmer Full Name', weight: 20, bold: true, uppercase: true },
    { key: 'address', label: 'Barangay', weight: 11 },
    { key: 'birthday', label: 'Farmer Birthday', weight: 11, defaultHidden: true },
    { key: 'swineDob', label: 'Date of Birth', weight: 12 },
    { key: 'swineAge', label: 'Age at Report Date', weight: 13 },
    { key: 'farmLocation', label: 'Farm Location / Sitio', weight: 14 },
    { key: 'coordinates', label: 'GPS (Lat, Lng)', weight: 15, mono: true, defaultHidden: true },
    { key: 'heads', label: 'Heads', weight: 5, align: 'center', numeric: true },
    { key: 'breed', label: 'Breed', weight: 11 },
    { key: 'weight', label: 'Total Weight (kg)', weight: 8, align: 'right', numeric: true },
    { key: 'farmType', label: 'Farm Scale', weight: 9, uppercase: true },
    { key: 'biosecurity', label: 'Biosecurity', weight: 11 },
    { key: 'earTag', label: 'Ear Tag ID(s)', weight: 16, mono: true, defaultHidden: true },
    { key: 'regDate', label: 'Date Registered', weight: 11, defaultHidden: true },
  ], []);
  const masterlistReportRows = useMemo<ReportRow[]>(() => masterlistRows.map(({ key, record: swine, records: groupRecords, heads, totalWeightKg: weight }) => {
    const dob = swine.birthDate || swine.dateOfBirth || swine.date_of_birth || swine.dob;
    const lat = Number(swine.latitude);
    const lng = Number(swine.longitude);
    const extra = swine as typeof swine & { sitio?: string; purok?: string; registeredAt?: string; createdAt?: string };
    const registered = extra.registeredAt || extra.createdAt || '';
    return {
      id: key,
      cells: {
        name: swine.farmerName || '',
        address: swine.barangay || '',
        birthday: getFarmerBirthday(swine) === '—' ? '' : getFarmerBirthday(swine),
        swineDob: dob ? formatDobDisplay(dob) : '',
        swineAge: dob ? calculateSwineAge(dob, reportDateTo || undefined).display : '',
        farmLocation: extra.sitio || extra.purok || swine.farmName || swine.farmerAddress || '',
        coordinates: Number.isFinite(lat) && Number.isFinite(lng) && (lat || lng) ? `${lat.toFixed(5)}, ${lng.toFixed(5)}` : '',
        heads: String(heads),
        breed: swine.breed || '',
        weight: weight == null ? '' : String(Math.round(weight * 10) / 10),
        farmType: swine.farmScale || swine.farmType || '',
        biosecurity: swine.biosecurityStatus || 'Not recorded',
        earTag: groupRecords.map(record => record.earTagNo || record.pigIdTag).filter(Boolean).join('; '),
        regDate: registered ? new Date(registered).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }) : '',
      },
    };
  }), [masterlistRows, reportDateTo]);
  const masterlistSummary = useCallback((rows: ReportRow[]) => {
    const number = (text: string) => Number(String(text || '').replace(/[^0-9.-]/g, '')) || 0;
    const raisers = new Set(rows.map(row => `${(row.cells.name || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()}|${(row.cells.address || '').toLowerCase()}`).filter(key => !key.startsWith('|'))).size;
    const heads = rows.reduce((sum, row) => sum + number(row.cells.heads), 0);
    const biomass = rows.reduce((sum, row) => sum + number(row.cells.weight), 0);
    const compliant = rows.reduce((sum, row) => sum + (/compliant/i.test(row.cells.biosecurity || '') && !/non/i.test(row.cells.biosecurity || '') ? number(row.cells.heads) : 0), 0);
    return [
      { label: 'Total raisers', value: raisers.toLocaleString('en-US') },
      { label: 'Swine heads', value: heads.toLocaleString('en-US') },
      { label: 'Estimated biomass', value: `${biomass.toLocaleString('en-US')} kg` },
      { label: 'Biosecurity rating', value: `${compliant.toLocaleString('en-US')} compliant` },
    ];
  }, []);
  const masterlistScopeText = `Cropping Season: ${croppingSeason} | Barangay Scope: ${selectedBarangayScope === 'all' ? 'All 40 Barangays' : `Barangay ${selectedBarangayScope}`}`;

  // Biosecurity & ASF audit (one row per barangay, from saved registry records).
  const biosecurityColumns = useMemo<ReportColumnDef[]>(() => [
    { key: 'barangay', label: 'Barangay', weight: 14, bold: true, uppercase: true },
    { key: 'registered', label: 'Registered Records', weight: 9, align: 'center', numeric: true },
    { key: 'audited', label: 'Audited Records', weight: 9, align: 'center', numeric: true },
    { key: 'compliant', label: 'Marked Compliant', weight: 9, align: 'center', numeric: true },
    { key: 'footbath', label: 'Footbath / Disinfection', weight: 13, align: 'center' },
    { key: 'setback', label: 'Setback Compliance', weight: 12, align: 'center' },
    { key: 'zones', label: 'Zoning Classification', weight: 18, align: 'center' },
  ], []);
  const biosecurityRows = useMemo<ReportRow[]>(() => biosecurityReportBarangays.map(barangay => {
    const records = filteredSwineList.filter(record => (record.barangay || '').toLowerCase() === barangay.name.toLowerCase());
    const audited = records.filter(record => record.biosecurityStatus != null || record.biosecurityScore != null);
    const footbath = audited.filter(record => record.biosecurity?.footbathInstalled).length;
    const setback = records.filter(record => typeof record.setbackCompliant === 'boolean');
    const setbackPass = setback.filter(record => record.setbackCompliant).length;
    const zoneCounts = records.reduce<Record<string, number>>((counts, record) => {
      if (record.asfZone) counts[record.asfZone] = (counts[record.asfZone] || 0) + 1;
      return counts;
    }, {});
    return {
      id: String(barangay.id || barangay.name),
      cells: {
        barangay: barangay.name,
        registered: String(records.length),
        audited: String(audited.length),
        compliant: String(records.filter(record => record.biosecurityStatus === 'COMPLIANT').length),
        footbath: audited.length ? `${footbath}/${audited.length} recorded` : 'Not recorded',
        setback: setback.length ? `${setbackPass}/${setback.length} pass` : 'Not recorded',
        zones: Object.entries(zoneCounts).map(([zone, count]) => `${zone} (${count})`).join(', ') || 'Not recorded',
      },
    };
  }), [biosecurityReportBarangays, filteredSwineList]);
  const biosecuritySummary = useCallback((rows: ReportRow[]) => {
    const sum = (key: string) => rows.reduce((total, row) => total + (Number(row.cells[key]) || 0), 0);
    return [
      { label: 'Barangays', value: rows.length.toLocaleString('en-US') },
      { label: 'Registered records', value: sum('registered').toLocaleString('en-US') },
      { label: 'Audited records', value: sum('audited').toLocaleString('en-US') },
      { label: 'Marked compliant', value: sum('compliant').toLocaleString('en-US') },
    ];
  }, []);


  const downloadTabPdf = async (
    key: string,
    element: HTMLElement | null,
    fileName: string,
    options: { format?: 'a4' | 'letter' | 'legal' | [number, number]; orientation?: 'portrait' | 'landscape'; marginMm?: number } = {},
  ) => {
    if (!element) {
      setExportNotice('This document is not available for PDF export.');
      return;
    }
    setExportingTab(key);
    setExportNotice('Generating PDF…');
    try {
      await downloadElementAsPdf(element, `${fileName}-${new Date().toLocaleDateString('en-CA')}.pdf`, {
        format: options.format || 'letter', orientation: options.orientation || 'portrait', marginMm: options.marginMm ?? 8,
      });
      setExportNotice('PDF downloaded.');
      setTimeout(() => setExportNotice(null), 3000);
    } catch (error) {
      setExportNotice(error instanceof Error ? `PDF generation failed: ${error.message}` : 'PDF generation failed.');
    } finally {
      setExportingTab(null);
    }
  };

  const scopeLabel = selectedBarangayScope === 'all' ? 'All-Barangays' : selectedBarangayScope.replace(/\s+/g, '-');

  // One row per raiser (farmer + barangay), so the directory lists people, not individual pigs.
  const raiserDirectory = useMemo(() => {
    const raisers = new Map<string, { name: string; barangay: string; heads: number; breeds: Set<string>; readyToSell: number }>();
    for (const swine of filteredSwineList) {
      const key = `${(swine.farmerName || '').trim().toLowerCase()}|${(swine.barangay || '').trim().toLowerCase()}`;
      const entry = raisers.get(key) || { name: swine.farmerName || '—', barangay: swine.barangay || '—', heads: 0, breeds: new Set<string>(), readyToSell: 0 };
      entry.heads += 1;
      if (swine.breed) entry.breeds.add(swine.breed);
      if (swine.readyToSell) entry.readyToSell += 1;
      raisers.set(key, entry);
    }
    return [...raisers.values()].sort((a, b) => a.barangay.localeCompare(b.barangay) || a.name.localeCompare(b.name));
  }, [filteredSwineList]);

  // Raisers directory (one row per raiser).
  const directoryColumns = useMemo<ReportColumnDef[]>(() => [
    { key: 'name', label: 'Raiser', weight: 22, bold: true, uppercase: true },
    { key: 'barangay', label: 'Barangay', weight: 12 },
    { key: 'heads', label: 'Registered Heads', weight: 8, align: 'center', numeric: true },
    { key: 'ready', label: 'Ready to Sell', weight: 7, align: 'center', numeric: true },
    { key: 'breeds', label: 'Breeds', weight: 22 },
  ], []);
  const directoryRows = useMemo<ReportRow[]>(() => raiserDirectory.map(raiser => ({
    id: `${raiser.name}|${raiser.barangay}`.toLowerCase(),
    cells: { name: raiser.name, barangay: raiser.barangay, heads: String(raiser.heads), ready: String(raiser.readyToSell), breeds: [...raiser.breeds].join(', ') },
  })), [raiserDirectory]);
  const directorySummary = useCallback((rows: ReportRow[]) => [
    { label: 'Raisers', value: rows.length.toLocaleString('en-US') },
    { label: 'Registered heads', value: rows.reduce((sum, row) => sum + (Number(row.cells.heads) || 0), 0).toLocaleString('en-US') },
    { label: 'Ready to sell', value: rows.reduce((sum, row) => sum + (Number(row.cells.ready) || 0), 0).toLocaleString('en-US') },
  ], []);

  const handleExportArchiveCsv = () => {
    const headers = ['Certificate No.', 'Issue Date', 'Farmer / Raiser', 'Barangay', 'Heads', 'Buyer', 'Destination', 'O.R. Number', 'Amount Paid', 'Issued By'];
    downloadCsv(`Issued-Certificates-${scopeLabel}`, headers, filteredArchive.map(cert => [
      cert.certificateNo || '', cert.issueDate || '', cert.farmerName || '', cert.farmerBarangay || cert.issuingBarangay || '',
      cert.numberOfHeads ?? '', cert.buyerName || '', cert.destinationBarangay || cert.destinationMunicipality || '',
      cert.orNumber || '', cert.amountPaid ?? '', cert.punongBarangay || cert.authorizedBy || '',
    ]));
    logExportEvent('issued-archive', 'csv', filteredArchive.length);
  };

  const handleViewCertificate = (cert: IssuedCertificate) => {
    setArchivedTemplateOverride(cert.templateSnapshot || null);
    if (cert.templateSnapshot) {
      setSelectedTemplateId(cert.templateSnapshot.id);
    } else if (cert.templateId) {
      setSelectedTemplateId(cert.templateId);
    } else {
      setSelectedTemplateId('');
    }

    setActiveCertData({
      certificateNo: cert.certificateNo,
      templateId: cert.templateSnapshot?.id || cert.templateId,
      templateStyle: cert.farmerBarangay?.toLowerCase().includes('esperanza')
        ? 'nueva_esperanza'
        : cert.farmerBarangay?.toLowerCase().includes('tuburan')
        ? 'tuburan'
        : 'nava',
      barangay: cert.farmerBarangay || cert.issuingBarangay || '',
      farmerName: cert.farmerName,
      buyerName: cert.buyerName || '',
      destination: cert.destinationBarangay || cert.destinationMunicipality || '',
      numberOfHeads: cert.numberOfHeads ?? 0,
      orNumber: cert.orNumber || '',
      amountPaid: cert.amountPaid ?? '',
      issueDate: cert.issueDate,
      punongBarangay: cert.punongBarangay || cert.authorizedBy || '',
      bboName: cert.bboName || '',
    });
    setDocumentType('barangay_certification');
  };

  return (
    <div className="min-h-full bg-slate-100/80 text-stone-900 pb-16 relative selection:bg-emerald-200">
      {/* Toast Notification */}
      {exportNotice && (
        <div className="fixed top-4 right-4 z-50 bg-slate-900 text-white px-4 py-3 rounded-xl shadow-xl flex items-center gap-3 border border-emerald-500/40 animate-in fade-in slide-in-from-top-2 duration-200">
          <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
          <span className="text-xs font-semibold">{exportNotice}</span>
        </div>
      )}

      {/* Main Top Header */}
      <div className="no-print bg-white border-b border-stone-200 px-6 py-4 shadow-2xs">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-4 px-2 sm:px-0">
          <div>
            <div className="text-[11px] font-bold tracking-widest text-slate-500 uppercase">
              MUNICIPALITY OF HINUNANGAN • PROVINCE OF SOUTHERN LEYTE
            </div>
            <h1 className="flex min-w-0 flex-wrap items-center gap-2 text-xl font-black tracking-tight text-slate-900 sm:text-2xl">
              <span>Official Barangay Certification & Swine Registry</span>
              <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300">
                LGU Official
              </span>
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Create Certificate Main Button */}
            {documentType === 'barangay_certification' && (
              <button
                type="button"
                onClick={() => {
                  if (canManageTemplates) {
                    setEditingTemplate(undefined);
                    setIsTemplateEditorOpen(true);
                  } else {
                    setIsCreateCertModalOpen(true);
                  }
                }}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-400 px-4 py-2 text-xs font-black text-slate-950 shadow-xs transition hover:bg-amber-300 cursor-pointer"
              >
                <Plus className="w-4 h-4 stroke-[3]" />
                <span>{canManageTemplates ? 'New Certificate Template' : 'Create / Issue Certificate'}</span>
              </button>
            )}
            {documentType === 'barangay_certification' && canManageTemplates && (
              <button
                type="button"
                onClick={() => setIsCreateCertModalOpen(true)}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-emerald-700 bg-emerald-700 px-4 py-2 text-xs font-black text-white shadow-xs transition hover:bg-emerald-800"
              >
                <FileCheck className="w-4 h-4" />
                <span>Issue Official Certificate</span>
              </button>
            )}

            <details className="relative">
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-xl border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-700 hover:bg-stone-50 focus-visible:outline-2 focus-visible:outline-emerald-700 [&::-webkit-details-marker]:hidden"><InterfaceText source="More actions" /><ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              </summary>
              <div className="absolute right-0 z-40 mt-1 w-[min(14rem,calc(100vw-2rem))] rounded-xl border border-stone-200 bg-white p-1.5 shadow-xl">
                <button
                  type="button"
                  onClick={event => {
                    setIsSignatoryModalOpen(true);
                    event.currentTarget.closest('details')?.removeAttribute('open');
                  }}
                  className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-xs text-stone-800 hover:bg-stone-50"
                >
                  <Edit3 className="h-4 w-4 text-stone-500" /> Edit signatories
                </button>
                <button
                  type="button"
                  disabled={!canManageActiveTemplate}
                  onClick={event => {
                    openTemplateEditor();
                    event.currentTarget.closest('details')?.removeAttribute('open');
                  }}
                  className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-xs text-stone-800 hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Sliders className="h-4 w-4 text-stone-500" /> Change logos & seals
                </button>
                <button
                  type="button"
                  onClick={event => {
                    window.open('/', '_blank');
                    event.currentTarget.closest('details')?.removeAttribute('open');
                  }}
                  className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-xs text-stone-800 hover:bg-stone-50"
                >
                  <Globe className="h-4 w-4 text-stone-500" /> Public portal
                </button>
              </div>
            </details>
          </div>
        </div>
      </div>

      {/* Document Type Selector (dropdown) */}
      <div className="bg-white border-b border-stone-200 px-6 py-2.5 shadow-2xs">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-3 px-2 sm:px-0">
          {/* Document Types */}
          <label className="flex w-full min-w-0 items-center gap-3 sm:w-auto sm:min-w-[360px]">
            <span className="shrink-0 text-[11px] font-black tracking-wider text-slate-600 uppercase">Document:</span>
            <span className="relative min-w-0 flex-1">
              <select
                aria-label="Document"
                value={documentType}
                onChange={event => setDocumentType(event.target.value as DocumentType)}
                className="min-h-11 w-full cursor-pointer appearance-none rounded-xl border border-blue-300 bg-blue-50 py-2 pl-3.5 pr-10 text-sm font-bold text-blue-900 shadow-2xs focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                {documentOptions.map(option => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
              <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-blue-700" />
            </span>
          </label>

          {/* Right Tools: Columns Picker & Reset */}
          <div className="flex items-center gap-2 relative">
            {documentType !== 'barangay_certification' && (
              <button
                type="button"
                onClick={() => setIsPrintLogoManagerOpen(true)}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-800 transition hover:bg-amber-100"
                title="Logos printed on reports and documents"
              >
                <ImageIcon className="h-3.5 w-3.5" /> Logos
              </button>
            )}

            <button
              type="button"
              onClick={handleResetFilters}
              title="Reset all filters and settings"
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 border border-stone-200 transition cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Contextual Toolbar for Barangay Certification */}
      {documentType === 'barangay_certification' && (
        <div className="bg-slate-50 border-b border-stone-200 px-6 py-3 shadow-2xs no-print space-y-2.5">
          <div className="mx-auto flex max-w-[1400px] flex-col items-stretch justify-between gap-3 sm:flex-row sm:items-center">
            {/* Search and Filters Bar */}
            <div className="grid min-w-0 flex-1 grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-[minmax(16rem,1.5fr)_repeat(3,minmax(10rem,1fr))]">
              <div className="relative min-w-0">
                <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={tplSearchQuery}
                  onChange={e => setTplSearchQuery(e.target.value)}
                  placeholder="Search templates (Nava, Bisaya, Tuburan, Gatepass...)"
                  aria-label="Search certificate templates"
                  className="min-h-11 w-full rounded-lg border border-stone-300 bg-white py-1.5 pl-8 pr-10 text-xs font-semibold text-slate-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                {tplSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setTplSearchQuery('')}
                    aria-label="Clear template search"
                    className="absolute right-0 top-1/2 flex h-11 w-10 -translate-y-1/2 items-center justify-center text-stone-400 hover:text-stone-700"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>

              {/* Barangay Filter */}
              <select
                value={templateBarangay || 'all'}
                onChange={e => handleTemplateBarangayFilter(e.target.value)}
                disabled={!isUserAdmin && Boolean(userAssignedBarangay)}
                aria-label="Filter templates by barangay"
                className="min-h-11 w-full min-w-0 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
              >
                <option value="all">{translateInterfaceText("All Barangays")}</option>
                {HINUNANGAN_BARANGAYS.map(b => (
                  <option key={b.code} value={b.name}>
                    {b.name}
                  </option>
                ))}
              </select>

              <select
                value={tplDocTypeFilter}
                onChange={e => setTplDocTypeFilter(e.target.value)}
                aria-label="Filter templates by document type"
                className="min-h-11 w-full min-w-0 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
              >
                <option value="all">All Certificate Types</option>
                {Array.from(new Set(templates.map(template => template.documentType).filter(Boolean)))
                  .sort((left, right) => left.localeCompare(right))
                  .map(documentType => (
                    <option key={documentType} value={documentType}>
                      {documentType}
                    </option>
                  ))}
              </select>

              {/* Language Filter */}
              <select
                value={tplLanguageFilter}
                onChange={e => setTplLanguageFilter(e.target.value)}
                aria-label="Filter templates by language"
                className="min-h-11 w-full min-w-0 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer"
              >
                <option value="all">All Languages</option>
                <option value="english">English</option>
                <option value="bisaya">Bisaya Dialect</option>
                <option value="filipino">Filipino</option>
              </select>
            </div>

            {/* Quick Actions */}
            <div className="flex shrink-0 items-center gap-2">
              {(tplSearchQuery || tplBarangayFilter !== 'all' || tplDocTypeFilter !== 'all' || tplLanguageFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setTplSearchQuery('');
                    handleTemplateBarangayFilter('all');
                    setTplDocTypeFilter('all');
                    setTplLanguageFilter('all');
                  }}
                  className="min-h-11 rounded-lg border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-700 hover:bg-stone-50"
                >
                  Clear filters
                </button>
              )}
              <details className="relative">
                <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-lg border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-700 hover:bg-stone-50 focus-visible:outline-2 focus-visible:outline-emerald-700 [&::-webkit-details-marker]:hidden">
                  Template actions <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                </summary>
                <div className="absolute right-0 z-40 mt-1 w-[min(16rem,calc(100vw-2rem))] rounded-xl border border-stone-200 bg-white p-1.5 shadow-xl">
                  <button
                    type="button"
                    disabled={!canManageActiveTemplate || isLoadingTemplates}
                    onClick={event => {
                      openTemplateEditor();
                      event.currentTarget.closest('details')?.removeAttribute('open');
                    }}
                    className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-xs text-stone-800 hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Sliders className="h-4 w-4 text-stone-500" /> Customize template & logos
                  </button>
                  <button
                    type="button"
                    disabled={!canEditTemplates || isLoadingTemplates}
                    onClick={event => {
                      setEditingTemplate(undefined);
                      setIsTemplateEditorOpen(true);
                      event.currentTarget.closest('details')?.removeAttribute('open');
                    }}
                    className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-xs text-stone-800 hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Sparkles className="h-4 w-4 text-stone-500" /> Create new template
                  </button>
                  <button
                    type="button"
                    disabled={!isUserAdmin || !activeTemplate || isLoadingTemplates}
                    onClick={async event => {
                      event.currentTarget.closest('details')?.removeAttribute('open');
                      if (!activeTemplate) return;
                      if (!window.confirm(`Delete the template "${activeTemplate.name}"?\n\nIt can no longer be used for new certificates. Certificates already issued with it are not changed.`)) return;
                      try {
                        await certificatesApi.deleteTemplate(activeTemplate.id);
                        setTemplates(previous => previous.filter(template => template.id !== activeTemplate.id));
                        setSelectedTemplateId(templates.find(template => template.id !== activeTemplate.id)?.id || '');
                        setExportNotice(`Template "${activeTemplate.name}" deleted.`);
                        setTimeout(() => setExportNotice(null), 3500);
                      } catch (error) {
                        setExportNotice(error instanceof Error ? error.message : 'Unable to delete the template.');
                      }
                    }}
                    className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-xs text-rose-700 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Trash2 className="h-4 w-4" /> Delete this template
                  </button>
                </div>
              </details>
            </div>
          </div>

          {/* Dynamic Certificate Selector Control */}
          <div className="mx-auto flex max-w-[1400px] flex-col items-stretch justify-between gap-3 border-t border-stone-200/80 pt-2 sm:flex-row sm:items-center">
            <div className="flex min-w-0 flex-1 flex-col items-stretch gap-2 sm:flex-row sm:items-center">
              <span className="flex shrink-0 items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-slate-700">
                <Layers className="w-4 h-4 text-blue-600" />
                CERTIFICATES ({templates.length}):
              </span>

              {/* Dynamic Combo Box / Dropdown Select */}
              <div className="relative w-full min-w-0 flex-1 sm:max-w-lg">
                <select
                  value={templateOptions.some(template => template.id === selectedTemplateId) ? selectedTemplateId : ''}
                  onChange={e => handleSelectTemplate(e.target.value)}
                  disabled={isLoadingTemplates || Boolean(templateLoadError) || templateOptions.length === 0}
                  title={activeTemplate?.name || 'Select a certificate template'}
                  className="min-h-11 w-full min-w-0 rounded-xl border-2 border-blue-500/60 bg-white py-1.5 pl-3 pr-8 text-xs font-bold text-slate-900 shadow-2xs focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer"
                >
                  {templateOptions.length === 0 && <option value="">No saved templates available</option>}
                  {templateOptions.map(tpl => (
                    <option key={tpl.id} value={tpl.id}>
                      {tpl.name} {tpl.id === selectedTemplateId && !filteredTemplates.some(item => item.id === tpl.id) ? '(current selection)' : ''} {tpl.barangay && tpl.barangay !== 'All' ? `(Brgy. ${tpl.barangay})` : ''} {tpl.isDefaultPreset ? '★' : ''}
                    </option>
                  ))}
                </select>
              </div>

              {activeTemplate && (
                <p className="break-words text-xs font-semibold text-blue-900 sm:hidden">
                  Selected: {activeTemplate.name}
                </p>
              )}

              {/* Active Badge */}
              {activeTemplate && (
                <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 bg-blue-50 border border-blue-200 rounded-lg text-[11px] font-semibold text-blue-800">
                  <span className="font-bold"><InterfaceText source="Format:" /></span>
                  <span className="capitalize">{(activeTemplate.layoutStyle || 'standard').replace(/_/g, ' ')}</span>
                  {activeTemplate.language && (
                    <span className="text-[10px] text-blue-600 bg-blue-100/80 px-1.5 py-0.5 rounded font-bold uppercase">
                      {activeTemplate.language}
                    </span>
                  )}
                </div>
              )}
              {!isLoadingTemplates && templateLoadError && (
                <div role="alert" className="flex flex-wrap items-center gap-3 text-xs text-rose-700 sm:col-span-2 xl:col-span-4">
                  <span>Template list could not be loaded: {<LocalizedFeedback value={templateLoadError} />}</span>
                  <button type="button" onClick={() => void loadTemplates()} className="min-h-10 rounded-lg border border-rose-300 px-3 font-bold hover:bg-rose-50"><InterfaceText source="Retry" /></button>
                </div>
              )}
              {!isLoadingTemplates && !templateLoadError && templates.length === 0 && (
                <p role="status" className="text-xs text-amber-800 sm:col-span-2 xl:col-span-4">
                  No saved certificate templates are available. Create and save a template to enable preview and printing.
                </p>
              )}
              {isLoadingTemplates && (
                <p role="status" className="text-xs text-stone-600 sm:col-span-2 xl:col-span-4">
                  Loading saved certificate templates…
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Main Document Body Canvas */}
      <div className="mx-auto max-w-[1400px] px-3 pt-4 sm:px-6 sm:pt-6">
        {/* ========================================================================= */}
        {/* 1. BARANGAY CERTIFICATION VIEW */}
        {/* ========================================================================= */}
        {documentType === 'barangay_certification' && (
          <div className="space-y-6">
            <div className="flex flex-col justify-between gap-3 px-2 no-print sm:flex-row sm:items-center">
              <div>
                <div className="flex items-center gap-1.5 min-w-0">
                  <h2 className="text-base font-bold tracking-tight text-slate-900">
                  Certificate preview
                </h2>
                  <InfoHint className="text-slate-500">{activeTemplate?.description || 'Review the official layout, seals, signatories, and certificate details before printing.'}</InfoHint>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={!canManageActiveTemplate || isLoadingTemplates || Boolean(templateLoadError)}
                  onClick={openTemplateEditor}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-purple-200 bg-purple-50 px-3 py-2 text-xs font-bold text-purple-700 shadow-xs transition hover:bg-purple-100 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Edit Layout / Logos</span>
                </button>

                <button
                  type="button"
                  onClick={handleTriggerPrint}
                  disabled={!activeTemplate}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-800"
                >
                  <Printer className="w-4 h-4" />
                  <span><InterfaceText source="Print Document" /></span>
                </button>

                <button
                  type="button"
                  onClick={handleExportPdf}
                  disabled={isExportingPdf || !activeTemplate}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-blue-800 disabled:opacity-50"
                >
                  <FileText className="w-4 h-4" />
                  <span><InterfaceText source="Download PDF" /></span>
                </button>
              </div>
            </div>
            {activeTemplate && !activeCertData.certificateNo && (
              <p className="no-print px-2 text-xs text-stone-600" role="status">
                Ready to print. Empty details print as lines to write on. To record it in the issued archive with a control number, use Issue Official Certificate.
              </p>
            )}

            {missingDetails.length > 0 && (
              <p className="no-print rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900" role="status">
                Not saved yet for Barangay {previewBarangay}: {missingDetails.join(', ')}. These print blank.{canEditTemplates ? ' Click Edit Layout / Logos to add them.' : ''}
              </p>
            )}

            {/* Render Authentic Certificate Container */}
            <div className="py-2">
              {activeTemplate ? (
                <BarangayCertificateView
                  data={{ ...activeCertData, barangay: previewBarangay }}
                  template={previewTemplate}
                  logoSettings={logoSettings}
                  containerRef={printableReportRef}
                />
              ) : (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                  The saved certificate template is unavailable, so this document cannot be previewed or printed.
                </div>
              )}
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* 2. ISSUED CERTIFICATES ARCHIVE */}
        {/* ========================================================================= */}
        {documentType === 'issued_archive' && (
          <div className="bg-white rounded-2xl border border-stone-200 shadow-sm p-6 space-y-5">
            {!isUserAdmin && (
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 flex items-center justify-between text-xs text-amber-900">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>
                    <strong>Authorized Scope:</strong> Showing issued certificates for <strong><InterfaceText source="Barangay" />{" "}{userAssignedBarangay || 'Assigned Barangay'}</strong>. Cross-barangay access is restricted under municipal security policy.
                  </span>
                </div>
                <span className="px-2 py-0.5 rounded bg-amber-200 text-amber-950 font-black text-[10px] uppercase tracking-wider">
                  Focal Officer Mode
                </span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-stone-100 pb-4">
              <div>
                <div className="flex items-center gap-1.5 min-w-0">
                  <h2 className="text-lg font-black text-slate-900">
                  Issued Barangay Certificates Archive
                </h2>
                  <InfoHint className="text-stone-500">Official registry of all generated clearances, receipts, and transit permits</InfoHint>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <div className="relative">
                  <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={archiveSearchQuery}
                    onChange={e => setArchiveSearchQuery(e.target.value)}
                    placeholder="Search by name, OR#, cert#..."
                    className="pl-9 pr-3 py-1.5 bg-slate-50 border border-stone-300 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 w-64"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => setIsCreateCertModalOpen(true)}
                  className="px-4 py-1.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-black rounded-xl text-xs flex items-center gap-1.5 shadow-2xs transition cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Create Certificate</span>
                </button>
              </div>
            </div>

            <DocumentExportBar
              title="Print or download this archive"
              subtitle={`${filteredArchive.length} issued certificate(s) in the current search.`}
              count={filteredArchive.length}
              onPrint={() => triggerScopedPrint('issued-archive')}
              onDownloadPdf={() => downloadTabPdf('issued-archive', archiveReportRef.current, `Issued-Certificates-${scopeLabel}`, { orientation: 'landscape' })}
              onExportCsv={handleExportArchiveCsv}
              isGeneratingPdf={exportingTab === 'issued-archive'}
              emptyHint="No issued certificates match the current search."
            />

            {filteredArchive.length === 0 ? (
              <div className="text-center py-12 space-y-3">
                <FileText className="w-12 h-12 text-stone-300 mx-auto" />
                <p className="text-sm font-bold text-stone-600">No certificates found</p>
                <p className="text-xs text-stone-400 max-w-sm mx-auto">
                  Click &ldquo;Create / Issue Certificate&rdquo; to generate official certifications for registered hog raisers.
                </p>
                <button
                  type="button"
                  onClick={() => setIsCreateCertModalOpen(true)}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs inline-flex items-center gap-1.5 transition cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Issue First Certificate</span>
                </button>
              </div>
            ) : (
              <div ref={archiveReportRef} data-print-document="issued-archive" className="overflow-x-auto bg-white">
                <div className="mb-3 hidden text-center print:block">
                  <p className="text-xs font-semibold uppercase">Municipality of Hinunangan • Southern Leyte</p>
                  <h3 className="text-base font-black uppercase">Issued Barangay Certificates</h3>
                  <p className="text-[11px]">{filteredArchive.length} certificate(s) • Printed {new Date().toLocaleDateString('en-PH', { year: 'numeric', month: 'long', day: 'numeric' })}</p>
                </div>
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-stone-200 text-slate-600 font-bold uppercase text-[10px] tracking-wider">
                      <th className="py-2.5 px-3">Cert # / Date</th>
                      <th className="py-2.5 px-3"><InterfaceText source="Farmer / Raiser" /></th>
                      <th className="py-2.5 px-3"><InterfaceText source="Barangay" /></th>
                      <th className="py-2.5 px-3"><InterfaceText source="Heads" /></th>
                      <th className="py-2.5 px-3">Buyer & Destination</th>
                      <th className="py-2.5 px-3">O.R. Number</th>
                      <th className="py-2.5 px-3">Issued By</th>
                      <th className="no-print py-2.5 px-3 text-right"><InterfaceText source="Actions" /></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {filteredArchive.map(cert => (
                      <tr key={cert.certificateNo} className="hover:bg-slate-50/80 transition">
                        <td className="py-3 px-3">
                          <span className="font-mono font-bold text-blue-700 block">
                            {cert.certificateNo || '—'}
                          </span>
                          <span className="text-[10px] text-stone-400">{cert.issueDate || '—'}</span>
                        </td>
                        <td className="py-3 px-3 font-bold text-slate-900 uppercase">
                          {cert.farmerName || '—'}
                        </td>
                        <td className="py-3 px-3 font-semibold text-slate-700">
                          {cert.farmerBarangay || cert.issuingBarangay || '—'}
                        </td>
                        <td className="py-3 px-3">
                          <span className="font-black px-2 py-0.5 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded">
                            {cert.numberOfHeads ?? '—'}<InterfaceText source="Heads" /></span>
                        </td>
                        <td className="py-3 px-3">
                          <span className="font-semibold text-slate-800 block">
                            {cert.buyerName || '—'}
                          </span>
                          <span className="text-[10px] text-stone-400">
                            {cert.destinationBarangay || cert.destinationMunicipality || '—'}
                          </span>
                        </td>
                        <td className="py-3 px-3 font-mono font-semibold text-slate-800">
                          {cert.orNumber || '—'}
                        </td>
                        <td className="py-3 px-3 text-slate-700 font-semibold">
                          {cert.punongBarangay || cert.authorizedBy || '—'}
                        </td>
                        <td className="no-print py-3 px-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleViewCertificate(cert)}
                              title="View & Print Certificate"
                              aria-label={`View and print certificate ${cert.certificateNo}`}
                              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg bg-blue-50 p-1.5 font-bold text-blue-700 transition hover:bg-blue-100"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleEditCertificate(cert)}
                              title="Edit Certificate"
                              aria-label={`Edit certificate ${cert.certificateNo}`}
                              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg bg-amber-50 p-1.5 font-bold text-amber-700 transition hover:bg-amber-100"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setCertToDelete(cert)}
                              title="Delete Record"
                              aria-label={`Delete certificate ${cert.certificateNo}`}
                              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg p-1.5 font-bold text-rose-600 transition hover:bg-rose-50"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* ========================================================================= */}
        {/* OFFICIAL CERTIFICATE ISSUANCE REPORT GENERATOR */}
        {/* ========================================================================= */}
        {documentType === 'official_reports' && (
          <ReportWorkspace
            reportId="official-report"
            storageScope={reportStorageScope}
            title="Official Certificate Issuance & Clearance Summary"
            subtitle={officialReportScopeText}
            headerLines={officeHeaderLines}
            columns={officialReportColumns}
            rows={officialReportRows}
            defaultSettings={{ paper: 'folio', orientation: 'landscape', margins: 'normal', density: 'standard' }}
            fileName={`MAO-Official-Certificate-Report-${reportBarangayFilter}`}
            canEdit={isUserAdmin || Boolean(userAssignedBarangay)}
            summary={officialReportSummary}
            note="OFFICIAL CERTIFICATION: I hereby certify that the above list of issued certificates and swine health clearances is true, accurate, and extracted directly from the verified database of the Municipal Agriculture Office and Barangay Biosecurity Registry of Hinunangan, Southern Leyte."
            signatories={reportSignatories}
            logos={exportLogos}
            emptyText="No official certificates found matching the selected filters."
            onNotice={message => { setExportNotice(message); setTimeout(() => setExportNotice(null), 3500); }}
            filters={
              <div className="space-y-3">
                <div>
                  <div className="flex items-center gap-1.5 min-w-0">
                    <h2 className="flex items-center gap-2 text-lg font-black text-slate-900">
                    <FileText className="h-5 w-5 text-emerald-600" />
                    <span>Official Certificate Issuance Report</span>
                  </h2>
                    <InfoHint className="text-stone-500">Filter, choose columns and paper, edit rows, then print or export (PDF, Word, Excel, CSV).</InfoHint>
                  </div>
                </div>
              {/* Filter Controls Row */}
                <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-4">
                  {/* Barangay Filter */}
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                      Barangay Jurisdiction
                    </label>
                    {isUserAdmin ? (
                      <select
                        value={reportBarangayFilter}
                        onChange={e => setReportBarangayFilter(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-50 border border-stone-300 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      >
                        <option value="all">All 40 Barangays (Municipal Scope)</option>
                        {HINUNANGAN_BARANGAYS.map(b => (
                          <option key={b.code} value={b.name}>
                            {b.name}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <div className="flex items-center gap-2 px-3 py-2 bg-slate-100 border border-stone-300 rounded-xl text-xs font-semibold text-slate-700 select-none">
                        <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                        <span><InterfaceText source="Barangay" />{" "}{userAssignedBarangay || 'Assigned'} (Locked)</span>
                      </div>
                    )}
                  </div>

                  {/* Certificate Type Filter */}
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1.5"><InterfaceText source="Certificate Type" /></label>
                    <select
                      value={reportCertTypeFilter}
                      onChange={e => setReportCertTypeFilter(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-stone-300 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    >
                      <option value="all">All Certificate Types</option>
                      <option value="Barangay Certification">Barangay Certification</option>
                      <option value="Veterinary Health">Veterinary Health Certificate</option>
                      <option value="Biosecurity">Biosecurity Clearance</option>
                      <option value="Transit">Transit Permit / Shipping Clearance</option>
                    </select>
                  </div>

                  {/* Date From */}
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                      Date From
                    </label>
                    <input
                      type="date"
                      value={reportDateFrom}
                      onChange={e => setReportDateFrom(e.target.value)}
                      className="w-full px-3 py-1.5 bg-slate-50 border border-stone-300 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>

                  {/* Date To */}
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                      Date To
                    </label>
                    <input
                      type="date"
                      value={reportDateTo}
                      onChange={e => setReportDateTo(e.target.value)}
                      className="w-full px-3 py-1.5 bg-slate-50 border border-stone-300 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                </div>
              </div>
            }
            renderHeader={() => (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3 border-b-2 border-slate-900 pb-3">
                  <div className="flex h-16 w-16 shrink-0 items-center justify-start">
                    <PrintLogoSlot position="left" sizeClass="h-16 w-16" fallback={<SealMunicipality className="h-16 w-16" />} />
                  </div>
                  <div className="text-center font-sans">
                    <div className="text-[10px] font-bold uppercase tracking-widest text-slate-600">Republic of the Philippines • Province of Southern Leyte</div>
                    <div className="text-base font-black uppercase text-slate-900">Municipality of Hinunangan</div>
                    <div className="text-xs font-bold uppercase tracking-wider text-emerald-800">Office of the Municipal Agriculturist</div>
                    <div className="text-[9px] italic text-slate-500">Livestock &amp; Swine Biosecurity Regulatory Services Division</div>
                  </div>
                  <div className="flex h-16 w-16 shrink-0 items-center justify-end">
                    <PrintLogoSlot position="right" sizeClass="h-16 w-16" fallback={<SealDA className="h-16 w-16" />} />
                  </div>
                </div>
                <div className="space-y-0.5 text-center font-sans">
                  <h3 className="text-lg font-black uppercase text-slate-900">Official Certificate Issuance &amp; Clearance Summary</h3>
                  <p className="text-[10px] text-slate-600">{officialReportScopeText} • Generated {new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}</p>
                </div>
              </div>
            )}
          />
        )}

        {/* ========================================================================= */}
        {/* 3. MASTERLIST REGISTRY */}
        {/* ========================================================================= */}
        {documentType === 'masterlist' && (
          <ReportWorkspace
            reportId="masterlist"
            storageScope={reportStorageScope}
            title="Masterlist of Registered Swine Raisers & GIS Biosecurity Audit"
            subtitle={masterlistScopeText}
            headerLines={['Republic of the Philippines • Department of Agriculture', 'Office of the Municipal Agricultural Services (OMAS)', 'Municipality of Hinunangan, Province of Southern Leyte']}
            columns={masterlistColumns}
            rows={masterlistReportRows}
            defaultSettings={{ paper: 'folio', orientation: 'landscape', margins: 'normal', density: 'standard' }}
            fileName={`DA-Hinunangan-Masterlist-${selectedBarangayScope === 'all' ? 'All-Barangays' : selectedBarangayScope}`}
            canEdit={isUserAdmin || Boolean(userAssignedBarangay)}
            summary={masterlistSummary}
            signatories={reportSignatories}
            logos={exportLogos}
            emptyText="No registered swine match the current filters."
            onNotice={message => { setExportNotice(message); setTimeout(() => setExportNotice(null), 3500); }}
            filters={
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-[10px] font-black uppercase tracking-wide text-stone-500">
                  <span>Barangay scope</span>
                  <select
                    value={selectedBarangayScope}
                    disabled={!isUserAdmin && Boolean(userAssignedBarangay)}
                    onChange={event => setSelectedBarangayScope(event.target.value)}
                    className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-bold normal-case text-slate-900 disabled:bg-stone-100"
                  >
                    {(isUserAdmin || !userAssignedBarangay) && <option value="all">All barangays ({swineList.length} records)</option>}
                    {masterlistBarangayOptions.map(option => (
                      <option key={option.name} value={option.name}>Brgy. {option.name} ({option.count} records)</option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1 text-[10px] font-black uppercase tracking-wide text-stone-500">
                  <span>Cropping season</span>
                  <select value={croppingSeason} onChange={event => setCroppingSeason(event.target.value)} className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-bold normal-case text-slate-900">
                    {croppingSeasonOptions.all.map(season => <option key={season} value={season}>{season}</option>)}
                  </select>
                </label>
              </div>
            }
            renderHeader={() => (
              <div className="space-y-1 border-b border-stone-300 pb-3 text-center font-sans">
                <PrintLogoRow className="mb-1" sizeClass="h-12 w-12" fallback={
                  <div className="mb-1 flex items-center justify-center gap-3">
                    <SealDA className="h-12 w-12" /><SealMunicipality className="h-12 w-12" /><SealBagongPilipinas className="h-12 w-12" />
                  </div>
                } />
                <p className="text-[10px] font-semibold uppercase text-stone-600">Republic of the Philippines • Department of Agriculture</p>
                <h2 className="text-sm font-black uppercase tracking-wide text-stone-900">Office of the Municipal Agricultural Services (OMAS)</h2>
                <p className="text-[10px] font-bold text-stone-700">Municipality of Hinunangan, Province of Southern Leyte</p>
                <h1 className="pt-1 text-base font-black uppercase text-blue-900">Masterlist of Registered Swine Raisers &amp; GIS Biosecurity Audit</h1>
                <p className="text-[10px] font-semibold text-stone-500">{masterlistScopeText}</p>
              </div>
            )}
          />
        )}

        {/* ========================================================================= */}
        {/* 4. TRANSMITTAL LETTER */}
        {/* ========================================================================= */}
        {documentType === 'transmittal' && (
          <TransmittalLetterManager
            currentUser={currentUser}
            onNotice={msg => {
              setExportNotice(msg);
              setTimeout(() => setExportNotice(null), 3500);
            }}
          />
        )}

        {/* ========================================================================= */}
        {/* 5. RAISERS DIRECTORY & BIOSECURITY REPORT VIEWS */}
        {/* ========================================================================= */}
        {documentType === 'directory' && (
          <ReportWorkspace
            reportId="raisers-directory"
            storageScope={reportStorageScope}
            title="Swine Raisers Directory"
            subtitle={`${selectedBarangayScope === 'all' ? 'All barangays' : `Barangay ${selectedBarangayScope}`} • based on saved registry records`}
            headerLines={['Republic of the Philippines • Department of Agriculture', 'Municipality of Hinunangan • Province of Southern Leyte', 'Office of the Municipal Agriculturist']}
            columns={directoryColumns}
            rows={directoryRows}
            defaultSettings={{ paper: 'folio', orientation: 'portrait', margins: 'normal', density: 'standard' }}
            fileName={`Swine-Raisers-Directory-${scopeLabel}`}
            canEdit={isUserAdmin || Boolean(userAssignedBarangay)}
            summary={directorySummary}
            signatories={reportSignatories}
            logos={exportLogos}
            emptyText="No registered raisers match the current filters."
            onNotice={message => { setExportNotice(message); setTimeout(() => setExportNotice(null), 3500); }}
            renderHeader={() => (
              <div className="space-y-1 border-b border-stone-300 pb-3 text-center font-sans">
                <PrintLogoRow className="mb-1" sizeClass="h-12 w-12" fallback={
                  <div className="mb-1 flex items-center justify-center gap-3">
                    <SealDA className="h-12 w-12" /><SealMunicipality className="h-12 w-12" />
                  </div>
                } />
                <p className="text-[10px] font-semibold uppercase text-stone-600">Municipality of Hinunangan • Province of Southern Leyte</p>
                <h3 className="text-base font-black uppercase text-slate-900">Swine Raisers Directory</h3>
                <p className="text-[10px] text-stone-500">{selectedBarangayScope === 'all' ? 'All barangays' : `Barangay ${selectedBarangayScope}`} • based on saved registry records</p>
              </div>
            )}
          />
        )}

        {documentType === 'biosecurity_report' && (
          <ReportWorkspace
            reportId="biosecurity-report"
            storageScope={reportStorageScope}
            title="Official Biosecurity Audit & ASF Surveillance Compliance Report"
            subtitle={`Coverage: ${selectedBarangayScope === 'all' ? 'All listed barangays' : `Barangay ${selectedBarangayScope}`} • Based on saved registry records`}
            headerLines={['Republic of the Philippines • Department of Agriculture • Region VIII', 'Office of the Municipal Agriculturist', 'Municipality of Hinunangan, Province of Southern Leyte']}
            columns={biosecurityColumns}
            rows={biosecurityRows}
            defaultSettings={{ paper: 'folio', orientation: 'landscape', margins: 'normal', density: 'standard' }}
            fileName={`Biosecurity-ASF-Audit-${scopeLabel}`}
            canEdit={isUserAdmin || Boolean(userAssignedBarangay)}
            summary={biosecuritySummary}
            note="Counts come from saved registry records only; this report does not infer area-wide ASF status."
            signatories={reportSignatories}
            logos={exportLogos}
            emptyText="No barangays in the selected scope."
            onNotice={message => { setExportNotice(message); setTimeout(() => setExportNotice(null), 3500); }}
            renderHeader={() => (
              <div className="space-y-1 border-b border-stone-300 pb-3 text-center font-sans">
                <PrintLogoRow className="mb-1" sizeClass="h-12 w-12" fallback={
                  <div className="mb-1 flex items-center justify-center gap-3">
                    <SealDA className="h-12 w-12" /><SealMunicipality className="h-12 w-12" /><SealBagongPilipinas className="h-12 w-12" />
                  </div>
                } />
                <p className="text-[10px] font-semibold uppercase text-stone-600">Republic of the Philippines • Department of Agriculture • Region VIII</p>
                <h2 className="text-sm font-black uppercase tracking-wide text-stone-900">Office of the Municipal Agriculturist</h2>
                <p className="text-[10px] font-bold text-stone-700">Municipality of Hinunangan, Province of Southern Leyte</p>
                <h1 className="pt-1 text-base font-black uppercase text-emerald-900">Official Biosecurity Audit &amp; ASF Surveillance Compliance Report</h1>
                <p className="text-[10px] font-semibold text-stone-500">Coverage: {selectedBarangayScope === 'all' ? 'All listed barangays' : `Barangay ${selectedBarangayScope}`} • Based on saved registry records</p>
              </div>
            )}
          />
        )}
      </div>

      {/* Dynamic Certificate Template Editor & Customizer Modal */}
      {isTemplateEditorOpen && (
        <CertificateEditorDialog onClose={() => setIsTemplateEditorOpen(false)}>
        <CertificateTemplateEditor
          initialTemplate={editingTemplate}
          userRole={currentUser?.role}
          assignedBarangay={userAssignedBarangay}
          onClose={() => setIsTemplateEditorOpen(false)}
          onSave={async savedTemplate => {
            const persisted = await moduleDataApi.save<CertificateTemplate>('certificate_templates', savedTemplate);
            setTemplates(previous => [persisted, ...previous.filter(template => template.id !== persisted.id)]);
            setSelectedTemplateId(persisted.id);
            setLatestSavedTemplate(persisted);
            setIsTemplateEditorOpen(false);
            setExportNotice(`Template "${persisted.name}" saved successfully!`);
            setTimeout(() => setExportNotice(null), 3500);
            void loadTemplates();
            return persisted;
          }}
        />
        </CertificateEditorDialog>
      )}

      <PrintLogoManager isOpen={isPrintLogoManagerOpen} onClose={() => setIsPrintLogoManagerOpen(false)} canEdit={isUserAdmin} />

      {/* Create / Edit Certificate Modal */}
      <CreateCertificateModal
        isOpen={isCreateCertModalOpen}
        onClose={() => {
          setIsCreateCertModalOpen(false);
          setCertificateToEdit(null);
          setCertificateDraftFromRecord(null);
        }}
        // Role scope only (not the report's barangay filter), so the chosen farmer is always listed.
        swineList={roleScopedSwineList}
        barangays={barangays}
        currentUser={currentUser}
        onCertificateIssued={handleCertificateIssuedFromModal}
        canCreateTemplate={canEditTemplates}
        onCreateTemplate={() => {
          setEditingTemplate(undefined);
          setIsTemplateEditorOpen(true);
        }}
        latestSavedTemplate={latestSavedTemplate}
        previewTemplateId={selectedTemplateId}
        initialData={certificateToEdit || certificateDraftFromRecord || certificateDraftFromPreview}
      />

      {/* Signatories Edit Modal */}
      {isSignatoryModalOpen && (
        <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-in fade-in duration-150">
          <div className="bg-white max-w-2xl w-full rounded-2xl p-6 shadow-2xl border border-stone-200 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div className="flex items-center gap-2">
                <Edit3 className="w-5 h-5 text-blue-700" />
                <h3 className="text-base font-black text-slate-900">
                  Edit Signatories & Official Parameters
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsSignatoryModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={e => {
                e.preventDefault();
                setIsSignatoryModalOpen(false);
                setExportNotice('Signatories and document headers updated successfully!');
                setTimeout(() => setExportNotice(null), 3000);
              }}
              className="space-y-4 text-xs"
            >
              <div className="space-y-2 bg-slate-50 p-3.5 rounded-xl border border-stone-200">
                <span className="font-extrabold text-slate-800 uppercase">
                  1. Prepared by (Field Operator / BBO)
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-600 mb-1">
                      Officer Name
                    </label>
                    <input
                      type="text"
                      value={preparedByName}
                      onChange={e => setPreparedByName(e.target.value)}
                      className="w-full bg-white border border-stone-300 rounded-lg p-2 font-bold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-600 mb-1"><InterfaceText source="Official Position Title" /></label>
                    <input
                      type="text"
                      value={preparedByTitle}
                      onChange={e => setPreparedByTitle(e.target.value)}
                      className="w-full bg-white border border-stone-300 rounded-lg p-2 font-bold text-slate-900"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-2 bg-slate-50 p-3.5 rounded-xl border border-stone-200">
                <span className="font-extrabold text-slate-800 uppercase">
                  2. Verified by (Municipal Agriculturist)
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-600 mb-1">
                      MAO Officer Name
                    </label>
                    <input
                      type="text"
                      value={verifiedByName}
                      onChange={e => setVerifiedByName(e.target.value)}
                      className="w-full bg-white border border-stone-300 rounded-lg p-2 font-bold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-600 mb-1"><InterfaceText source="Official Position Title" /></label>
                    <input
                      type="text"
                      value={verifiedByTitle}
                      onChange={e => setVerifiedByTitle(e.target.value)}
                      className="w-full bg-white border border-stone-300 rounded-lg p-2 font-bold text-slate-900"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-2 bg-slate-50 p-3.5 rounded-xl border border-stone-200">
                <span className="font-extrabold text-slate-800 uppercase">
                  3. Approved by (Municipal Mayor)
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-600 mb-1">
                      Mayor / Executive Name
                    </label>
                    <input
                      type="text"
                      value={approvedByName}
                      onChange={e => setApprovedByName(e.target.value)}
                      className="w-full bg-white border border-stone-300 rounded-lg p-2 font-bold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-600 mb-1"><InterfaceText source="Official Position Title" /></label>
                    <input
                      type="text"
                      value={approvedByTitle}
                      onChange={e => setApprovedByTitle(e.target.value)}
                      className="w-full bg-white border border-stone-300 rounded-lg p-2 font-bold text-slate-900"
                    />
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsSignatoryModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-stone-600 hover:bg-stone-100 font-bold cursor-pointer"
                ><InterfaceText source="Cancel" /></button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-bold cursor-pointer shadow-sm"
                ><InterfaceText source="Save Changes" /></button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Certificate Confirmation Modal */}
      {certToDelete && (
        <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-in fade-in duration-150">
          <div className="bg-white max-w-md w-full rounded-2xl p-6 shadow-2xl border border-rose-200 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-black text-slate-900">Delete Issued Certificate?</h3>
                <p className="text-xs text-slate-500">This action will remove the archived certificate from the registry.</p>
              </div>
            </div>

            <div className="bg-slate-50 p-3.5 rounded-xl border border-stone-200 text-xs space-y-1">
              <p className="font-bold text-slate-800">
                Cert No: <span className="font-mono text-blue-700">{certToDelete.certificateNo}</span>
              </p>
              <p className="font-semibold text-slate-700"><InterfaceText source="Farmer:" /><span className="uppercase">{certToDelete.farmerName}</span>
              </p>
              <p className="text-slate-500"><InterfaceText source="Barangay:" />{certToDelete.farmerBarangay || certToDelete.issuingBarangay || 'N/A'} • OR No: {certToDelete.orNumber || 'N/A'}
              </p>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCertToDelete(null)}
                className="px-4 py-2 rounded-xl text-stone-600 hover:bg-stone-100 font-bold text-xs cursor-pointer"
              ><InterfaceText source="Cancel" /></button>
              <button
                type="button"
                onClick={() => {
                  handleDeleteCertificate(certToDelete.certificateNo);
                  setCertToDelete(null);
                }}
                className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs cursor-pointer shadow-sm"
              ><InterfaceText source="Confirm Delete" /></button>
            </div>
          </div>
        </div>
      )}

      {/* Security Access Denied Modal */}
      {accessDeniedMessage && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-white rounded-3xl border border-rose-200 shadow-2xl max-w-md w-full p-6 text-center space-y-4 animate-in zoom-in-95">
            <div className="w-16 h-16 rounded-2xl bg-rose-100 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto shadow-inner">
              <ShieldAlert className="w-9 h-9" />
            </div>
            <div>
              <span className="text-[11px] font-black uppercase tracking-widest text-rose-600 block mb-1">
                Security Restriction • 403 Forbidden
              </span>
              <h3 className="text-lg font-black text-slate-900">
                Barangay Jurisdiction Access Denied
              </h3>
              <p className="text-xs text-slate-600 mt-2 leading-relaxed">
                {accessDeniedMessage}
              </p>
            </div>
            <div className="p-3.5 bg-slate-50 rounded-xl border border-stone-200 text-[11px] text-slate-600 text-left leading-relaxed">
              <strong>Official Notice:</strong> Under Hinunangan Municipal Ordinance No. 2025-59, Barangay Focal Officers are strictly restricted to accessing records of their assigned barangay. Cross-barangay registry inspections are strictly reserved for Municipal Agriculture Administrators.
            </div>
            <button
              type="button"
              onClick={() => setAccessDeniedMessage(null)}
              className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs transition cursor-pointer shadow-sm"
            >
              Acknowledge & Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
};