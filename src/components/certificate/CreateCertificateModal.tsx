import { LocalizedFeedback } from '../../i18n/LocalizedFeedback';
import { InterfaceText, translateInterfaceText } from '../../i18n/interfaceText';
import React, { useState, useEffect, useMemo } from 'react';
import {
  FileText,
  Plus,
  X,
  Check,
  Printer,
  Sparkles,
  User,
  MapPin,
  Calendar,
  DollarSign,
  Tag,
  ShieldCheck,
  FileCheck,
  ChevronRight,
  Eye,
  Building2,
  Sliders,
  Layers,
  Trash2,
} from 'lucide-react';
import { Barangay, SwineRecord, UserAccount, IssuedCertificate, CertificateTemplate } from '../../types';
import { DynamicCertificateView } from './DynamicCertificateView';
import { certificatesApi, moduleDataApi } from '../../services/api';
import { replaceTemplatePlaceholders } from '../../utils/templateReplacer';
import { isCertificateTemplateIssuable, pickCertificateTemplate } from '../../utils/certificateTemplateFilters';
import { adaptTemplatesToBarangay, adaptTemplateToBarangay, missingBarangayDetails } from '../../utils/certificateTemplateReuse';
import { calculateSwineAge } from '../../utils/swineRegistryLogic';
import { InfoHint } from '../common/InfoHint';

interface CreateCertificateModalProps {
  isOpen: boolean;
  onClose: () => void;
  swineList: SwineRecord[];
  barangays: Barangay[];
  currentUser: UserAccount | null;
  onCertificateIssued: (cert: IssuedCertificate, printNow?: boolean) => void;
  canCreateTemplate: boolean;
  onCreateTemplate: () => void;
  latestSavedTemplate?: CertificateTemplate | null;
  /** Template shown in the preview behind this form; the form starts with it. */
  previewTemplateId?: string;
  initialData?: any;
}

const getFarmerKey = (swine: SwineRecord) =>
  `${swine.barangay.trim().toLowerCase()}::${swine.farmerId || swine.farmerName.trim().toLowerCase()}`;

const CERTIFICATE_REGISTRY_DATA_KEYS = new Set([
  'resident_name', 'farmer_name', 'farmer_address', 'barangay', 'municipality', 'province',
  'number_of_pigs', 'heads', 'swine_identification', 'buyer_name', 'buyer_address',
  'destination', 'transport_origin', 'price_per_kilo', 'purpose', 'date_issued', 'issue_date',
  'or_number', 'amount_paid', 'issued_at', 'certificate_number', 'punong_barangay',
  'association_name', 'farmer_age_civil_status', 'swine_age', 'female_count', 'male_count',
  'color_description', 'animal_type',
]);

const PLACEHOLDER_LABELS: Record<string, string> = {
  farmer_name: 'Farmer name', resident_name: 'Farmer name', farmer_address: 'Farmer address', barangay: 'Barangay',
  number_of_pigs: 'Swine selected', heads: 'Swine selected', number_of_pigs_words: 'Swine selected',
  swine_identification: 'Swine selected', buyer_name: 'Buyer name', buyer_address: 'Buyer address',
  destination: 'Destination', price_per_kilo: 'Price', purpose: 'Purpose', or_number: 'O.R. number',
  amount_paid: 'Amount paid', swine_age: 'Swine age', female_count: 'Female count', male_count: 'Male count',
  color_description: 'Colour / breed', association_name: 'Association', farmer_age_civil_status: 'Civil status / age',
  date_issued: 'Date issued', issue_date: 'Date issued', date_issued_long: 'Date issued',
};
const AUTOMATIC_PLACEHOLDERS = new Set(['municipality', 'province', 'certificate_number', 'issued_at', 'transport_origin', 'punong_barangay', 'total_price', 'animal_type']);

/** Placeholders written in a template's text, e.g. {{purok}} → purok. */
export function templatePlaceholderKeys(text: string | undefined): string[] {
  return Array.from(new Set(Array.from((text || '').matchAll(/\{\{\s*([\w.-]+)\s*\}\}/g), match => match[1].toLowerCase())));
}

const labelForKey = (key: string) => PLACEHOLDER_LABELS[key]
  || key.replace(/[_.-]+/g, ' ').replace(/\bctc\b/i, 'CTC').replace(/\bno\b/i, 'No.').replace(/^\w/, letter => letter.toUpperCase());

export const CreateCertificateModal: React.FC<CreateCertificateModalProps> = ({
  isOpen,
  onClose,
  swineList,
  barangays,
  currentUser,
  onCertificateIssued,
  canCreateTemplate,
  onCreateTemplate,
  latestSavedTemplate,
  previewTemplateId,
  initialData,
}) => {
  const [allTemplates, setAllTemplates] = useState<CertificateTemplate[]>([]);
  const [isLoadingTemplates, setIsLoadingTemplates] = useState(false);
  const [templateLoadAttempt, setTemplateLoadAttempt] = useState(0);
  const isEditMode = Boolean(initialData?.id || initialData?.certificateNo || initialData?.controlNumber);
  const [saveError, setSaveError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const [selectedBarangay, setSelectedBarangay] = useState<string>(
    initialData?.barangay || currentUser?.assignedBarangay || barangays[0]?.name || ''
  );

  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(initialData?.templateId || '');

  // Every template serves every barangay, shown with the barangay's own name, seal and officials.
  const barangayTemplates = useMemo(
    () => adaptTemplatesToBarangay(allTemplates.filter(isCertificateTemplateIssuable), selectedBarangay),
    [allTemplates, selectedBarangay],
  );
  const activeTemplate = useMemo(() => {
    const saved = (
      allTemplates.find(template => template.id === selectedTemplateId) ||
      (initialData?.templateSnapshot?.id === selectedTemplateId
        ? (initialData.templateSnapshot as CertificateTemplate)
        : null)
    );
    return saved && adaptTemplateToBarangay(saved, selectedBarangay, allTemplates);
  }, [allTemplates, selectedTemplateId, selectedBarangay, initialData?.templateSnapshot]);

  useEffect(() => {
    if (!latestSavedTemplate) return;
    setAllTemplates(previous => [
      latestSavedTemplate,
      ...previous.filter(template => template.id !== latestSavedTemplate.id),
    ]);
    setSelectedTemplateId(latestSavedTemplate.id);
    setSaveError('');
  }, [latestSavedTemplate]);

  const initialSwineRecord = swineList.find(s => s.barangay === selectedBarangay) || swineList[0];
  const [selectedFarmerId, setSelectedFarmerId] = useState(initialSwineRecord?.farmerId || '');

  // Form Field States
  const [farmerName, setFarmerName] = useState<string>(
    initialData?.farmerName || initialSwineRecord?.farmerName || ''
  );
  const [associationName, setAssociationName] = useState<string>(
    initialData?.associationName || ''
  );
  const [farmerAgeCivilStatus, setFarmerAgeCivilStatus] = useState<string>(
    initialData?.farmerAgeCivilStatus || ''
  );
  const [farmerAddress, setFarmerAddress] = useState<string>(
    initialData?.farmerAddress || initialSwineRecord?.farmerAddress || ''
  );
  const [buyerName, setBuyerName] = useState<string>(
    initialData?.buyerName || ''
  );
  const [buyerAddress, setBuyerAddress] = useState<string>(
    initialData?.buyerAddress || ''
  );
  const [destination, setDestination] = useState<string>(
    initialData?.destination || ''
  );
  const [purpose, setPurpose] = useState<string>(
    initialData?.purpose || ''
  );
  const [swineAge, setSwineAge] = useState<string>(() => {
    if (initialData?.swineAge) return initialData.swineAge;
    if (initialData?.computedAgeLabel) return initialData.computedAgeLabel;
    const dob = initialData?.birthDate || initialData?.dateOfBirth || initialData?.date_of_birth || initialData?.dob;
    if (dob) {
      const calc = calculateSwineAge(dob);
      if (calc.hasDob) return calc.display;
    }
    return '';
  });
  const [femaleCount, setFemaleCount] = useState<string | number>(
    initialData?.femaleCount ?? (initialData?.gender === 'female' ? 1 : 0)
  );
  const [maleCount, setMaleCount] = useState<string | number>(
    initialData?.maleCount ?? (initialData?.gender === 'male' || initialData?.gender === 'castrated' ? 1 : 0)
  );
  const [colorDescription, setColorDescription] = useState<string>(
    initialData?.colorDescription || (initialData?.breed || '')
  );
  const [priceDescription, setPriceDescription] = useState<string>(
    initialData?.priceDescription || (initialData?.estimatedPricePhp ? `₱${initialData.estimatedPricePhp.toLocaleString()}` : '')
  );
  const [orNumber, setOrNumber] = useState<string>(
    initialData?.orNumber || ''
  );
  const [amountPaid, setAmountPaid] = useState<string | number>(
    initialData?.amountPaid ?? ''
  );
  const [issueDate, setIssueDate] = useState<string>(
    initialData?.issueDate || new Date().toISOString().substring(0, 10)
  );
  const [customFieldValues, setCustomFieldValues] = useState<Record<string, string>>({});
  const [selectedSwineIds, setSelectedSwineIds] = useState<string[]>(() => {
    if (Array.isArray(initialData?.swineIds)) return initialData.swineIds;
    if (initialData?.swineId) return [initialData.swineId];
    return initialSwineRecord
      ? swineList.filter(s => getFarmerKey(s) === getFarmerKey(initialSwineRecord)).map(s => s.id)
      : [];
  });
  const farmerSwineRecords = swineList.filter(swine =>
    swine.barangay.trim().toLowerCase() === selectedBarangay.trim().toLowerCase() &&
    (selectedFarmerId
      ? swine.farmerId === selectedFarmerId
      : swine.farmerName.trim().toLowerCase() === farmerName.trim().toLowerCase())
  );
  const selectedSwineRecords = farmerSwineRecords.filter(swine => selectedSwineIds.includes(swine.id));
  const selectedFarmerRecord = swineList.find(swine => selectedSwineIds.includes(swine.id));
  const availableFarmers = Array.from(
    new Map(swineList.map(swine => [getFarmerKey(swine), swine])).values()
  );

  // Modal active tab: 'form' | 'preview'
  const [activeTab, setActiveTab] = useState<'form' | 'preview'>('form');

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    setIsLoadingTemplates(true);
    setSaveError('');
    setAllTemplates([]);
    moduleDataApi
      .get<CertificateTemplate[]>('certificate_templates')
      .then(templates => {
        if (!active) return;
        setAllTemplates(templates);
        const persistedSelection = templates.find(template => template.id === initialData?.templateId);
        const snapshotSelection =
          initialData?.templateSnapshot?.id === initialData?.templateId
            ? (initialData.templateSnapshot as CertificateTemplate)
            : undefined;
        if (initialData?.templateId) {
          setSelectedTemplateId(persistedSelection?.id || snapshotSelection?.id || initialData.templateId);
          if (!persistedSelection && !snapshotSelection) {
            setSaveError(
              'The template used by this issued certificate is no longer available. Its saved certificate details will not be replaced with another template.'
            );
          }
        } else {
          const selectedScope = (
            initialData?.barangay ||
            initialData?.farmerBarangay ||
            currentUser?.assignedBarangay ||
            barangays[0]?.name ||
            ''
          );
          const previewed = templates.find(template => template.id === previewTemplateId && isCertificateTemplateIssuable(template));
          setSelectedTemplateId((previewed || pickCertificateTemplate(templates, selectedScope))?.id || '');
        }
      })
      .catch(error => {
        if (active) setSaveError(error instanceof Error ? error.message : 'Unable to load certificate templates from database.');
      })
      .finally(() => {
        if (active) setIsLoadingTemplates(false);
      });
    return () => {
      active = false;
    };
  }, [
    isOpen,
    initialData?.templateId,
    initialData?.barangay,
    initialData?.farmerBarangay,
    currentUser?.assignedBarangay,
    barangays[0]?.name,
    templateLoadAttempt,
  ]);

  useEffect(() => {
    if (!isOpen || !initialData) return;
    if (initialData.barangay || initialData.farmerBarangay) {
      const draftBarangay = initialData.barangay || initialData.farmerBarangay;
      setSelectedBarangay(draftBarangay);
      // Opened for a barangay without a farmer: do not keep one from another barangay.
      if (!initialData.farmerName && isFarmerFromAnotherBarangay(draftBarangay)) clearFarmer();
    }
    if (initialData.templateId) setSelectedTemplateId(initialData.templateId);
    if (initialData.farmerName) setFarmerName(initialData.farmerName);
    if (initialData.associationName) setAssociationName(initialData.associationName);
    if (initialData.farmerAgeCivilStatus) setFarmerAgeCivilStatus(initialData.farmerAgeCivilStatus);
    if (initialData.farmerAddress) setFarmerAddress(initialData.farmerAddress);
    if (initialData.buyerName) setBuyerName(initialData.buyerName);
    if (initialData.buyerAddress) setBuyerAddress(initialData.buyerAddress);
    if (initialData.destination || initialData.destinationMunicipality || initialData.destinationBarangay) {
      setDestination(initialData.destination || initialData.destinationMunicipality || initialData.destinationBarangay || '');
    }
    if (initialData.purpose) setPurpose(initialData.purpose);
    if (initialData.swineAge) setSwineAge(initialData.swineAge);
    if (initialData.femaleCount !== undefined) setFemaleCount(initialData.femaleCount);
    if (initialData.maleCount !== undefined) setMaleCount(initialData.maleCount);
    if (initialData.colorDescription) setColorDescription(initialData.colorDescription);
    if (initialData.priceDescription) setPriceDescription(initialData.priceDescription);
    if (initialData.orNumber) setOrNumber(initialData.orNumber);
    if (initialData.amountPaid !== undefined) setAmountPaid(initialData.amountPaid);
    if (initialData.issueDate) setIssueDate(initialData.issueDate);
    const savedSwineIds = Array.isArray(initialData.swineIds)
      ? initialData.swineIds
      : initialData.swineId
        ? [initialData.swineId]
        : [];
    if (savedSwineIds.length > 0) setSelectedSwineIds(savedSwineIds);
    const savedSwine = swineList.find(sw => savedSwineIds.includes(sw.id));
    // Always follow the saved swine's farmer; a farmer without an ID is matched by name.
    if (savedSwineIds.length > 0 || initialData.farmerId) setSelectedFarmerId(savedSwine?.farmerId || initialData.farmerId || '');
    if (!savedSwineIds.length && initialData.farmerName) {
      // Only the farmer is known: select that farmer's registered swine in the barangay.
      const barangayName = String(initialData.barangay || initialData.farmerBarangay || '').trim().toLowerCase();
      const name = String(initialData.farmerName).trim().toLowerCase();
      const records = swineList.filter(sw =>
        (!barangayName || sw.barangay.trim().toLowerCase() === barangayName) &&
        (initialData.farmerId ? sw.farmerId === initialData.farmerId : sw.farmerName.trim().toLowerCase() === name));
      setSelectedFarmerId(records[0]?.farmerId || initialData.farmerId || '');
      setSelectedSwineIds(records.map(sw => sw.id));
      if (initialData.femaleCount === undefined) setFemaleCount(records.filter(sw => sw.gender === 'female').length);
      if (initialData.maleCount === undefined) setMaleCount(records.filter(sw => sw.gender === 'male' || sw.gender === 'castrated').length);
    }
  }, [isOpen, initialData]);

  useEffect(() => {
    if (!selectedBarangay && barangays.length > 0) setSelectedBarangay(barangays[0].name);
  }, [barangays, selectedBarangay]);

  // When barangay changes, switch to its template; without one, keep the current template.
  const changeBarangay = (barangay: string) => {
    if (barangay === selectedBarangay) return;
    setSelectedBarangay(barangay);
    if (!initialData?.templateId) {
      setSelectedTemplateId(current => pickCertificateTemplate(allTemplates, barangay, current)?.id || current);
    }
  };

  const clearFarmer = () => {
    setFarmerName('');
    setSelectedFarmerId('');
    setFarmerAddress('');
    setSelectedSwineIds([]);
    setFemaleCount(0);
    setMaleCount(0);
    setSwineAge('');
  };
  const isFarmerFromAnotherBarangay = (barangay: string) => {
    const swine = swineList.find(record => selectedSwineIds.includes(record.id));
    return Boolean(swine) && swine!.barangay.trim().toLowerCase() !== barangay.trim().toLowerCase();
  };

  // When farmer is selected from swine list
  const handleFarmerSelect = (farmerKey: string) => {
    const selectedFarmer = swineList.find(s => getFarmerKey(s) === farmerKey);
    if (!selectedFarmer) {
      clearFarmer();
      return;
    }
    setFarmerName(selectedFarmer.farmerName);
    setSelectedFarmerId(selectedFarmer.farmerId || '');
    const farmerRecords = swineList.filter(s => getFarmerKey(s) === farmerKey);
    if (farmerRecords.length > 0) {
      changeBarangay(farmerRecords[0].barangay || selectedBarangay);
      setFarmerAddress(farmerRecords[0].farmerAddress || '');
      setSelectedSwineIds(farmerRecords.map(record => record.id));
      const females = farmerRecords.filter(s => s.gender === 'female').length;
      const males = farmerRecords.filter(s => s.gender === 'male').length;
      setFemaleCount(females);
      setMaleCount(males);
      setSwineAge('');
      const dob = farmerRecords[0].birthDate || farmerRecords[0].dateOfBirth || farmerRecords[0].date_of_birth || farmerRecords[0].dob;
      if (dob) {
        const calc = calculateSwineAge(dob);
        if (calc.hasDob) {
          setSwineAge(calc.display);
        }
      }
    }
  };

  const handleSwineSelection = (swineId: string, checked: boolean) => {
    const nextIds = checked
      ? [...selectedSwineIds, swineId]
      : selectedSwineIds.filter(id => id !== swineId);
    setSelectedSwineIds(nextIds);
    const selected = farmerSwineRecords.filter(sw => nextIds.includes(sw.id));
    setFemaleCount(selected.filter(sw => sw.gender === 'female').length);
    setMaleCount(selected.filter(sw => sw.gender === 'male' || sw.gender === 'castrated').length);
  };

  if (!isOpen) return null;

  if (!activeTemplate) {
    return (
      <div role="alert" className="fixed inset-0 z-50 grid place-items-center bg-slate-950/70 p-4 text-white">
        <div className="max-w-md space-y-4 rounded-lg bg-slate-900 p-6">
          <p>
            {isLoadingTemplates
              ? 'Loading certificate templates from database...'
              : saveError || (allTemplates.length > 0
                ? 'The saved certificate templates are still drafts. Open "Customize template & logos" and tick "Approved for certificate issuance".'
                : 'No certificate templates are available.')}
          </p>
          {!isLoadingTemplates && canCreateTemplate && (
            <button
              type="button"
              onClick={onCreateTemplate}
              className="rounded bg-emerald-600 px-3 py-2 font-semibold hover:bg-emerald-500"
            >
              Create Certificate Template
            </button>
          )}
          {!isLoadingTemplates && saveError && (
            <button
              type="button"
              onClick={() => setTemplateLoadAttempt(attempt => attempt + 1)}
              className="rounded border border-white/30 px-3 py-2 font-semibold hover:bg-white/10"
            >
              Retry loading templates
            </button>
          )}
          <button type="button" onClick={onClose} className="rounded border border-white/30 px-3 py-2"><InterfaceText source="Close" /></button>
        </div>
      </div>
    );
  }

  const blankBarangayDetails = missingBarangayDetails(activeTemplate);

  // Active compiled data context for preview and placeholder replacement
  const activeDataContext: Record<string, string | number> = {
    resident_name: farmerName,
    farmer_name: farmerName,
    barangay: selectedBarangay,
    municipality: 'Hinunangan',
    province: 'Southern Leyte',
    association_name: associationName,
    farmer_age_civil_status: farmerAgeCivilStatus,
    farmer_address: farmerAddress,
    buyer_name: buyerName,
    buyer_address: buyerAddress,
    destination: destination,
    transport_origin: selectedBarangay,
    number_of_pigs: selectedSwineRecords.length,
    heads: selectedSwineRecords.length,
    swine_identification: selectedSwineRecords
      .map(sw => sw.pigIdTag?.trim() || sw.earTagNo?.trim() || '')
      .filter(Boolean)
      .join(', '),
    certificate_number: initialData?.certificateNo || initialData?.controlNumber || 'Assigned when saved',
    punong_barangay: activeTemplate.signatories.find(signatory =>
      signatory.position?.toLowerCase().includes('punong') || signatory.section === 'certified_by')?.name || '—',
    swine_age: swineAge,
    female_count: femaleCount,
    male_count: maleCount,
    color_description: colorDescription,
    price_per_kilo: priceDescription,
    purpose,
    or_number: orNumber,
    amount_paid: amountPaid,
    date_issued: issueDate,
    issue_date: issueDate,
    issued_at: `Barangay ${selectedBarangay}, Hinunangan, Southern Leyte`,
    ...customFieldValues,
  };
  activeTemplate.templateFields?.forEach(field => {
    if ((activeDataContext[field.key] === undefined || activeDataContext[field.key] === '') && field.defaultValue) {
      activeDataContext[field.key] = field.defaultValue;
    }
  });
  // Every {{placeholder}} the template text uses gets an input, so nothing prints as raw {{...}}.
  const usedPlaceholders = templatePlaceholderKeys(`${activeTemplate.bodyTemplate || ''}\n${activeTemplate.noteText || ''}`);
  const extraTemplateFields = [
    ...(activeTemplate.templateFields || []).filter(field => !CERTIFICATE_REGISTRY_DATA_KEYS.has(field.key)),
    ...usedPlaceholders
      .filter(key => !CERTIFICATE_REGISTRY_DATA_KEYS.has(key) && !AUTOMATIC_PLACEHOLDERS.has(key) && !PLACEHOLDER_LABELS[key])
      .filter(key => !(activeTemplate.templateFields || []).some(field => field.key.toLowerCase() === key))
      .map(key => ({ key, label: labelForKey(key), required: false, defaultValue: '' })),
  ];
  const isBlankValue = (value: unknown) => value === undefined || value === null || String(value).trim() === '' || String(value).trim() === '—' || (typeof value === 'number' && value === 0);
  // What this template needs, and which of those are still empty (shown as a checklist).
  const neededDetails = Array.from(new Map(usedPlaceholders
    .filter(key => !AUTOMATIC_PLACEHOLDERS.has(key))
    .map(key => {
      const label = labelForKey(key);
      const value = ['number_of_pigs', 'heads', 'number_of_pigs_words', 'swine_identification'].includes(key)
        ? selectedSwineRecords.length
        : activeDataContext[key];
      return [label, { label, done: !isBlankValue(value) }] as const;
    })).values());
  if (activeTemplate.receipt?.showReceiptBox) {
    neededDetails.push({ label: 'O.R. number', done: Boolean(orNumber.trim()) }, { label: 'Amount paid', done: amountPaid !== '' && Number.isFinite(Number(amountPaid)) });
  }
  const missingDetails = Array.from(new Map(neededDetails.filter(item => !item.done).map(item => [item.label, item])).values());

  const handleArchiveCertificate = async () => {
    const certRef = initialData?.controlNumber || initialData?.certificateNo || initialData?.id;
    if (!certRef) return;
    if (!confirm(`Are you sure you want to archive / delete certificate #${certRef}?`)) return;
    setIsDeleting(true);
    setSaveError('');
    try {
      await certificatesApi.archive(certRef);
      onClose();
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Unable to archive certificate in database.');
    } finally {
      setIsDeleting(false);
    }
  };

  const handleSaveAndIssue = async (andPrint = false) => {
    setSaveError('');
    if (activeTab !== 'preview') {
      setActiveTab('preview');
      setSaveError('Review the populated certificate preview before issuing.');
      return;
    }
    if (!farmerName.trim() || !selectedBarangay) {
      setSaveError('Choose the farmer under "Quick Select Registered Raiser" before issuing.');
      setActiveTab('form');
      return;
    }
    if (selectedSwineRecords.length < 1) {
      setSaveError(farmerSwineRecords.length
        ? 'Tick at least one swine under "Registered swine to include" before issuing.'
        : `No registered swine of ${farmerName.trim()} were found in Barangay ${selectedBarangay}. Choose the farmer under "Quick Select Registered Raiser".`);
      setActiveTab('form');
      return;
    }
    if (!barangays.some(barangay => barangay.name === selectedBarangay)) {
      setSaveError('Select an active barangay loaded from the database.');
      return;
    }
    if (selectedSwineRecords.some(sw => sw.farmerName.trim().toLowerCase() !== farmerName.trim().toLowerCase())) {
      setSaveError('The selected swine must belong to the displayed farmer.');
      return;
    }
    const missingTemplateFields = (activeTemplate.templateFields || [])
      .filter(field => field.required && field.key !== 'certificate_number')
      .filter(field => {
        const value = activeDataContext[field.key];
        return value === undefined || String(value).trim() === '' || String(value).trim() === '—';
      });
    if (missingTemplateFields.length) {
      setSaveError(`Complete the required template fields: ${missingTemplateFields.map(field => field.label).join(', ')}.`);
      setActiveTab('form');
      return;
    }
    if (!isEditMode && selectedSwineRecords.length === 0) {
      setSaveError('Select a registered farmer with swine records in the selected barangay before issuing.');
      return;
    }
    const receiptRequired = Boolean(activeTemplate.receipt?.showReceiptBox);
    const parsedAmountPaid = amountPaid === '' ? NaN : Number(amountPaid);
    if (receiptRequired && (!orNumber.trim() || !Number.isFinite(parsedAmountPaid) || parsedAmountPaid < 0)) {
      setSaveError('Enter the actual official receipt number and amount before issuing this certificate.');
      return;
    }
    setIsSaving(true);
    try {
      // New certificates get their official sequential number from the server when saved; this
      // provisional token is replaced in every saved field (including the rendered text).
      const certNumber =
        initialData?.certificateNo ||
        initialData?.controlNumber ||
        `PENDING-${crypto.randomUUID()}`;
      const certId = initialData?.id || `cert-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
      const firstPB =
        activeTemplate.signatories.find(s => s.position?.toLowerCase().includes('punong') || s.section === 'certified_by')
          ?.name || '';
      const issueDataContext = {
        ...activeDataContext,
        certificate_number: certNumber,
        punong_barangay: firstPB || '—',
      };
      const renderedBody = replaceTemplatePlaceholders(activeTemplate.bodyTemplate || '', issueDataContext);
      const recordedEarTags = selectedSwineRecords
        .map(swine => swine.pigIdTag?.trim() || swine.earTagNo?.trim() || '')
        .filter(Boolean);

      const firstBBO =
        activeTemplate.signatories.find(s => s.position?.toLowerCase().includes('bbo') || s.section === 'noted_by')
          ?.name || '';

      const certPayload: IssuedCertificate = {
        ...(initialData || {}),
        id: certId,
        certificateNo: certNumber,
        controlNumber: certNumber,
        certificateType: activeTemplate.documentType,
        formatType: 'barangay_cert',
        templateId: activeTemplate.id,
        templateSnapshot: activeTemplate,
        renderedBody: renderedBody,
        swineIds: selectedSwineRecords.map(sw => sw.id),
        swineId: selectedSwineRecords[0]?.id || '',
        earTagNo: initialData?.earTagNo || recordedEarTags.join(', '),
        farmerName,
        farmerAddress,
        farmerBarangay: selectedBarangay,
        issuingBarangay: selectedBarangay,
        buyerName,
        buyerAddress,
        destinationBarangay: destination,
        destinationMunicipality: destination,
        numberOfHeads: selectedSwineRecords.length,
        swineDescription: `${selectedSwineRecords.length} heads of pigs${colorDescription ? ` (${colorDescription})` : ''}`,
        orNumber,
        amountPaid: Number.isFinite(parsedAmountPaid) ? parsedAmountPaid : 0,
        issueDate,
        validUntil: initialData?.validUntil || new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().substring(0, 10),
        punongBarangay: firstPB,
        bboName: firstBBO,
        authorizedBy: firstPB,
        status: initialData?.status || 'active',
        qrVerificationCode: `DA-HN-CERT|${certNumber}|${farmerName}|${selectedBarangay}|${selectedSwineRecords.length}HEADS|BUYER:${buyerName}|OR:${orNumber}|TPL:${activeTemplate.id}`,
        purpose,
        pricePerKg: priceDescription,
        destination,
        inspectedBy: currentUser?.name || firstBBO,
        createdBy: initialData?.createdBy || currentUser?.id,
        certificateData: issueDataContext,
      };

      const savedCertificate = isEditMode
        ? await certificatesApi.update(certId, certPayload)
        : await certificatesApi.create(certPayload);

      onCertificateIssued(savedCertificate, andPrint);
      onClose();
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Unable to save certificate to database.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 z-50 animate-in fade-in duration-150">
      <div className="bg-white max-w-5xl w-full rounded-2xl shadow-2xl border border-stone-200 flex flex-col max-h-[95vh] overflow-hidden">
        {saveError && <div role="alert" className="border-b border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{<LocalizedFeedback value={saveError} />}</div>}
        {blankBarangayDetails.length > 0 && (
          <div role="status" className="border-b border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
            Not saved yet for Barangay {selectedBarangay}: {blankBarangayDetails.join(', ')}. These print blank on the certificate.
          </div>
        )}
        {isLoadingTemplates && <div role="status" className="px-4 py-2 text-xs text-stone-600">Loading templates from database...</div>}

        {/* Header Bar */}
        <div className="px-6 py-4 border-b border-stone-200 flex items-center justify-between bg-slate-900 text-white">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-500/20 border border-blue-400/40 text-blue-300 flex items-center justify-center font-black">
              <FileCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-1.5 min-w-0">
                <h2 className="text-base font-black tracking-tight">
                {isEditMode ? 'Edit Official Barangay Certification' : 'Create & Issue Official Barangay Certification'}
              </h2>
                <InfoHint className="text-slate-400">Dynamic multi-barangay templates • Official layout & header format support</InfoHint>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Form vs Preview Toggle */}
            <div className="flex items-center bg-slate-800 p-1 rounded-xl border border-slate-700">
              <button
                type="button"
                onClick={() => setActiveTab('form')}
                className={`text-xs font-bold px-3 py-1.5 rounded-lg transition cursor-pointer ${
                  activeTab === 'form'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                1. Details Form
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('preview')}
                className={`text-xs font-bold px-3 py-1.5 rounded-lg transition cursor-pointer flex items-center gap-1.5 ${
                  activeTab === 'preview'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>2. Live Document Preview</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-6 bg-slate-100/70">
          {activeTab === 'form' ? (
            <div className="space-y-6 max-w-4xl mx-auto">
              {/* Dynamic Template Selector */}
              <div className="bg-white p-5 rounded-2xl border border-stone-200 shadow-xs space-y-3">
                <div className="flex items-center justify-between border-b border-stone-100 pb-2.5">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-blue-600" />
                    <label className="text-xs font-black uppercase tracking-wider text-slate-800">
                      Select Certificate Template Format
                    </label>
                  </div>
                  <span className="text-[11px] text-slate-500 font-semibold">
                    {barangayTemplates.length} templates available
                  </span>
                </div>
                {canCreateTemplate && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={onCreateTemplate}
                      className="rounded-lg border border-emerald-700 px-3 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-50"
                    >
                      Create reusable template
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {barangayTemplates.map(tpl => {
                    const isSelected = activeTemplate.id === tpl.id;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => setSelectedTemplateId(tpl.id)}
                        className={`p-3.5 rounded-xl border text-left transition cursor-pointer flex flex-col justify-between ${
                          isSelected
                            ? 'border-blue-600 bg-blue-50/90 ring-2 ring-blue-500/20 shadow-xs'
                            : 'border-stone-200 bg-white hover:bg-stone-50'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="text-xs font-bold text-slate-900 leading-snug">
                            {tpl.name}
                          </span>
                          {isSelected && (
                            <span className="w-4 h-4 rounded-full bg-blue-600 text-white flex items-center justify-center text-[10px] shrink-0 ml-1">
                              ✓
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 text-[10px] text-slate-500 pt-1 font-medium">
                          <span className="px-1.5 py-0.5 bg-slate-100 rounded text-slate-700 font-bold uppercase">
                            {tpl.barangay}
                          </span>
                          <span className="capitalize">{tpl.language}</span>
                          <span>• {tpl.signatories?.length || 1} signers</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {neededDetails.length > 0 && (
                <div className={`rounded-2xl border p-4 ${missingDetails.length ? 'border-amber-200 bg-amber-50' : 'border-emerald-200 bg-emerald-50'}`} aria-label="Details this certificate needs">
                  <p className={`text-xs font-black ${missingDetails.length ? 'text-amber-900' : 'text-emerald-900'}`}>
                    {missingDetails.length
                      ? `This certificate still needs ${missingDetails.length} detail${missingDetails.length === 1 ? '' : 's'}`
                      : 'All details this certificate uses are filled in'}
                  </p>
                  <ul className="mt-2 flex flex-wrap gap-1.5">
                    {Array.from(new Map(neededDetails.map(item => [item.label, item])).values()).map(item => (
                      <li key={item.label} className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${item.done ? 'bg-emerald-100 text-emerald-800' : 'bg-white text-amber-900 ring-1 ring-amber-300'}`}>
                        {item.done ? '✓' : '•'} {item.label}
                      </li>
                    ))}
                  </ul>
                  {missingDetails.length > 0 && (
                    <p className="mt-2 text-[11px] text-amber-900">Empty details print as lines to write on. Fill them here to print them typed.</p>
                  )}
                </div>
              )}

              {/* Form Grid 1: Raiser & Barangay */}
              <div className="bg-white p-5 rounded-2xl border border-stone-200 shadow-xs space-y-4">
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-700 border-b border-stone-100 pb-2 flex items-center gap-2">
                  <User className="w-4 h-4 text-blue-600" />
                  <span>1. Raiser / Seller & Barangay Origin</span>
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Barangay of Origin
                    </label>
                    <select
                      value={selectedBarangay}
                      onChange={e => {
                        if (isFarmerFromAnotherBarangay(e.target.value)) clearFarmer();
                        changeBarangay(e.target.value);
                      }}
                      className="w-full bg-slate-50 border border-stone-300 rounded-xl p-2.5 text-xs font-bold text-slate-900 focus:ring-2 focus:ring-blue-500"
                    >
                      {barangays.map(b => (
                        <option key={b.name} value={b.name}>{translateInterfaceText("Barangay")}{b.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Quick Select Registered Raiser (Optional)
                    </label>
                    <select
                      value={selectedFarmerRecord ? getFarmerKey(selectedFarmerRecord) : ''}
                      onChange={e => handleFarmerSelect(e.target.value)}
                      className="w-full bg-slate-50 border border-stone-300 rounded-xl p-2.5 text-xs font-bold text-slate-900 focus:ring-2 focus:ring-blue-500"
                    >
                      <option value="">Select a registered raiser</option>
                      {availableFarmers.map(s => (
                        <option key={getFarmerKey(s)} value={getFarmerKey(s)}>
                          {s.farmerName} — Brgy. {s.barangay}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Farmer / Owner Address
                    </label>
                    <input
                      type="text"
                      value={farmerAddress}
                      onChange={e => setFarmerAddress(e.target.value)}
                      placeholder="Address from the farmer record"
                      className="w-full bg-white border border-stone-300 rounded-xl p-2.5 text-xs font-semibold text-slate-900"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Farmer / Hog Owner Name
                    </label>
                    <input
                      type="text"
                      value={farmerName}
                      onChange={e => setFarmerName(e.target.value)}
                      placeholder="e.g. EDNA TOMBOC"
                      className="w-full bg-white border border-stone-300 rounded-xl p-2.5 text-xs font-bold text-slate-900"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Association / Organization Name (Optional)
                    </label>
                    <input
                      type="text"
                      value={associationName}
                      onChange={e => setAssociationName(e.target.value)}
                      placeholder="e.g. NUEVA ESPERANZA SLP ASS."
                      className="w-full bg-white border border-stone-300 rounded-xl p-2.5 text-xs font-semibold text-slate-900"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Civil Status / Legal Age Description (Bisaya / English)
                    </label>
                    <input
                      type="text"
                      value={farmerAgeCivilStatus}
                      onChange={e => setFarmerAgeCivilStatus(e.target.value)}
                      placeholder="e.g. hingkod ang panu-igon / of legal age"
                      className="w-full bg-white border border-stone-300 rounded-xl p-2.5 text-xs font-semibold text-slate-900"
                    />
                  </div>
                </div>
                {extraTemplateFields.length > 0 && (
                  <div className="grid grid-cols-1 gap-4 border-t border-stone-100 pt-4 sm:grid-cols-2">
                    {extraTemplateFields
                      .map(field => (
                        <div key={field.key}>
                          <label className="mb-1 block text-xs font-bold text-slate-700">
                            {field.label}{field.required && <span className="ml-1 text-rose-600">*</span>}
                          </label>
                          <input
                            type="text"
                            value={customFieldValues[field.key] ?? field.defaultValue ?? ''}
                            onChange={event => setCustomFieldValues(previous => ({
                              ...previous,
                              [field.key]: event.target.value,
                            }))}
                            placeholder={`Enter ${field.label.toLocaleLowerCase()}`}
                            className="w-full rounded-xl border border-stone-300 bg-white p-2.5 text-xs font-semibold text-slate-900"
                          />
                        </div>
                      ))}
                  </div>
                )}
              </div>

              {/* Form Grid 2: Swine Specifications */}
              <div className="bg-white p-5 rounded-2xl border border-stone-200 shadow-xs space-y-4">
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-700 border-b border-stone-100 pb-2 flex items-center gap-2">
                  <Tag className="w-4 h-4 text-emerald-600" />
                  <span>2. Swine Heads & Livestock Description</span>
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Total Heads of Swine
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={selectedSwineRecords.length}
                      readOnly
                      aria-label="Head count from selected registered swine"
                      className="w-full bg-white border border-stone-300 rounded-xl p-2.5 text-xs font-bold text-slate-900"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Age of Swine
                    </label>
                    <input
                      type="text"
                      value={swineAge}
                      onChange={e => setSwineAge(e.target.value)}
                      placeholder="e.g. TULO ( 3 ) ka Buwan"
                      className="w-full bg-white border border-stone-300 rounded-xl p-2.5 text-xs font-semibold text-slate-900"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Color / Breed Description
                    </label>
                    <input
                      type="text"
                      value={colorDescription}
                      onChange={e => setColorDescription(e.target.value)}
                      placeholder="e.g. Assorted (White / Landrace Cross)"
                      className="w-full bg-white border border-stone-300 rounded-xl p-2.5 text-xs font-semibold text-slate-900"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Bajie (Female) Head Count
                    </label>
                    <input
                      type="text"
                      value={femaleCount}
                      onChange={e => setFemaleCount(e.target.value)}
                      placeholder="e.g. 4"
                      className="w-full bg-white border border-stone-300 rounded-xl p-2.5 text-xs font-bold text-slate-900"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Buok (Male) Head Count
                    </label>
                    <input
                      type="text"
                      value={maleCount}
                      onChange={e => setMaleCount(e.target.value)}
                      placeholder="e.g. 3"
                      className="w-full bg-white border border-stone-300 rounded-xl p-2.5 text-xs font-bold text-slate-900"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Price per Kilo / Rate
                    </label>
                    <input
                      type="text"
                      value={priceDescription}
                      onChange={e => setPriceDescription(e.target.value)}
                      placeholder="e.g. ₱170.00 / kilo liveweight"
                      className="w-full bg-white border border-stone-300 rounded-xl p-2.5 text-xs font-semibold text-slate-900"
                    />
                  </div>
                </div>
                <div className="rounded-xl border border-stone-200 bg-stone-50 p-4">
                  <div className="mb-2 flex items-center justify-between gap-3">
                    <p className="text-xs font-bold text-stone-800">Registered swine to include</p>
                    <span className="text-xs font-semibold text-emerald-800">{selectedSwineRecords.length} selected</span>
                  </div>
                  {farmerSwineRecords.length > 0 ? (
                    <div className="grid gap-2 sm:grid-cols-2">
                      {farmerSwineRecords.map(sw => (
                        <label key={sw.id} className="flex items-center gap-2 rounded-lg bg-white p-2 text-xs text-stone-700">
                          <input
                            type="checkbox"
                            checked={selectedSwineIds.includes(sw.id)}
                            onChange={e => handleSwineSelection(sw.id, e.target.checked)}
                          />
                          <span>{sw.pigIdTag || sw.earTagNo || sw.id} — {sw.breed || 'Breed not recorded'}</span>
                        </label>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-stone-500">Select a registered farmer to load swine records.</p>
                  )}
                </div>
              </div>

              {/* Form Grid 3: Buyer & Destination */}
              <div className="bg-white p-5 rounded-2xl border border-stone-200 shadow-xs space-y-4">
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-700 border-b border-stone-100 pb-2 flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-purple-600" />
                  <span>3. Buyer Name & Transit Destination</span>
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Buyer Name / Trading Entity
                    </label>
                    <input
                      type="text"
                      value={buyerName}
                      onChange={e => setBuyerName(e.target.value)}
                      placeholder="e.g. JOVELYN PADOLLO / JJR HOG TRADING"
                      className="w-full bg-white border border-stone-300 rounded-xl p-2.5 text-xs font-bold text-slate-900"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Buyer Address
                    </label>
                    <input
                      type="text"
                      value={buyerAddress}
                      onChange={e => setBuyerAddress(e.target.value)}
                      placeholder="Buyer address"
                      className="w-full bg-white border border-stone-300 rounded-xl p-2.5 text-xs font-semibold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Transport Destination
                    </label>
                    <input
                      type="text"
                      value={destination}
                      onChange={e => setDestination(e.target.value)}
                      placeholder="Destination address"
                      className="w-full bg-white border border-stone-300 rounded-xl p-2.5 text-xs font-semibold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Purpose of Certification
                    </label>
                    <input
                      type="text"
                      value={purpose}
                      onChange={e => setPurpose(e.target.value)}
                      placeholder="Enter the stated purpose"
                      className="w-full bg-white border border-stone-300 rounded-xl p-2.5 text-xs font-semibold text-slate-900"
                    />
                  </div>
                </div>
              </div>

              {/* Form Grid 4: Official Receipt & Date */}
              <div className="bg-white p-5 rounded-2xl border border-stone-200 shadow-xs space-y-4">
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-700 border-b border-stone-100 pb-2 flex items-center gap-2">
                  <DollarSign className="w-4 h-4 text-amber-600" />
                  <span>4. Official Receipt (O.R.) & Issuance Date</span>
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Official Receipt (O.R.) Number
                    </label>
                    <input
                      type="text"
                      value={orNumber}
                      onChange={e => setOrNumber(e.target.value)}
                      placeholder="e.g. 1675127"
                      className="w-full bg-white border border-stone-300 rounded-xl p-2.5 text-xs font-mono font-bold text-slate-900"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Amount Paid (₱)
                    </label>
                    <input
                      type="text"
                      value={amountPaid}
                      onChange={e => setAmountPaid(e.target.value)}
                      placeholder="e.g. 100.00"
                      className="w-full bg-white border border-stone-300 rounded-xl p-2.5 text-xs font-bold text-slate-900"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Date of Issuance
                    </label>
                    <input
                      type="date"
                      value={issueDate}
                      onChange={e => setIssueDate(e.target.value)}
                      className="w-full bg-white border border-stone-300 rounded-xl p-2.5 text-xs font-bold text-slate-900"
                    />
                  </div>
                </div>
              </div>
            </div>
          ) : (
            /* Live Dynamic Preview Canvas */
            <div className="py-4">
              <DynamicCertificateView template={activeTemplate} data={activeDataContext} />
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-4 border-t border-stone-200 bg-white flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {activeTab === 'form' ? (
              <button
                type="button"
                onClick={() => setActiveTab('preview')}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
              >
                <Eye className="w-4 h-4" />
                <span>Preview Document</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setActiveTab('form')}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
              >
                <span>← Back to Form</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {isEditMode && (
              <button
                type="button"
                onClick={handleArchiveCertificate}
                disabled={isDeleting || isSaving}
                className="px-4 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>{isDeleting ? 'Archiving...' : 'Archive Certificate'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-stone-300 hover:bg-stone-50 text-stone-700 text-xs font-bold transition cursor-pointer"
            ><InterfaceText source="Cancel" /></button>

            <button
              type="button"
              onClick={() => handleSaveAndIssue(false)}
              disabled={isSaving || isDeleting || isLoadingTemplates}
              className="px-5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-black shadow-sm flex items-center gap-2 transition cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>
                {isSaving ? 'Saving to database...' : isEditMode ? translateInterfaceText("Save Changes") : 'Save & Issue Certificate'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleSaveAndIssue(true)}
              disabled={isSaving || isDeleting || isLoadingTemplates}
              className="px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-black shadow-sm flex items-center gap-2 transition cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Save & Print Immediately</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};