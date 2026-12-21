import { alertError } from '../../utils/toast';
import { paginateForPrint, PRINT_ROWS_PER_PAGE_OPTIONS } from '../../utils/printPagination';
import { PrintLogoSlot } from '../common/PrintLogos';
import { PrintLogoManager } from '../common/PrintLogoManager';
import { FitPagePreview } from '../certificate/FitPagePreview';
import { usePrintLogos } from '../../hooks/usePrintLogos';
import { orderedEnabledLogos } from '../../utils/printLogos';
import {
  MARGIN_LABELS, PAPER_LABELS, REPORT_MARGIN_OPTIONS, REPORT_PAPERS, fitTable, normalizeReportSettings, pageGeometry, reportColumnWeights,
  type ReportPageSettings,
} from '../../utils/reportLayout';
import { exportReportExcel, exportReportWord, type ReportExportSpec } from '../../utils/reportExport';
import type { ReportColumnDef } from '../../utils/reportDraft';
import { StickyScrollX } from '../common/StickyScrollX';
import { buildFarmerGroupKeys } from '../../utils/farmerIdentity';
import { AddFarmerSwineModal } from './AddFarmerSwineModal';
import {usePagePreference,text,tagQuery,choice,flag,integer,dateFilter,recordReference,preferenceNavigationVersion} from '../../hooks/usePagePreference';
import { LocalizedFeedback } from '../../i18n/LocalizedFeedback';
import { registryFieldLabel, registrySectionTitle } from '../../i18n/registryLabels';
import { InterfaceText, translateInterfaceText } from '../../i18n/interfaceText';
import {csvCell, escapeHtml} from '../../utils/exportEncoding';
import { logExportEvent } from '../../services/activityLogApi';
import React, { useState, useEffect, useLayoutEffect, useMemo, useRef , useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Search,
  ArrowUpDown,
  Printer,
  Edit,
  Trash2,
  Archive,
  ArchiveRestore,
  CheckCircle,
  FileSpreadsheet,
  FileText,
  FileDown,
  CheckCircle2,
  Plus,
  Sparkles,
  ShoppingBag,
  Upload,
  Image as ImageIcon,
  Save,
  Eye,
  Columns,
  Layers,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  MoreVertical,
  X,
  MapPin,
  SlidersHorizontal,
  AlertCircle,
  AlertTriangle,
  Lock,
  Calendar,
  Scale,
  Shield,
  Phone,
  User,
  Tag,
  RotateCw,
  Database,
} from 'lucide-react';
import {
  Barangay,
  RegistryFormField,
  RegistryFormSchema,
  SwineRecord,
  SwineType,
  FarmScale,
  ASFZone,
  UserAccount,
  UserRole,
  FarmerSelection,
} from '../../types';
import { storageService } from '../../services/storageService';
import { ImportSwineModal } from './ImportSwineModal';
import {
  ActiveFieldItem,
  formatFieldValue,
  getAllActiveFields,
  getFieldValue,
  isDuplicateOrRetiredField,
  matchRecordSearch,
  normalizeRegistrySchema,
  RECORD_CARD_FIELD_IDS,
  RECORD_SUMMARY_FIELD_IDS,
  recordPrintColumns,
  recordTableExtraColumns,
} from '../../utils/registryFieldUtils';
import { printDocument } from '../../utils/printUtils';
import { downloadElementAsPdf } from '../../utils/pdfUtils';
import {
  calculateSwineAge,
  formatDobDisplay,
  getEstimatedWeightRange,
  classifyFarmScale,
  getBarangayASFZone,
  shouldShowASFWarning,
} from '../../utils/swineRegistryLogic';
import { useLanguage } from '../../context/LanguageContext';
import { InfoHint } from '../common/InfoHint';

/**
 * Highlights text segments that match the search query in real time
 */
const HighlightMatch: React.FC<{ text: string | null | undefined; query: string }> = ({
  text,
  query,
}) => {
  if (!text) return null;
  if (!query || !query.trim()) return <>{text}</>;

  const trimmedQuery = query.trim();
  const escaped = trimmedQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`(${escaped})`, 'gi');
  const parts = text.split(regex);

  return (
    <>
      {parts.map((part, i) =>
        regex.test(part) ? (
          <mark
            key={i}
            className="bg-amber-200 text-amber-950 font-bold px-0.5 rounded-xs"
          >
            {part}
          </mark>
        ) : (
          <React.Fragment key={i}>{part}</React.Fragment>
        )
      )}
    </>
  );
};

const SwinePhoto: React.FC<{ src?: string; className: string }> = ({ src, className }) => {
  const [imageFailed, setImageFailed] = useState(false);
  const imageSrc = src && !/^data:/i.test(src) ? src : null;

  useEffect(() => {
    setImageFailed(false);
  }, [src]);

  return (
    <div className={`${className} relative flex items-center justify-center overflow-hidden rounded-lg border border-stone-200 bg-stone-100 text-stone-400`}>
      {imageSrc && !imageFailed ? (
        <img
          src={imageSrc}
          alt={translateInterfaceText("Swine")}
          className="h-full w-full object-cover"
          onError={() => setImageFailed(true)}
        />
      ) : (
        <ImageIcon className="h-5 w-5" aria-label="Swine photo unavailable" />
      )}
    </div>
  );
};

interface PigsRecordsProps {
  swineList: SwineRecord[];
  barangays: Barangay[];
  currentUser: UserAccount | null;
  currentRole: UserRole;
  onEditSwine: (swine: SwineRecord) => void;
  onIssueCertificate: (swine: SwineRecord) => void;
  onAddSwine: (farmer?: FarmerSelection) => void;
  onRefresh: () => void;
  onViewOnMap?: (swine: SwineRecord) => void;
  initialViewingRecordId?: string | null;
}

type EnhancedSwineRecord = SwineRecord & {
  computedPigId: string;
  computedAgeYears: number;
  computedAgeMonths: number;
  computedAgeDays: number;
  computedTotalDays: number;
  computedTotalMonths: number;
  computedAgeLabel: string;
  computedHasDob: boolean;
  computedDobFormatted: string;
  computedEstimatedWeight: string;
  computedActualWeight: number | string | null;
  computedFarmScale: FarmScale;
  computedAsfZone: ASFZone;
  computedHasWarning: boolean;
  computedIsReady: boolean;
};

type SwineRecordAction =
  | 'view'
  | 'farmer'
  | 'add-swine'
  | 'map'
  | 'print'
  | 'pdf'
  | 'certificate'
  | 'edit'
  | 'ready'
  | 'sold'
  | 'archive'
  | 'delete';

interface RecordActionOption {
  action: SwineRecordAction;
  label: string;
  destructive?: boolean;
}

const recordActionIcons: Record<SwineRecordAction, React.ComponentType<React.SVGProps<SVGSVGElement>>> = {
  view: Eye,
  farmer: User,
  'add-swine': Plus,
  map: MapPin,
  print: Printer,
  pdf: FileDown,
  certificate: FileText,
  edit: Edit,
  ready: CheckCircle,
  sold: ShoppingBag,
  archive: Archive,
  delete: Trash2,
};

const RECORD_ACTION_MENU_OPENED = 'da_record_action_menu_opened';
const actionsColumnClass = 'sticky right-0 w-[120px] min-w-[120px] max-w-[120px] border-l border-stone-200 px-2 text-center shadow-2xs';

const RecordActionMenu: React.FC<{
  label: string;
  actions: RecordActionOption[];
  onAction: (action: SwineRecordAction) => void;
  disabled?: boolean;
}> = ({ label, actions, onAction, disabled = false }) => {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const closeMenu = () => setOpen(false);

  useLayoutEffect(() => {
    if (!open) return;
    const trigger = triggerRef.current;
    const menu = menuRef.current;
    if (!trigger || !menu) return;

    const viewport = window.visualViewport;
    const updatePosition = () => {
      const bounds = trigger.getBoundingClientRect();
      const header = document.querySelector('.app-header')?.getBoundingClientRect();
      const viewportTop = viewport?.offsetTop ?? 0;
      const viewportLeft = viewport?.offsetLeft ?? 0;
      const viewportWidth = viewport?.width ?? window.innerWidth;
      const viewportHeight = viewport?.height ?? window.innerHeight;
      const padding = 12;
      const gap = 6;
      const top = Math.max(viewportTop + padding, (header?.bottom ?? 0) + gap);
      const bottom = viewportTop + viewportHeight - padding;
      const left = viewportLeft + padding;
      const right = viewportLeft + viewportWidth - padding;
      if (!bounds.width || bounds.bottom <= top || bounds.top >= bottom ||
          bounds.right <= left || bounds.left >= right) {
        closeMenu();
        return;
      }

      const width = Math.min(240, right - left);
      menu.style.width = `${width}px`;
      const naturalHeight = menu.scrollHeight + menu.offsetHeight - menu.clientHeight;
      const desiredHeight = Math.min(naturalHeight, viewportHeight * 0.7);
      const spaceBelow = Math.max(0, bottom - bounds.bottom - gap);
      const spaceAbove = Math.max(0, bounds.top - gap - top);
      const opensAbove = spaceBelow < desiredHeight && spaceAbove > spaceBelow;
      const height = Math.min(desiredHeight, opensAbove ? spaceAbove : spaceBelow);

      menu.style.left = `${Math.max(left, Math.min(bounds.right - width, right - width))}px`;
      menu.style.maxHeight = `${height}px`;
      menu.style.top = `${opensAbove ? bounds.top - gap - menu.offsetHeight : bounds.bottom + gap}px`;
      menu.style.visibility = height > 0 ? 'visible' : 'hidden';
    };
    const onOtherMenuOpened = (event: Event) => {
      if ((event as CustomEvent<HTMLButtonElement>).detail !== trigger) closeMenu();
    };
    const onOutsidePointer = (event: PointerEvent) => {
      if (!(event.target instanceof Node) ||
          (triggerRef.current?.contains(event.target) ?? false) ||
          (menuRef.current?.contains(event.target) ?? false)) return;
      closeMenu();
    };
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeMenu();
        trigger.focus({ preventScroll: true });
      }
    };
    updatePosition();
    document.addEventListener(RECORD_ACTION_MENU_OPENED, onOtherMenuOpened);
    document.addEventListener('pointerdown', onOutsidePointer);
    document.addEventListener('keydown', onEscape);
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    viewport?.addEventListener('resize', updatePosition);
    viewport?.addEventListener('scroll', updatePosition);
    menu.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus({ preventScroll: true });
    return () => {
      document.removeEventListener(RECORD_ACTION_MENU_OPENED, onOtherMenuOpened);
      viewport?.removeEventListener('resize', updatePosition);
      viewport?.removeEventListener('scroll', updatePosition);
      document.removeEventListener('pointerdown', onOutsidePointer);
      document.removeEventListener('keydown', onEscape);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open, actions.length]);

  const handleMenuKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'));
    const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement);
    let nextIndex: number | null = null;
    if (event.key === 'ArrowDown') nextIndex = (currentIndex + 1) % items.length;
    if (event.key === 'ArrowUp') nextIndex = (currentIndex - 1 + items.length) % items.length;
    if (event.key === 'Home') nextIndex = 0;
    if (event.key === 'End') nextIndex = items.length - 1;
    if (nextIndex !== null) {
      event.preventDefault();
      items[nextIndex]?.focus();
    } else if (event.key === 'Tab') {
      closeMenu();
    }
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={event => {
          if (!open) document.dispatchEvent(new CustomEvent(RECORD_ACTION_MENU_OPENED, { detail: event.currentTarget }));
          setOpen(!open);
        }}
        className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg border border-stone-300 bg-white px-2.5 text-xs font-semibold text-stone-800 hover:bg-stone-100 focus-visible:outline-2 focus-visible:outline-emerald-700 disabled:cursor-wait disabled:opacity-50"
      >
        <MoreVertical className="h-4 w-4" aria-hidden="true" />
        <span className="hidden xl:inline">Actions</span>
      </button>
      {open && createPortal(
        <div
          ref={menuRef}
          role="menu"
          aria-label={label}
          onKeyDown={handleMenuKeyDown}
          className="invisible fixed z-[100] overflow-y-auto overscroll-contain rounded-xl border border-stone-200 bg-white p-1.5 shadow-2xl"
        >
          {actions.map(item => {
            const Icon = recordActionIcons[item.action];
            return (
              <button
                key={item.action}
                type="button"
                role="menuitem"
                onClick={() => {
                  closeMenu();
                  triggerRef.current?.focus({ preventScroll: true });
                  onAction(item.action);
                }}
                className={`flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-sm font-medium focus-visible:outline-2 focus-visible:outline-emerald-700 ${
                  item.destructive
                    ? 'text-red-700 hover:bg-red-50 focus:bg-red-50'
                    : 'text-stone-800 hover:bg-emerald-50 focus:bg-emerald-50'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>,
        document.body
      )}
    </>
  );
};


export const PigsRecords: React.FC<PigsRecordsProps> = ({
  swineList,
  barangays,
  currentUser,
  currentRole,
  onEditSwine,
  onIssueCertificate,
  onAddSwine,
  onRefresh,
  onViewOnMap,
  initialViewingRecordId,
}) => {
  const { t, getSwineTypeLabel, getFarmScaleLabel, getAsfZoneLabel, getStatusLabel } = useLanguage();

  // Schema configuration state
  const [formSchema, setFormSchema] = useState<RegistryFormSchema>(() =>
    storageService.getRegistryFormSchema()
  );

  const preferenceOwner=`${currentUser?.id||'guest'}:${currentRole}:${currentUser?.assignedBarangay||''}`;
  // Search & Filter State
  const [searchTerm, setSearchTerm] = usePagePreference(preferenceOwner,'records','search','',tagQuery);
  const [searchScope, setSearchScope] = usePagePreference(preferenceOwner,'records','searchScope','all',choice(['all','tag','owner'] as const));
  const [selectedBarangay,setSelectedBarangay]=usePagePreference(preferenceOwner,'records','barangay',currentRole==='focal'&&currentUser?.assignedBarangay?currentUser.assignedBarangay:'all',currentRole==='focal'?choice([currentUser?.assignedBarangay||'all']):text);
  const [swineTypeFilter, setSwineTypeFilter] = usePagePreference(preferenceOwner,'records','swineTypeFilter','all',text);
  const [farmScaleFilter, setFarmScaleFilter] = usePagePreference(preferenceOwner,'records','farmScaleFilter','all',text);
  const [asfZoneFilter, setAsfZoneFilter] = usePagePreference(preferenceOwner,'records','asfZoneFilter','all',text);
  const [statusFilter, setStatusFilter] = usePagePreference(preferenceOwner,'records','statusFilter','all',text);
  const [biosecurityFilter, setBiosecurityFilter] = usePagePreference(preferenceOwner,'records','biosecurityFilter','all',choice(['all','warning','no_warning'] as const));
  const [readyFilter, setReadyFilter] = usePagePreference(preferenceOwner,'records','readyFilter','all',choice(['all','ready','not_ready'] as const));
  const [ageFilter, setAgeFilter] = usePagePreference(preferenceOwner,'records','ageFilter','all',choice(['all','under_1m','1_3m','4_6m','7_12m','over_1y'] as const));
  const [registeredFrom, setRegisteredFrom] = usePagePreference(preferenceOwner,'records','registeredFrom','',dateFilter);
  const [registeredTo, setRegisteredTo] = usePagePreference(preferenceOwner,'records','registeredTo','',dateFilter);
  const [showArchived, setShowArchived] = usePagePreference(preferenceOwner,'records','archived',false,flag);

  // Sorting State
  const [sortFieldKey, setSortFieldKey] = usePagePreference(preferenceOwner,'records','sortFieldKey','registeredAt',text);
  const [sortOrder, setSortOrder] = usePagePreference(preferenceOwner,'records','sortOrder','desc',choice(['asc','desc'] as const));

  // Pagination State
  const [currentPage, setCurrentPage] = usePagePreference(preferenceOwner,'records','page',1,integer(100000));
  const [pageSize, setPageSize] = usePagePreference(preferenceOwner,'records','pageSize',25,integer(250));

  // Column Picker Management
  const [visibleColumnIds, setVisibleColumnIds] = useState<Record<string, boolean>>({});
  const [showColumnPicker, setShowColumnPicker] = useState<boolean>(false);

  // Modals & Selection
  const [viewingId,setViewingId]=usePagePreference(preferenceOwner,'records','record','',recordReference);
  const [hasFreshRecords,setHasFreshRecords]=useState(false);
  const [viewingRecord, setViewingRecord] = useState<SwineRecord | null>(null);
  const viewingRecordCloseRef = useRef<HTMLButtonElement>(null);
  const [expandedFarmerKey, setExpandedFarmerKey] = useState<string | null>(null);
  const [archiveConfirmRecord, setArchiveConfirmRecord] = useState<SwineRecord | null>(null);
  const [restoreConfirmRecord, setRestoreConfirmRecord] = useState<SwineRecord | null>(null);
  const [permanentDeleteConfirmRecord, setPermanentDeleteConfirmRecord] = useState<SwineRecord | null>(null);
  const [addSwineSource, setAddSwineSource] = useState<SwineRecord | null>(null);
  const [recordActionNotice, setRecordActionNotice] = useState<{ message: string; success: boolean } | null>(null);
  const [isSavingRecordAction, setIsSavingRecordAction] = useState(false);
  const [permanentDeleteConfirmation, setPermanentDeleteConfirmation] = useState('');
  const [printSingleRecord, setPrintSingleRecord] = useState<SwineRecord | null>(null);
  const printPreviewCloseRef = useRef<HTMLButtonElement>(null);
  const [pendingPdfRecordId, setPendingPdfRecordId] = useState<string | null>(null);
  const [isDownloadingRecordPdf, setIsDownloadingRecordPdf] = useState(false);
  const [showBulkDeleteModal, setShowBulkDeleteModal] = useState<boolean>(false);
  const [selectedRecordIds, setSelectedRecordIds] = useState<Set<string>>(new Set());
  const [bulkActionNotice, setBulkActionNotice] = useState<string>('');
  const canArchiveRecords = currentRole === 'super_admin' ||
    currentRole === 'admin' ||
    (currentRole === 'focal' && currentUser?.permissions?.includes('swine_records.archive') === true);
  const canRestoreRecords = currentRole === 'super_admin' ||
    currentRole === 'admin' ||
    (currentRole === 'focal' && currentUser?.permissions?.includes('swine_records.restore') === true);
  const canPermanentlyDelete = currentRole === 'super_admin' ||
    (currentRole === 'admin' && currentUser?.permissions?.includes('swine_records.permanent_delete') === true);

  // Database Connection & Query States
  const [isLoadingDb, setIsLoadingDb] = useState<boolean>(false);
  const [isRefreshingDb, setIsRefreshingDb] = useState<boolean>(false);
  const [dbError, setDbError] = useState<string | null>(null);
  const [refreshNotice, setRefreshNotice] = useState<string>('');
  const moreActionsRef = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    if (!viewingRecord) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeRecord();
    };
    document.addEventListener('keydown', onEscape);
    requestAnimationFrame(() => viewingRecordCloseRef.current?.focus());
    return () => {
      document.removeEventListener('keydown', onEscape);
      previousFocus?.focus();
    };
  }, [viewingRecord]);

  useEffect(() => {
    if (!printSingleRecord) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPrintSingleRecord(null);
    };
    document.addEventListener('keydown', onEscape);
    requestAnimationFrame(() => printPreviewCloseRef.current?.focus());
    return () => {
      document.removeEventListener('keydown', onEscape);
      previousFocus?.focus();
    };
  }, [printSingleRecord]);

  useEffect(() => {
    const closeMenuOnOutsideClick = (event: PointerEvent) => {
      if (moreActionsRef.current && !moreActionsRef.current.contains(event.target as Node)) {
        moreActionsRef.current.open = false;
      }
    };
    const closeMenuOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && moreActionsRef.current?.open) {
        moreActionsRef.current.open = false;
        moreActionsRef.current.querySelector('summary')?.focus();
      }
    };

    document.addEventListener('pointerdown', closeMenuOnOutsideClick);
    document.addEventListener('keydown', closeMenuOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeMenuOnOutsideClick);
      document.removeEventListener('keydown', closeMenuOnEscape);
    };
  }, []);

  useEffect(() => {
    document.body.classList.add('records-view-active');
    return () => document.body.classList.remove('records-view-active');
  }, []);

  const handleFetchFromDatabase = async (isManual = false) => {
    if(!isManual){setHasFreshRecords(false);setViewingRecord(null);}
    if (isManual) {
      setIsRefreshingDb(true);
      setRefreshNotice('Fetching latest records...');
    } else {
      setIsLoadingDb(true);
    }
    setDbError(null);

    try {
      const { total } = await storageService.fetchAllVisibleSwineRecords({
        barangay: currentRole === 'focal' && currentUser?.assignedBarangay ? currentUser.assignedBarangay : undefined,
      });
      onRefresh();
      setHasFreshRecords(true);
      if (isManual) {
        setRefreshNotice(`${total} records loaded`);
        setTimeout(() => setRefreshNotice(''), 3500);
      }
    } catch (err: any) {
      console.error('Failed to load swine records from database:', err);
      setDbError(err.message || 'Unable to load Swine Records. The system could not retrieve records from the database.');
    } finally {
      setIsLoadingDb(false);
      setIsRefreshingDb(false);
    }
  };

  // Automatically fetch records directly from the database on component mount
  useEffect(() => {
    handleFetchFromDatabase(false);
  }, [currentRole, currentUser?.assignedBarangay]);

  // Keep selectedRecordIds synchronized with swineList
  useEffect(() => {
    setSelectedRecordIds(prev => {
      if (prev.size === 0) return prev;
      const validIds = new Set(swineList.map(s => s.id));
      let changed = false;
      const next = new Set<string>();
      prev.forEach(id => {
        if (validIds.has(id)) {
          next.add(id);
        } else {
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  }, [swineList]);

  useEffect(() => {
    setSelectedRecordIds(new Set());
    setShowBulkDeleteModal(false);
  }, [showArchived]);

  useEffect(()=>{if(initialViewingRecordId)setViewingId(initialViewingRecordId);},[initialViewingRecordId]);
  useEffect(()=>{
    if(!hasFreshRecords)return;
    if(!viewingId){setViewingRecord(null);return;}
    const found=swineList.find(record=>record.id===viewingId&&!record.isArchived&&(currentRole!=='focal'||record.barangay===currentUser?.assignedBarangay));
    setViewingRecord(found||null);
  },[hasFreshRecords,viewingId,swineList]);
  const openRecord=(record:SwineRecord)=>{setViewingId(record.id);setViewingRecord(record);};
  const closeRecord=()=>{setViewingId('');setViewingRecord(null);};

  // Table Print & Import States
  const [showPrintModal, setShowPrintModal] = useState<boolean>(false);
  const [importFileType, setImportFileType] = useState<'csv' | 'xlsx' | 'all'>('all');
  const [showPrintSelectModal, setShowPrintSelectModal] = useState<boolean>(false);
  const [printSelectedColumnIds, setPrintSelectedColumnIds] = useState<Record<string, boolean>>({});
  const [printValidationError, setPrintValidationError] = useState<string | null>(null);
  const [activePrintColumns, setActivePrintColumns] = useState<ActiveFieldItem[]>([]);
  const [printRecordScope, setPrintRecordScope] = useState<'all' | 'selected'>('all');
  const [showImportModal, setShowImportModal] = useState<boolean>(false);
  const [moreActionsPosition, setMoreActionsPosition] = useState<React.CSSProperties>({});
  const [customColumnFilters, setCustomColumnFilters] = useState<Record<string,string>>({});
  const [importSuccessMsg, setImportSuccessMsg] = useState<string>('');

  const triggerScopedPrint = (target: 'swine-record' | 'registry-report') => {
    try {
      if (target === 'registry-report') printDocument(target, registryGeometry.cssPageSize, registryGeometry.cssMargin);
      else printDocument(target);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to open the browser print dialog.';
      setPrintValidationError(message);
      alertError(message);
    }
  };

  const requestRecordPdfDownload = (record: SwineRecord) => {
    setPrintSingleRecord(record);
    setPendingPdfRecordId(record.id);
  };

  useEffect(() => {
    if (!printSingleRecord || pendingPdfRecordId !== printSingleRecord.id) return;
    let cancelled = false;
    const frame = requestAnimationFrame(() => {
      void (async () => {
        setIsDownloadingRecordPdf(true);
        try {
          const element = document.querySelector<HTMLElement>('[data-print-document="swine-record"]');
          if (!element) throw new Error('The swine record preview is not ready for PDF export.');
          const tag = printSingleRecord.pigIdTag || printSingleRecord.earTagNo || printSingleRecord.id;
          const safeTag = tag.replace(/[^a-z0-9_-]+/gi, '_');
          await downloadElementAsPdf(element, `Swine_Record_${safeTag}.pdf`, {
            format: 'letter',
            orientation: 'portrait',
            marginMm: 10,
          });
          if (!cancelled) setRecordActionNotice({ message: 'Swine record PDF downloaded.', success: true });
        } catch (error) {
          if (!cancelled) {
            setRecordActionNotice({
              message: error instanceof Error ? error.message : 'Unable to download the swine record PDF.',
              success: false,
            });
          }
        } finally {
          if (!cancelled) {
            setIsDownloadingRecordPdf(false);
            setPendingPdfRecordId(null);
          }
        }
      })();
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
    };
  }, [printSingleRecord, pendingPdfRecordId]);

  // Logos on printed documents are managed centrally (shared with all users).
  const [showLogoManager, setShowLogoManager] = useState<boolean>(false);

  // Sync Schema Changes
  useEffect(() => {
    const handleSchemaChange = (e: Event) => {
      const customEvent = e as CustomEvent<RegistryFormSchema>;
      if (customEvent.detail) {
        setFormSchema(normalizeRegistrySchema(customEvent.detail));
      } else {
        setFormSchema(storageService.getRegistryFormSchema());
      }
    };
    window.addEventListener('da_registry_schema_change', handleSchemaChange);
    return () => window.removeEventListener('da_registry_schema_change', handleSchemaChange);
  }, []);

  const filterSignature=JSON.stringify([customColumnFilters,searchTerm,searchScope,selectedBarangay,swineTypeFilter,farmScaleFilter,asfZoneFilter,statusFilter,biosecurityFilter,readyFilter,ageFilter,registeredFrom,registeredTo,showArchived]);
  const previousFilters=useRef({signature:filterSignature,navigation:preferenceNavigationVersion()});
  useEffect(()=>{
    const previous=previousFilters.current;const navigation=preferenceNavigationVersion();
    previousFilters.current={signature:filterSignature,navigation};
    if(previous.signature!==filterSignature&&previous.navigation===navigation)setCurrentPage(1);
  },[filterSignature]);

  // Active Fields from Schema
  const activeFields: ActiveFieldItem[] = useMemo(() => {
    return getAllActiveFields(formSchema);
  }, [formSchema]);


  const toggleColumnVisibility = (fieldId: string) => {
    setVisibleColumnIds(prev => ({
      ...prev,
      [fieldId]: prev[fieldId] === false ? true : false,
    }));
  };

  const resetColumnsToDefault = () => {
    setVisibleColumnIds({});
  };

  // Farm scale follows MO 2025-59 from the farm's real head count: the larger of the recorded pen
  // capacity and the active swine registered to the same farmer (stored labels may predate the rules).
  const activeHeadsByFarmer = useMemo(() => {
    const counts = new Map<string, number>();
    for (const record of swineList) {
      if (record.isArchived || ['sold', 'deceased'].includes(String(record.status || '').toLowerCase())) continue;
      const key = record.farmerId || `${(record.farmerName || '').trim().toLowerCase()}|${(record.barangay || '').toLowerCase()}`;
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    return counts;
  }, [swineList]);
  const farmScaleFor = useCallback((record: SwineRecord) => {
    const key = record.farmerId || `${(record.farmerName || '').trim().toLowerCase()}|${(record.barangay || '').toLowerCase()}`;
    const heads = Math.max(Number(record.penCapacity) || 0, activeHeadsByFarmer.get(key) || 0);
    return heads > 0 ? classifyFarmScale(heads) : (record.farmScale || classifyFarmScale(1));
  }, [activeHeadsByFarmer]);

  // Pre-calculate derived fields for every swine record to ensure reactive accuracy
  const enhancedSwineList = useMemo<EnhancedSwineRecord[]>(() => {
    return swineList.map(s => {
      const pigId = s.pigIdTag || s.earTagNo || 'HIN-2026-0000';
      const effectiveDob = s.birthDate || s.dateOfBirth || s.date_of_birth || s.dob;
      const age = calculateSwineAge(effectiveDob);
      const safeDays = age.isValid ? age.totalDays : (s.ageDays || 0);
      const safeMonths = age.isValid ? age.totalMonths : (s.ageMonths || 0);
      const estimatedWeightRange = getEstimatedWeightRange(safeDays);
      const actualWeight = s.actualWeightKg !== undefined && s.actualWeightKg !== null ? s.actualWeightKg : (s.weightKg || null);
      const currentFarmScale = farmScaleFor(s);
      const currentAsfZone = getBarangayASFZone(s.barangay, barangays);
      const hasBiosecurityWarning = shouldShowASFWarning(s.swineType, currentAsfZone);
      const isReadyToSell = s.readyToSell || s.status === 'ready_to_sell';

      return {
        ...s,
        birthDate: effectiveDob,
        computedPigId: pigId,
        computedAgeYears: age.years,
        computedAgeMonths: age.months,
        computedAgeDays: age.days,
        computedTotalDays: age.totalDays,
        computedTotalMonths: age.totalMonths,
        computedAgeLabel: age.display,
        computedHasDob: age.hasDob && age.isValid,
        computedDobFormatted: formatDobDisplay(effectiveDob),
        computedEstimatedWeight: estimatedWeightRange,
        computedActualWeight: actualWeight,
        computedFarmScale: currentFarmScale,
        computedAsfZone: currentAsfZone,
        computedHasWarning: hasBiosecurityWarning,
        computedIsReady: isReadyToSell,
      };
    });
  }, [swineList, barangays, farmScaleFor]);

  // Filtering
  const filtered = useMemo<EnhancedSwineRecord[]>(() => {
    return enhancedSwineList.filter(s => {
      // Role scope filter
      const itemBg = (s.barangay || '').toLowerCase();
      if (currentRole === 'focal' && currentUser?.assignedBarangay) {
        if (itemBg !== (currentUser.assignedBarangay || '').toLowerCase()) {
          return false;
        }
      } else if (selectedBarangay !== 'all') {
        if (itemBg !== (selectedBarangay || '').toLowerCase()) return false;
      }

      // Active vs Archived
      if (showArchived) {
        if (!s.isArchived) return false;
      } else {
        if (s.isArchived) return false;
      }

      // Swine Type Filter
      if (swineTypeFilter !== 'all') {
        const typeNormalized = (s.swineType || '').toLowerCase();
        if (swineTypeFilter === 'boar' && typeNormalized !== 'boar' && typeNormalized !== 'breeding_boar') return false;
        if (swineTypeFilter === 'sow' && typeNormalized !== 'sow' && typeNormalized !== 'breeding_sow') return false;
        if (swineTypeFilter === 'piglet' && typeNormalized !== 'piglet') return false;
        if (swineTypeFilter === 'grower' && typeNormalized !== 'grower') return false;
        if (swineTypeFilter === 'finisher' && typeNormalized !== 'finisher') return false;
      }

      // Farm Scale Filter
      if (farmScaleFilter !== 'all' && s.computedFarmScale !== farmScaleFilter) {
        return false;
      }

      // ASF Zone Filter
      if (asfZoneFilter !== 'all' && s.computedAsfZone !== asfZoneFilter) {
        return false;
      }

      // Status Filter
      if (statusFilter !== 'all') {
        if (statusFilter === 'ready' && !s.computedIsReady) return false;
        if (statusFilter === 'sold' && s.status !== 'sold') return false;
        if (statusFilter === 'active' && (s.status === 'sold' || s.isArchived)) return false;
        if (statusFilter === 'quarantined' && s.status !== 'quarantined') return false;
        if (statusFilter === 'sick' && s.status !== 'sick') return false;
      }

      // Biosecurity Warning Filter
      if (biosecurityFilter === 'warning' && !s.computedHasWarning) return false;
      if (biosecurityFilter === 'no_warning' && s.computedHasWarning) return false;

      // Ready to Sell Quick Filter
      if (readyFilter === 'ready' && !s.computedIsReady) return false;
      if (readyFilter === 'not_ready' && s.computedIsReady) return false;

      // Age Dynamic Filter (Calculated from DOB / Current Date)
      if (ageFilter !== 'all') {
        if (!s.computedHasDob) return false;
        const tm = s.computedTotalMonths;
        if (ageFilter === 'under_1m' && tm !== 0) return false;
        if (ageFilter === '1_3m' && (tm < 1 || tm > 3)) return false;
        if (ageFilter === '4_6m' && (tm < 4 || tm > 6)) return false;
        if (ageFilter === '7_12m' && (tm < 7 || tm > 12)) return false;
        if (ageFilter === 'over_1y' && tm <= 12) return false;
      }

      const registeredDate = String(s.registeredAt || '').slice(0, 10);
      if (registeredFrom && (!registeredDate || registeredDate < registeredFrom)) return false;
      if (registeredTo && (!registeredDate || registeredDate > registeredTo)) return false;

      // Real-time Search Filter: Tag ID, Owner Name, Barangay, Swine Type, Status
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase().trim();
        const qClean = q.replace(/[^a-z0-9]/gi, '');

        // Tag ID matching (Pig ID Tag & Ear Tag No)
        const pigIdRaw = (s.computedPigId || '').toLowerCase();
        const earTagRaw = (s.earTagNo || '').toLowerCase();
        const explicitPigId = (s.pigIdTag || '').toLowerCase();
        const pigIdClean = pigIdRaw.replace(/[^a-z0-9]/gi, '');
        const earTagClean = earTagRaw.replace(/[^a-z0-9]/gi, '');
        const explicitPigIdClean = explicitPigId.replace(/[^a-z0-9]/gi, '');

        const matchesTagId =
          pigIdRaw.includes(q) ||
          earTagRaw.includes(q) ||
          explicitPigId.includes(q) ||
          (qClean.length > 0 &&
            (pigIdClean.includes(qClean) ||
              earTagClean.includes(qClean) ||
              explicitPigIdClean.includes(qClean)));

        // Owner Name matching (Farmer Name, Farm Name, Contact)
        const farmerRaw = (s.farmerName || '').toLowerCase();
        const farmRaw = (s.farmName || '').toLowerCase();
        const contactRaw = (s.farmerContact || '').toLowerCase();

        const matchesOwner =
          farmerRaw.includes(q) ||
          farmRaw.includes(q) ||
          contactRaw.includes(q);

        // General / Secondary matching
        const matchesBarangay = (s.barangay || '').toLowerCase().includes(q);
        const matchesType = (s.swineType || '').toLowerCase().includes(q);
        const matchesStatus = (s.status || '').toLowerCase().includes(q);
        const matchesCustom = matchRecordSearch(s, q, activeFields);

        if (searchScope === 'tag') {
          if (!matchesTagId) return false;
        } else if (searchScope === 'owner') {
          if (!matchesOwner) return false;
        } else {
          // 'all' mode: matches Tag ID OR Owner Name OR Barangay/Type/Status/Custom
          if (
            !matchesTagId &&
            !matchesOwner &&
            !matchesBarangay &&
            !matchesType &&
            !matchesStatus &&
            !matchesCustom
          ) {
            return false;
          }
        }
      }

      if (activeFields.some(item => {
        const query = customColumnFilters[item.field.id]?.trim().toLowerCase();
        return query && !formatFieldValue(getFieldValue(s,item.field),item.field).toLowerCase().includes(query);
      })) return false;
      return true;
    });
  }, [
    customColumnFilters,
    enhancedSwineList,
    selectedBarangay,
    currentRole,
    currentUser,
    showArchived,
    swineTypeFilter,
    farmScaleFilter,
    asfZoneFilter,
    statusFilter,
    biosecurityFilter,
    readyFilter,
    ageFilter,
    registeredFrom,
    registeredTo,
    searchTerm,
    searchScope,
    activeFields,
  ]);

  // Sorting
  const sortedRecords = useMemo(() => {
    const list = [...filtered];
    list.sort((a, b) => {
      let valA: any;
      let valB: any;

      if (sortFieldKey === 'registeredAt') {
        valA = new Date(a.registeredAt).getTime();
        valB = new Date(b.registeredAt).getTime();
      } else if (sortFieldKey === 'pigIdTag') {
        valA = a.computedPigId || '';
        valB = b.computedPigId || '';
      } else if (sortFieldKey === 'birthDate') {
        valA = a.birthDate ? new Date(a.birthDate).getTime() : 0;
        valB = b.birthDate ? new Date(b.birthDate).getTime() : 0;
      } else if (sortFieldKey === 'age') {
        valA = a.computedTotalDays || 0;
        valB = b.computedTotalDays || 0;
      } else if (sortFieldKey === 'breed') {
        valA = a.breed || '';
        valB = b.breed || '';
      } else if (sortFieldKey === 'gender' || sortFieldKey === 'sex') {
        valA = a.gender || '';
        valB = b.gender || '';
      } else if (sortFieldKey === 'estimatedWeight') {
        valA = a.computedEstimatedWeight;
        valB = b.computedEstimatedWeight;
      } else if (sortFieldKey === 'actualWeight') {
        valA = Number(a.computedActualWeight) || 0;
        valB = Number(b.computedActualWeight) || 0;
      } else if (sortFieldKey === 'farmerName') {
        valA = a.farmerName || '';
        valB = b.farmerName || '';
      } else if (sortFieldKey === 'barangay') {
        valA = a.barangay || '';
        valB = b.barangay || '';
      } else if (sortFieldKey === 'swineType') {
        valA = a.swineType || '';
        valB = b.swineType || '';
      } else if (sortFieldKey === 'farmScale') {
        valA = a.computedFarmScale || '';
        valB = b.computedFarmScale || '';
      } else if (sortFieldKey === 'asfZone') {
        valA = a.computedAsfZone || '';
        valB = b.computedAsfZone || '';
      } else if (sortFieldKey === 'status') {
        valA = a.status || '';
        valB = b.status || '';
      } else {
        const matched = activeFields.find(f => f.field.id === sortFieldKey || f.fieldKey === sortFieldKey);
        if (matched) {
          valA = getFieldValue(a, matched.field);
          valB = getFieldValue(b, matched.field);
        } else {
          valA = (a as any)[sortFieldKey];
          valB = (b as any)[sortFieldKey];
        }
      }

      if (valA === undefined || valA === null) valA = '';
      if (valB === undefined || valB === null) valB = '';

      let cmp = 0;
      if (typeof valA === 'number' && typeof valB === 'number') {
        cmp = valA - valB;
      } else {
        cmp = String(valA).localeCompare(String(valB));
      }

      return sortOrder === 'asc' ? cmp : -cmp;
    });
    return list;
  }, [filtered, sortFieldKey, sortOrder, activeFields]);

  const selectedFilteredRecords = useMemo(
    () => sortedRecords.filter(record => selectedRecordIds.has(record.id)),
    [selectedRecordIds, sortedRecords]
  );
  const registryPrintRecords = printRecordScope === 'selected'
    ? selectedFilteredRecords
    : sortedRecords;
  // Printed report: one barangay or all, split into pages (optionally a new page per barangay).
  const [printBarangay, setPrintBarangay] = useState<string>('all');
  const [printRowsPerPage, setPrintRowsPerPage] = useState<number>(20);
  const [printPagePerBarangay, setPrintPagePerBarangay] = useState<boolean>(true);
  const printBarangayOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const record of registryPrintRecords) counts.set(record.barangay || 'Unassigned', (counts.get(record.barangay || 'Unassigned') || 0) + 1);
    return [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [registryPrintRecords]);
  const reportRecords = useMemo(
    () => printBarangay === 'all' ? registryPrintRecords : registryPrintRecords.filter(record => (record.barangay || 'Unassigned') === printBarangay),
    [printBarangay, registryPrintRecords]
  );
  const reportPages = useMemo(
    () => paginateForPrint(reportRecords, printRowsPerPage, printBarangay === 'all' && printPagePerBarangay ? record => record.barangay || 'Unassigned' : undefined, { firstPageReserve: 4, lastPageReserve: 5 }),
    [reportRecords, printRowsPerPage, printBarangay, printPagePerBarangay]
  );

  // Paper for the records report (print, Word, Excel); the table shrinks to fit the page width.
  const [registryPaper, setRegistryPaper] = useState<ReportPageSettings>(() => {
    try { return normalizeReportSettings(JSON.parse(localStorage.getItem('da_registry_report_paper') || 'null'), { paper: 'legal', orientation: 'landscape', margins: 'narrow', density: 'standard' }); }
    catch { return { paper: 'legal', orientation: 'landscape', margins: 'narrow', density: 'standard' }; }
  });
  useEffect(() => {
    try { localStorage.setItem('da_registry_report_paper', JSON.stringify(registryPaper)); } catch { /* optional */ }
  }, [registryPaper]);
  const registryGeometry = pageGeometry(registryPaper);
  const registryReportColumns = useMemo<ReportColumnDef[]>(() => [
    { key: '__pigId', label: 'Pig ID Tag', weight: 14, bold: true, mono: true },
    ...activePrintColumns.map(item => ({
      key: item.field.id,
      label: registryFieldLabel(item.field),
      weight: item.field.type === 'number' ? 7 : item.field.type === 'date' ? 11 : item.field.type === 'textarea' ? 22 : ['select', 'radio', 'dropdown', 'yes_no', 'checkbox'].includes(String(item.field.type)) ? 10 : 14,
    })),
  ], [activePrintColumns]);
  const registryTableFit = useMemo(
    () => fitTable(reportColumnWeights(registryReportColumns, true), registryGeometry.contentWidthPx, registryPaper.density),
    [registryReportColumns, registryGeometry.contentWidthPx, registryPaper.density],
  );
  const printLogos = usePrintLogos();
  const [registryExporting, setRegistryExporting] = useState<'word' | 'excel' | null>(null);
  const exportRegistryReport = async (kind: 'word' | 'excel') => {
    if (reportRecords.length === 0) {
      setPrintValidationError('No records match this print selection. Select records or change the filters.');
      return;
    }
    setRegistryExporting(kind);
    try {
      const spec: ReportExportSpec = {
        fileName: `Swine-Registry-Report-${printBarangay === 'all' ? 'All-Barangays' : printBarangay}-${registryGeometry.label.replace(/\s+/g, '-')}`,
        settings: registryPaper,
        headerLines: ['Republic of the Philippines • Province of Southern Leyte', 'Municipality of Hinunangan', 'Office of the Municipal Agriculturist'],
        title: 'Official Swine Registry & Monitoring Summary Report',
        subtitle: `Barangay: ${printBarangay === 'all' ? 'All authorized barangays' : printBarangay} • Generated ${new Date().toLocaleDateString()}`,
        summary: [
          { label: 'Total listed swine', value: `${reportRecords.length} heads` },
          { label: 'Ready for market', value: `${reportRecords.filter(record => record.computedIsReady).length} heads` },
          { label: 'Raisers', value: String(new Set(reportRecords.map(record => getFarmerGroupKey(record))).size) },
          { label: 'Barangays', value: String(new Set(reportRecords.map(record => record.barangay || 'Unassigned')).size) },
        ],
        columns: registryReportColumns,
        rows: reportRecords.map(record => ({
          id: record.id,
          cells: Object.fromEntries([
            ['__pigId', record.computedPigId || ''],
            ...activePrintColumns.map(item => [item.field.id, String(formatFieldValue(getFieldValue(record, item.field), item.field) ?? '')]),
          ]),
        })),
        numbered: true,
        signatories: [
          { role: 'Prepared & Inspected by:', name: currentUser?.name || 'Authorized DA Inspector', title: 'Barangay Agricultural Focal Officer' },
          { role: 'Attested & Approved by:', name: 'ENGR. ARNEL M. VASQUEZ', title: 'Municipal Agricultural Officer (MAO) - Hinunangan' },
        ],
        logos: orderedEnabledLogos(printLogos).map(logo => ({ imageUrl: logo.imageUrl, position: logo.position })),
      };
      if (kind === 'word') await exportReportWord(spec); else await exportReportExcel(spec);
      setPrintValidationError(null);
    } catch (error) {
      setPrintValidationError(error instanceof Error ? `Export failed: ${error.message}` : 'Export failed.');
    } finally {
      setRegistryExporting(null);
    }
  };
  useEffect(() => {
    // Opening the print window starts from the barangay chosen in the page filters.
    if (showPrintModal) setPrintBarangay(selectedBarangay && selectedBarangay !== 'all' ? selectedBarangay : 'all');
  }, [showPrintModal]); // eslint-disable-line react-hooks/exhaustive-deps

  // One dropdown per farmer: same name + barangay (contact-aware), regardless of farmer row IDs.
  const farmerKeyById = useMemo(() => buildFarmerGroupKeys(swineList), [swineList]);
  const getFarmerGroupKey = useCallback(
    (record: SwineRecord) => farmerKeyById.get(record.id) || buildFarmerGroupKeys([record]).get(record.id) || `record:${record.id}`,
    [farmerKeyById]
  );

  const farmerGroups = useMemo(() => {
    const groups = new Map<string, { farmer: FarmerSelection; records: EnhancedSwineRecord[] }>();

    sortedRecords.forEach(record => {
      const key = getFarmerGroupKey(record);
      const group = groups.get(key);

      if (group) {
        group.records.push(record);
      } else {
        groups.set(key, {
          farmer: {
            id: record.farmerId,
            farmerName: record.farmerName,
            farmerContact: record.farmerContact,
            farmerAddress: record.farmerAddress,
            barangay: record.barangay,
            farmName: record.farmName,
            rsbsaId: record.rsbsaId,
          },
          records: [record],
        });
      }
    });

    return [...groups.entries()];
  }, [sortedRecords, getFarmerGroupKey]);

  const groupByKey = useMemo(() => new Map(farmerGroups), [farmerGroups]);
  const totalFarmerGroups = farmerGroups.length;

  // Paginate farmers, keeping each farmer and all matching swine together.
  const totalRecords = sortedRecords.length;
  const totalPages = Math.max(1, Math.ceil(totalFarmerGroups / pageSize));
  const validCurrentPage = Math.min(Math.max(1, currentPage), totalPages);
  const startIndex = (validCurrentPage - 1) * pageSize;
  const endIndex = Math.min(startIndex + pageSize, totalFarmerGroups);
  const paginatedFarmerGroups = farmerGroups.slice(startIndex, endIndex);
  const paginatedRecords = paginatedFarmerGroups.flatMap(([, group]) => group.records);
  const paginatedFarmerRepresentatives = paginatedFarmerGroups.map(([, group]) => group.records[0]);
  const startRecordIndex =
    totalRecords === 0
      ? 0
      : farmerGroups.slice(0, startIndex).reduce((total, [, group]) => total + group.records.length, 0) + 1;
  const endRecordIndex =
    totalRecords === 0
      ? 0
      : farmerGroups.slice(0, endIndex).reduce((total, [, group]) => total + group.records.length, 0);
  const activeFilterCount = [
    searchTerm.trim().length > 0,
    searchScope !== 'all',
    selectedBarangay !== (currentRole === 'focal' && currentUser?.assignedBarangay ? currentUser.assignedBarangay : 'all'),
    swineTypeFilter !== 'all',
    farmScaleFilter !== 'all',
    asfZoneFilter !== 'all',
    statusFilter !== 'all',
    biosecurityFilter !== 'all',
    readyFilter !== 'all',
    ageFilter !== 'all',
    registeredFrom !== '',
    registeredTo !== '',
    showArchived,
    ...Object.values(customColumnFilters).map(value => Boolean(value.trim())),
  ].filter(Boolean).length;

  useEffect(() => {
    if (searchTerm.trim()) {
      const query = searchTerm.toLowerCase().trim();
      const queryClean = query.replace(/[^a-z0-9]/gi, '');
      const taggedRecord = sortedRecords.find(record => {
        const tags = [record.computedPigId, record.pigIdTag, record.earTagNo];
        return tags.some(tag => {
          const raw = (tag || '').toLowerCase();
          const clean = raw.replace(/[^a-z0-9]/gi, '');
          return raw.includes(query) ||
            (queryClean.length >= 4 && clean.includes(queryClean) && (/^hin/i.test(query) || /^\d{4,}$/.test(queryClean)));
        });
      });
      if (taggedRecord) {
        const group = farmerGroups.find(([, entry]) => entry.records.some(record => record.id === taggedRecord.id));
        if (group) setExpandedFarmerKey(group[0]);
      }
    }

    if (expandedFarmerKey && !groupByKey.has(expandedFarmerKey)) {
      setExpandedFarmerKey(null);
    }
  }, [searchTerm, sortedRecords, farmerGroups, groupByKey, expandedFarmerKey]);

  // Handlers
  const handleConfirmArchive = async () => {
    if (!archiveConfirmRecord) return;
    setIsSavingRecordAction(true);
    try {
      const { pendingSync } = await storageService.setSwineArchived(archiveConfirmRecord.id, true);
      setRecordActionNotice({
        message: pendingSync ? 'Archive change queued and will sync when online.' : 'Swine record archived.',
        success: true,
      });
      setArchiveConfirmRecord(null);
      onRefresh();
    } catch (error) {
      setRecordActionNotice({
        message: error instanceof Error ? error.message : 'Unable to archive this swine record.',
        success: false,
      });
    } finally {
      setIsSavingRecordAction(false);
    }
  };

  const handleConfirmRestore = async () => {
    if (!restoreConfirmRecord) return;
    setIsSavingRecordAction(true);
    try {
      const { pendingSync } = await storageService.setSwineArchived(restoreConfirmRecord.id, false);
      setRecordActionNotice({
        message: pendingSync ? 'Restore change queued and will sync when online.' : 'Swine record restored.',
        success: true,
      });
      setRestoreConfirmRecord(null);
      onRefresh();
    } catch (error) {
      setRecordActionNotice({
        message: error instanceof Error ? error.message : 'Unable to restore this swine record.',
        success: false,
      });
    } finally {
      setIsSavingRecordAction(false);
    }
  };

  const handleConfirmPermanentDelete = async () => {
    if (!permanentDeleteConfirmRecord || !canPermanentlyDelete) return;
    const tag = permanentDeleteConfirmRecord.pigIdTag || permanentDeleteConfirmRecord.earTagNo || permanentDeleteConfirmRecord.id;
    if (permanentDeleteConfirmation.trim() !== tag) return;
    setIsSavingRecordAction(true);
    try {
      await storageService.permanentlyDeleteSwineRecord(permanentDeleteConfirmRecord.id);
      setPermanentDeleteConfirmRecord(null);
      setPermanentDeleteConfirmation('');
      setRecordActionNotice({ message: 'Archived swine record permanently deleted.', success: true });
      onRefresh();
    } catch (error) {
      setRecordActionNotice({
        message: error instanceof Error ? error.message : 'Unable to permanently delete this swine record.',
        success: false,
      });
    } finally {
      setIsSavingRecordAction(false);
    }
  };

  // Bulk Selection & Deletion Helpers (Admin)
  const isAllCurrentPageSelected =
    paginatedRecords.length > 0 && paginatedRecords.every(r => selectedRecordIds.has(r.id));
  const isSomeCurrentPageSelected = paginatedRecords.some(r => selectedRecordIds.has(r.id));

  const handleToggleSelectRecord = (id: string) => {
    setSelectedRecordIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleToggleSelectFarmer = (records: SwineRecord[]) => {
    setSelectedRecordIds(previous => {
      const next = new Set(previous);
      const allSelected = records.length > 0 && records.every(record => next.has(record.id));
      records.forEach(record => {
        if (allSelected) next.delete(record.id);
        else next.add(record.id);
      });
      return next;
    });
  };

  const handleToggleSelectAllCurrentPage = () => {
    if (isAllCurrentPageSelected) {
      setSelectedRecordIds(prev => {
        const next = new Set(prev);
        paginatedRecords.forEach(r => next.delete(r.id));
        return next;
      });
    } else {
      setSelectedRecordIds(prev => {
        const next = new Set(prev);
        paginatedRecords.forEach(r => next.add(r.id));
        return next;
      });
    }
  };

  const handleSelectAllFiltered = () => {
    setSelectedRecordIds(new Set(sortedRecords.map(r => r.id)));
  };

  const handleSelectVisiblePage = () => {
    setSelectedRecordIds(new Set(paginatedRecords.map(record => record.id)));
  };

  const handleClearSelection = () => {
    setSelectedRecordIds(new Set());
  };

  const handleConfirmBulkDelete = async () => {
    if (selectedRecordIds.size === 0) return;
    const selected = swineList.filter(record => selectedRecordIds.has(record.id) && !record.isArchived);
    const results = await Promise.allSettled(selected.map(record => storageService.setSwineArchived(record.id, true)));
    const archivedCount = results.filter(result => result.status === 'fulfilled').length;
    const failure = results.find((result): result is PromiseRejectedResult => result.status === 'rejected');
    setSelectedRecordIds(new Set());
    setShowBulkDeleteModal(false);
    if (failure) {
      setRecordActionNotice({
        message: `${archivedCount} record${archivedCount === 1 ? '' : 's'} archived; ${selected.length - archivedCount} failed. ${failure.reason instanceof Error ? failure.reason.message : 'Retry the failed records.'}`,
        success: false,
      });
    } else {
      const pendingCount = results.filter(result => result.status === 'fulfilled' && result.value.pendingSync).length;
      setBulkActionNotice(pendingCount
        ? `${archivedCount} record${archivedCount === 1 ? '' : 's'} queued for archive sync.`
        : `${archivedCount} record${archivedCount === 1 ? '' : 's'} archived.`);
    }
    onRefresh();

    setTimeout(() => {
      setBulkActionNotice('');
    }, 5000);
  };

  const selectedRecordsList = useMemo(() => {
    return swineList.filter(s => selectedRecordIds.has(s.id));
  }, [swineList, selectedRecordIds]);

  const handleToggleSell = (swine: SwineRecord) => {
    const nextState = !swine.readyToSell;
    storageService.toggleSellStatus(swine.id, nextState);
    onRefresh();
  };

  const handleMarkSold = (swine: SwineRecord) => {
    storageService.markAsSold(swine.id);
    onRefresh();
  };

  const handleToggleArchive = (record: SwineRecord) => {
    if (record.isArchived) setRestoreConfirmRecord(record);
    else setArchiveConfirmRecord(record);
  };

  const canAddSwine = (record: SwineRecord) => Boolean(currentUser && record.farmerId && !record.isArchived &&
    (currentUser.role === 'super_admin' ||
      (currentUser.role === 'admin' && !currentUser.assignedBarangay?.trim()) ||
      ((currentUser.role === 'admin' || currentUser.role === 'focal') &&
        currentUser.assignedBarangay?.trim().toLowerCase() === record.barangay.trim().toLowerCase())));

  const getRecordActionOptions = (
    record: SwineRecord,
    farmerKey: string
  ): RecordActionOption[] => record.isArchived
    ? [
        { action: 'view', label: 'View Details' },
        { action: 'print', label: 'Print Record' },
        { action: 'pdf', label: 'Download PDF' },
        ...(canRestoreRecords ? [{ action: 'archive' as const, label: 'Restore Record' }] : []),
        ...(canPermanentlyDelete
          ? [{ action: 'delete' as const, label: 'Permanently Delete', destructive: true }]
          : []),
      ]
    : [
        { action: 'view', label: 'View Details' },
        ...(farmerKey ? [{ action: 'farmer' as const, label: 'View Farmer’s Swine' }] : []),
        ...(canAddSwine(record) ? [{ action: 'add-swine' as const, label: 'Add Swine' }] : []),
        ...(currentRole !== 'agent' ? [{ action: 'edit' as const, label: 'Edit Record' }] : []),
        ...(onViewOnMap ? [{ action: 'map' as const, label: 'View on GIS Map' }] : []),
        { action: 'print', label: 'Print Record' },
        { action: 'pdf', label: 'Download PDF' },
        { action: 'certificate', label: 'Generate Certificate' },
        ...(currentRole !== 'agent' && record.status !== 'sold'
          ? [
              { action: 'ready' as const, label: record.readyToSell ? 'Remove Ready to Sell' : 'Mark Ready to Sell' },
              { action: 'sold' as const, label: 'Mark as Sold' },
            ]
          : []),
        ...(canArchiveRecords ? [{ action: 'archive' as const, label: 'Archive Record' }] : []),
      ];

  const performRecordAction = (
    action: SwineRecordAction,
    swine: SwineRecord,
    farmerKey: string
  ) => {
    if (action === 'view') openRecord(swine);
    else if (action === 'farmer') {
      const nextExpandedKey = expandedFarmerKey === farmerKey ? null : farmerKey;
      setExpandedFarmerKey(nextExpandedKey);
      if (nextExpandedKey) {
        document.getElementById(`mobile-farmer-group-${encodeURIComponent(farmerKey)}`)?.scrollIntoView({
          behavior: 'smooth',
          block: 'nearest',
        });
      }
    }
    else if (action === 'add-swine' && canAddSwine(swine)) setAddSwineSource(swine);
    else if (action === 'map' && onViewOnMap) onViewOnMap(swine);
    else if (action === 'print') setPrintSingleRecord(swine);
    else if (action === 'pdf') requestRecordPdfDownload(swine);
    else if (action === 'certificate') onIssueCertificate(swine);
    else if (action === 'edit' && currentRole !== 'agent') onEditSwine(swine);
    else if (action === 'ready' && currentRole !== 'agent' && swine.status !== 'sold') handleToggleSell(swine);
    else if (action === 'sold' && currentRole !== 'agent' && swine.status !== 'sold') handleMarkSold(swine);
    else if (action === 'archive' && (swine.isArchived ? canRestoreRecords : canArchiveRecords)) handleToggleArchive(swine);
    else if (action === 'delete' && canPermanentlyDelete && swine.isArchived) {
      setPermanentDeleteConfirmation('');
      setPermanentDeleteConfirmRecord(swine);
    }
  };

  const renderExpandedFarmerRow = (farmerKey: string, rowId: string) => {
    const group = groupByKey.get(farmerKey);
    if (!group) return null;
    const panelId = `farmer-swines-${rowId}`;

    return (
      <tr key={`${rowId}-farmer-swines`} id={panelId}>
        <td
          colSpan={((currentRole === 'admin' && !showArchived) ? 16 : 15) + customDynamicColumns.length}
          className="border-b border-stone-200 bg-stone-50 px-5 py-3"
        >
          <div className="space-y-2">
            <h4 className="text-[10px] font-bold uppercase tracking-wide text-stone-600">
              Swine registered to {group.farmer.farmerName} ({group.records.length} swine)
            </h4>
            {group.records.map(record => {
              const registeredAt = new Date(record.registeredAt);
              const gender = record.gender || record.sex;
              const sexLabel = gender === 'male'
                ? 'Male (Intact)'
                : gender === 'female'
                  ? 'Female (Gilt/Sow)'
                  : gender === 'castrated'
                    ? 'Castrated'
                    : 'Sex not recorded';
              const selected = selectedRecordIds.has(record.id);

              return (
                <article
                  key={record.id}
                  className={`rounded-xl border p-3 shadow-2xs ${
                    selected ? 'border-amber-300 bg-amber-50/70' : 'border-stone-200 bg-white'
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-3">
                    {currentRole === 'admin' && !showArchived && (
                      <input
                        type="checkbox"
                        checked={selected}
                        onChange={() => handleToggleSelectRecord(record.id)}
                        className="h-4 w-4 rounded border-stone-300 accent-emerald-700"
                        aria-label={`Select swine record ${record.computedPigId || record.earTagNo || record.id}`}
                      />
                    )}
                    <SwinePhoto src={record.photoUrl} className="h-12 w-12 shrink-0" />
                    <div className="min-w-[190px] flex-1 space-y-0.5">
                      <p className="font-mono text-xs font-black text-emerald-950">
                        <Lock className="mr-1 inline h-3 w-3 text-stone-400" />
                        {record.computedPigId || record.pigIdTag || record.earTagNo}
                      </p>
                      <p className="text-[10px] text-stone-500">
                        {Number.isNaN(registeredAt.getTime())
                          ? 'Registration date unavailable'
                          : `Reg: ${registeredAt.toLocaleDateString()}`}
                        <span className="ml-2">{record.isSynced === false ? '· Pending Sync' : '· Synced'}</span>
                      </p>
                      <p className="text-xs font-semibold text-stone-800">{record.breed || record.swineType || 'Breed not recorded'}</p>
                      <p className="text-[11px] text-stone-600">
                        {sexLabel} · Brgy. {record.barangay || translateInterfaceText("Not recorded")} · DOB: {record.birthDate ? formatDobDisplay(record.birthDate) : translateInterfaceText("Not recorded")} · Age: {record.computedAgeLabel || 'Unavailable'}
                      </p>
                      <p className="text-[10px] text-stone-500"><InterfaceText source="Status:" />{getStatusLabel(record.status)} · Type: {getSwineTypeLabel(record.swineType)} · Est. weight: {record.computedEstimatedWeight || '—'} · Actual weight: {record.computedActualWeight ? `${record.computedActualWeight} kg` : '—'}
                      </p>
                      <p className="text-[10px] text-stone-500">
                        Farm scale: {getFarmScaleLabel(record.computedFarmScale)} · ASF zone: {record.computedAsfZone || getBarangayASFZone(record.barangay || '')} · Biosecurity: {record.computedHasWarning ? translateInterfaceText("Warning") : 'No warning'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 sm:ml-auto">
                      <RecordActionMenu
                        label={`Actions for ${record.computedPigId || record.pigIdTag || record.earTagNo}`}
                        actions={getRecordActionOptions(record, farmerKey)}
                        onAction={action => performRecordAction(action, record, farmerKey)}
                        disabled={isSavingRecordAction}
                      />
                    </div>
                  </div>
                  {customDynamicColumns.length > 0 && (
                    <div className="mt-2 grid grid-cols-1 gap-2 border-t border-stone-100 pt-2 sm:grid-cols-2 lg:grid-cols-3">
                      {customDynamicColumns.map(item => (
                        <div key={item.field.id} className="text-[10px] text-stone-600">
                          <span className="font-bold">{registryFieldLabel(item.field)}: </span>
                          {formatFieldValue(getFieldValue(record, item.field), item.field)}
                        </div>
                      ))}
                    </div>
                  )}
                </article>
              );
            })}
            {currentRole !== 'agent' && (
              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={() => onAddSwine(group.farmer)}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-emerald-800"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Swine
                </button>
              </div>
            )}
          </div>
        </td>
      </tr>
    );
  };

  // Export to CSV with fully recalculated derived values
  const exportToExcel = () => {
    const headers = [
      'Swine ID / Registry ID',
      'Farmer Name',
      'Farmer Contact',
      'Barangay',
      'Breed',
      'Sex',
      'Date of Birth',
      'Current Age (Calculated)',
      'Age (Days)',
      'Age (Months)',
      'Estimated Weight (kg)',
      'Actual Weight (kg)',
      'Swine Type',
      'Farm Scale',
      'ASF Zone',
      'Biosecurity Warning',
      'Status',
      'Market Ready',
      'Estimated Price (PHP)',
      'Registered Date',
    ];

    const allHeaders = [...headers, ...customDynamicColumns.map(c => c.field.label)];
    const rows = sortedRecords.map(s => [
      s.computedPigId, s.farmerName, s.farmerContact, s.barangay,
      s.breed || 'Standard Commercial', (s.gender || s.sex || '').toUpperCase(),
      s.computedDobFormatted, s.computedAgeLabel, s.computedAgeDays, s.computedAgeMonths,
      s.computedEstimatedWeight, s.computedActualWeight, (s.swineType || '').toUpperCase(),
      s.computedFarmScale, s.computedAsfZone, s.computedHasWarning ? 'WARNING' : 'SAFE',
      (s.status || '').toUpperCase(), s.computedIsReady ? 'YES' : 'NO', s.estimatedPricePhp || 0,
      s.registeredAt && !Number.isNaN(Date.parse(s.registeredAt)) ? new Date(s.registeredAt).toISOString().split('T')[0] : '',
      ...customDynamicColumns.map(c => formatFieldValue(getFieldValue(s, c.field), c.field)),
    ]);
    const csvContent = [allHeaders, ...rows].map(row => row.map(csvCell).join(',')).join('\r\n');
    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `DA_Hinunangan_Swine_Records_${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
    logExportEvent('swine_records', 'csv', rows.length);
    URL.revokeObjectURL(url);
  };

  // Export to Word Document (.DOC)
  const exportToWord = () => {
    const tableRowsHtml = sortedRecords
      .map((s, i) => {
        const customCells = customDynamicColumns
          .map(c => {
            const v = getFieldValue(s, c.field);
            const formatted = formatFieldValue(v, c.field);
            return `<td style="padding: 6px; border: 1px solid #ccc;">${escapeHtml(formatted)}</td>`;
          })
          .join('');

        return `
        <tr style="border-bottom: 1px solid #ddd;">
          <td style="padding: 6px; border: 1px solid #ccc; font-weight: bold; font-family: monospace;">${escapeHtml(s.computedPigId)}</td>
          <td style="padding: 6px; border: 1px solid #ccc;">${escapeHtml(s.farmerName)}</td>
          <td style="padding: 6px; border: 1px solid #ccc;">${escapeHtml(s.barangay)}</td>
          <td style="padding: 6px; border: 1px solid #ccc;">${escapeHtml(s.breed || 'Standard')}</td>
          <td style="padding: 6px; border: 1px solid #ccc;">${escapeHtml(s.gender ? s.gender.toUpperCase() : (s.sex ? s.sex.toUpperCase() : '—'))}</td>
          <td style="padding: 6px; border: 1px solid #ccc;">${escapeHtml(s.computedDobFormatted || '—')}</td>
          <td style="padding: 6px; border: 1px solid #ccc; font-weight: bold;">${escapeHtml(s.computedAgeLabel)}</td>
          <td style="padding: 6px; border: 1px solid #ccc;">${escapeHtml(s.computedEstimatedWeight)}</td>
          <td style="padding: 6px; border: 1px solid #ccc;">${s.computedActualWeight ? `${escapeHtml(s.computedActualWeight)} kg` : '—'}</td>
          <td style="padding: 6px; border: 1px solid #ccc;">${escapeHtml(s.swineType.toUpperCase())}</td>
          <td style="padding: 6px; border: 1px solid #ccc;">${escapeHtml(s.computedFarmScale)}</td>
          <td style="padding: 6px; border: 1px solid #ccc; font-weight: bold; color: ${s.computedAsfZone === 'RED' ? '#b91c1c' : s.computedAsfZone === 'PINK' ? '#db2777' : s.computedAsfZone === 'YELLOW' ? '#d97706' : '#15803d'};">${escapeHtml(s.computedAsfZone)}</td>
          <td style="padding: 6px; border: 1px solid #ccc; font-weight: bold;">${escapeHtml(s.computedIsReady ? 'READY FOR SALE' : s.status.toUpperCase())}</td>
          ${customCells}
        </tr>
      `;
      })
      .join('');

    const customWordHeaders = customDynamicColumns
      .map(c => `<th style="padding: 6px; border: 1px solid #15803d;">${escapeHtml(c.field.label)}</th>`)
      .join('');

    const wordContent = `
      <html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
      <head><title>DA Hinunangan Swine Records Registry</title>
      <style>
        body { font-family: Arial, sans-serif; font-size: 9.5pt; }
        h2, h3 { color: #15803d; margin-bottom: 2px; }
        table { border-collapse: collapse; width: 100%; margin-top: 15px; font-size: 8.5pt; }
      </style>
      </head>
      <body>
        <div style="text-align: center; margin-bottom: 20px;">
          <p style="margin: 0; font-size: 10pt;">Republic of the Philippines • Province of Southern Leyte</p>
          <h2 style="margin: 4px 0;">MUNICIPALITY OF HINUNANGAN</h2>
          <h3 style="margin: 0;">DEPARTMENT OF AGRICULTURE - SWINE REGISTRY RECORDS</h3>
          <p style="margin-top: 4px; font-size: 9pt; color: #555;">Official Swine Registry Summary • Generated: ${escapeHtml(new Date().toLocaleDateString())}</p>
        </div>
        <table>
          <thead>
            <tr style="background-color: #15803d; color: white;">
              <th style="padding: 6px; border: 1px solid #15803d;">Pig ID Tag</th>
              <th style="padding: 6px; border: 1px solid #15803d;">Farmer</th>
              <th style="padding: 6px; border: 1px solid #15803d;">Barangay</th>
              <th style="padding: 6px; border: 1px solid #15803d;">Breed</th>
              <th style="padding: 6px; border: 1px solid #15803d;">Sex</th>
              <th style="padding: 6px; border: 1px solid #15803d;">Date of Birth</th>
              <th style="padding: 6px; border: 1px solid #15803d;">Current Age</th>
              <th style="padding: 6px; border: 1px solid #15803d;">Est. Weight</th>
              <th style="padding: 6px; border: 1px solid #15803d;">Actual Weight</th>
              <th style="padding: 6px; border: 1px solid #15803d;">Type</th>
              <th style="padding: 6px; border: 1px solid #15803d;">Farm Scale</th>
              <th style="padding: 6px; border: 1px solid #15803d;">ASF Zone</th>
              <th style="padding: 6px; border: 1px solid #15803d;">Status</th>
              ${customWordHeaders}
            </tr>
          </thead>
          <tbody>
            ${tableRowsHtml}
          </tbody>
        </table>
        <div style="margin-top: 40px; display: flex; justify-content: space-between;">
          <div style="width: 250px; text-align: center;">
            <p>Prepared by:</p>
            <br/><br/>
            <p style="border-top: 1px solid #000; font-weight: bold; margin-top: 20px;">${escapeHtml(currentUser?.name || 'Authorized DA Focal Person')}</p>
            <p style="font-size: 9pt; margin: 0;">Agricultural Extension Worker</p>
          </div>
        </div>
      </body>
      </html>
    `;

    const blob = new Blob([wordContent], { type: 'application/msword;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `DA_Hinunangan_Swine_Records_${escapeHtml(new Date().toISOString().split('T')[0])}.doc`;
    logExportEvent('swine_records', 'doc', sortedRecords.length);
    link.click();
    URL.revokeObjectURL(url);
  };

  const displayedActiveFields = activeFields.filter(f => visibleColumnIds[f.field.id] !== false);

  const standardFieldKeys = useMemo(() => new Set([
    'pig_id_tag',
    'computed_pig_id',
    'ear_tag',
    'ear_tag_no',
    'farmer_name',
    'farmer',
    'barangay',
    'birth_date',
    'age',
    'estimated_weight',
    'actual_weight',
    'swine_type',
    'swine_category',
    'farm_scale',
    'farm_classification',
    'asf_zone',
    'biosecurity',
    'status'
  ]), []);

  const standardFieldIds = useMemo(() => new Set([
    'fld_ear_tag',
    'fld_farmer_name',
    'fld_barangay',
    'fld_birth_date',
    'fld_weight_kg',
    'fld_swine_category',
    'fld_farm_classification'
  ]), []);

  // Extra columns only for fields that no fixed column already shows (no Breed/Sex/contact/ready twice).
  const customDynamicColumns = useMemo(() => recordTableExtraColumns(displayedActiveFields).filter(item => {
    const k = item.fieldKey.toLowerCase();
    const id = item.field.id.toLowerCase();
    return !standardFieldKeys.has(k) && !standardFieldIds.has(id);
  }), [displayedActiveFields, standardFieldKeys, standardFieldIds]);
  // The column chooser lists only the columns it can actually show or hide.
  const configurableColumns = useMemo(() => recordTableExtraColumns(activeFields), [activeFields]);
  const printableFields = useMemo(() => recordPrintColumns(activeFields), [activeFields]);

  // Helper Badge Color Renderers
  const getFarmScaleBadge = (scale: FarmScale) => {
    switch (scale) {
      case 'COMMERCIAL_LARGE':
        return <span className="px-2 py-0.5 rounded text-[10px] font-black bg-purple-100 text-purple-800 border border-purple-200">COMMERCIAL_LARGE</span>;
      case 'COMMERCIAL_MEDIUM':
        return <span className="px-2 py-0.5 rounded text-[10px] font-black bg-blue-100 text-blue-800 border border-blue-200">COMMERCIAL_MEDIUM</span>;
      case 'BACKYARD':
      default:
        return <span className="px-2 py-0.5 rounded text-[10px] font-black bg-stone-100 text-stone-700 border border-stone-200">BACKYARD</span>;
    }
  };

  const getAsfZoneBadge = (zone: ASFZone) => {
    switch (zone) {
      case 'RED':
        return <span className="px-2 py-0.5 rounded text-[10px] font-black bg-red-100 text-red-800 border border-red-300">RED</span>;
      case 'PINK':
        return <span className="px-2 py-0.5 rounded text-[10px] font-black bg-pink-100 text-pink-800 border border-pink-300">PINK</span>;
      case 'YELLOW':
        return <span className="px-2 py-0.5 rounded text-[10px] font-black bg-amber-100 text-amber-800 border border-amber-300">YELLOW</span>;
      case 'GREEN':
      default:
        return <span className="px-2 py-0.5 rounded text-[10px] font-black bg-emerald-100 text-emerald-800 border border-emerald-300">GREEN</span>;
    }
  };

  return (
    <div className="swine-records-page mx-auto max-w-7xl space-y-6 px-3 py-6 sm:px-4">
      {addSwineSource && currentUser && canAddSwine(addSwineSource) && (
        <AddFarmerSwineModal source={addSwineSource} barangays={barangays} user={currentUser}
          onClose={() => setAddSwineSource(null)}
          onSaved={(count, pending) => {
            setAddSwineSource(null);
            setRecordActionNotice({
              message: pending ? `${count} swine · Pending Sync` : `${count} swine saved to the registry.`,
              success: true,
            });
            if (!pending) void handleFetchFromDatabase(true);
          }} />
      )}
      {/* Top Header & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-stone-200 shadow-xs">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-bold text-stone-900 sm:text-xl">{t('records_title', 'Swine Records Registry')}</h2>
            <span className="bg-emerald-100 text-emerald-800 text-xs font-bold px-2.5 py-0.5 rounded-full">
              {t('records_heads_count', { count: totalRecords }, `${totalRecords} Heads`)}
            </span>
            {currentRole === 'focal' && currentUser?.assignedBarangay && (
              <span className="bg-stone-100 text-stone-700 text-xs font-semibold px-2 py-0.5 rounded-full border border-stone-200">
                Brgy. {currentUser.assignedBarangay}<InterfaceText source="Scope" /></span>
            )}
          </div>
          <p className="text-xs text-stone-500 mt-1">
            {t('records_subtitle', 'Centralized Hinunangan swine registry with immutable Pig ID tags, automated age & weight recalculations, and dynamic biosecurity tracking.')}
          </p>
        </div>

        <div className="flex w-full flex-col items-stretch gap-2 sm:w-auto sm:flex-row sm:items-center">
          {currentRole !== 'agent' && <button
            type="button"
            aria-pressed={showArchived}
            onClick={() => {
              setShowArchived(value => !value);
              setCurrentPage(1);
            }}
            className={`inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border px-3 text-xs font-bold transition sm:w-auto ${
              showArchived
                ? 'border-amber-400 bg-amber-100 text-amber-950'
                : 'border-stone-300 bg-white text-stone-700 hover:bg-amber-50'
            }`}
          >
            <Archive className="h-4 w-4" />
            <span>Record Archives</span>
            <span className="rounded-full bg-white/80 px-2 py-0.5 text-[10px]">
              {swineList.filter(record => record.isArchived).length}
            </span>
          </button>}
          {currentRole !== 'agent' && (
            <button
              type="button"
              onClick={() => onAddSwine()}
              className="order-first inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-1.5 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-600 sm:order-last sm:w-auto"
            >
              <Plus className="w-4 h-4" />
              <span>{t('records_register_swine', 'Register Swine')}</span>
            </button>
          )}

          <details className="relative" ref={moreActionsRef} onToggle={event => {
            if (!event.currentTarget.open) return;
            const bounds = event.currentTarget.querySelector('summary')!.getBoundingClientRect();
            const workspace = event.currentTarget.closest('main')?.getBoundingClientRect();
            const leftEdge = (workspace?.left || 0) + 12;
            const rightEdge = Math.min(window.innerWidth, workspace?.right || window.innerWidth) - 12;
            const width = Math.min(384,rightEdge - leftEdge);
            const top = Math.min(bounds.bottom + 8,window.innerHeight - 160);
            setMoreActionsPosition({position:'fixed',left:Math.max(leftEdge,Math.min(bounds.right - width,rightEdge - width)),top,width,maxHeight:Math.max(120,window.innerHeight - top - 12)});
          }}>
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-center gap-2 rounded-xl border border-stone-300 bg-white px-3 text-xs font-semibold text-stone-700 hover:bg-stone-50 focus-visible:outline-2 focus-visible:outline-emerald-700 [&::-webkit-details-marker]:hidden"><InterfaceText source="More actions" /><ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            </summary>
            <div style={moreActionsPosition} className="absolute right-0 z-40 max-h-[min(70vh,36rem)] w-[min(24rem,calc(100vw-2rem))] overflow-y-auto rounded-xl border border-stone-200 bg-white p-3 shadow-xl">
              <div className="space-y-1 border-b border-stone-100 pb-2">
                <p className="px-2 text-[10px] font-bold uppercase tracking-wide text-stone-500">Records</p>
                <button
                  type="button"
                  onClick={event => {
                    void handleFetchFromDatabase(true);
                    event.currentTarget.closest('details')?.removeAttribute('open');
                  }}
                  disabled={isRefreshingDb || isLoadingDb}
                  className="flex min-h-11 w-full items-center gap-2 rounded-lg px-2 text-left text-xs font-semibold text-stone-800 hover:bg-emerald-50 disabled:opacity-50"
                  title="Fetch latest records directly from database"
                >
                  <RotateCw className={`h-4 w-4 text-emerald-700 ${isRefreshingDb ? 'animate-spin' : ''}`} />
                  {isRefreshingDb ? t('loading_records', 'Loading Records...') : t('records_refresh', 'Refresh Records')}
                </button>
              </div>
              <div className="space-y-1">
                <p className="px-2 text-[10px] font-bold uppercase tracking-wide text-stone-500">Display</p>
                <button
                  type="button"
                  onClick={event => {
                    setReadyFilter(readyFilter === 'ready' ? 'all' : 'ready');
                    event.currentTarget.closest('details')?.removeAttribute('open');
                  }}
                  className="flex min-h-11 w-full items-center gap-2 rounded-lg px-2 text-left text-xs font-semibold text-stone-800 hover:bg-amber-50"
                >
                  <Sparkles className="h-4 w-4 text-amber-600" />
                  {readyFilter === 'ready' ? 'Show all records' : translateInterfaceText("Ready to Sell")}
                </button>
                <button
                  type="button"
                  onClick={event => {
                    setShowColumnPicker(value => !value);
                    event.currentTarget.closest('details')?.removeAttribute('open');
                  }}
                  className="flex min-h-11 w-full items-center gap-2 rounded-lg px-2 text-left text-xs font-semibold text-stone-800 hover:bg-stone-50"
                >
                  <Columns className="h-4 w-4 text-emerald-700" />
                  {showColumnPicker ? 'Close column controls' : 'Choose visible columns'}
                </button>
              </div>

              {currentRole !== 'agent' && (
                <div className="mt-2 space-y-1 border-t border-stone-100 pt-2">
                  <p className="px-2 text-[10px] font-bold uppercase tracking-wide text-stone-500">Import records</p>
                  {([
                    ['csv', 'Import CSV', FileSpreadsheet],
                    ['xlsx', 'Import Excel Spreadsheet', FileSpreadsheet],
                    ['all', 'Import JSON / Records File', Upload],
                  ] as const).map(([fileType, label, Icon]) => (
                    <button
                      key={fileType}
                      type="button"
                      onClick={event => {
                        setImportFileType(fileType);
                        setShowImportModal(true);
                        event.currentTarget.closest('details')?.removeAttribute('open');
                      }}
                      className="flex min-h-11 w-full items-center gap-2 rounded-lg px-2 text-left text-xs font-semibold text-stone-800 hover:bg-purple-50"
                    >
                      <Icon className="h-4 w-4 text-purple-700" />
                      {label}
                    </button>
                  ))}
                </div>
              )}

              <div className="mt-2 space-y-1 border-t border-stone-100 pt-2">
                <p className="px-2 text-[10px] font-bold uppercase tracking-wide text-stone-500">Print and export</p>
                <button
                  type="button"
                  onClick={event => {
                    setActivePrintColumns(printableFields);
                    setShowPrintModal(true);
                    event.currentTarget.closest('details')?.removeAttribute('open');
                  }}
                  className="flex min-h-11 w-full items-center gap-2 rounded-lg px-2 text-left text-xs font-semibold text-stone-800 hover:bg-emerald-50"
                >
                  <Printer className="h-4 w-4 text-emerald-700" />
                  Print current records ({totalRecords})
                </button>
                <button
                  type="button"
                  onClick={event => {
                    exportToExcel();
                    event.currentTarget.closest('details')?.removeAttribute('open');
                  }}
                  className="flex min-h-11 w-full items-center gap-2 rounded-lg px-2 text-left text-xs font-semibold text-stone-800 hover:bg-emerald-50"
                >
                  <FileSpreadsheet className="h-4 w-4 text-emerald-700" />
                  Export Excel (.CSV)
                </button>
                <button
                  type="button"
                  onClick={event => {
                    exportToWord();
                    event.currentTarget.closest('details')?.removeAttribute('open');
                  }}
                  className="flex min-h-11 w-full items-center gap-2 rounded-lg px-2 text-left text-xs font-semibold text-stone-800 hover:bg-blue-50"
                >
                  <FileText className="h-4 w-4 text-blue-700" />
                  Export Word (.DOC)
                </button>
                <button
                  type="button"
                  onClick={event => {
                    const initial: Record<string, boolean> = {};
                    printableFields.forEach(field => {
                      initial[field.field.id] = true;
                    });
                    setPrintSelectedColumnIds(initial);
                    setPrintValidationError(null);
                    setShowPrintSelectModal(true);
                    event.currentTarget.closest('details')?.removeAttribute('open');
                  }}
                  className="flex min-h-11 w-full items-center gap-2 rounded-lg px-2 text-left text-xs font-semibold text-stone-800 hover:bg-stone-50"
                >
                  <SlidersHorizontal className="h-4 w-4 text-stone-600" />
                  Select print columns
                </button>
              </div>
            </div>
          </details>

          {/* Bulk archive is the safe default for removing active records. */}
          {currentRole === 'admin' && !showArchived && selectedRecordIds.size > 0 && (
            <button
              type="button"
              onClick={() => setShowBulkDeleteModal(true)}
              className="px-3.5 py-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer shadow-sm animate-fadeIn"
              title={`Archive ${selectedRecordIds.size} selected records`}
            >
              <Archive className="w-3.5 h-3.5" />
              <span>Bulk Archive ({selectedRecordIds.size})</span>
            </button>
          )}
        </div>
      </div>

      {/* Column Visibility Panel */}
      {showColumnPicker && (
        <div className="bg-white p-5 rounded-2xl border border-emerald-200 shadow-sm space-y-3 animate-fadeIn">
          <div className="flex items-center justify-between border-b border-stone-100 pb-2">
            <div>
              <div className="flex items-center gap-1.5 min-w-0">
                <h3 className="font-bold text-xs text-stone-900 flex items-center gap-1.5">
                <Columns className="w-4 h-4 text-emerald-700" />
                {t('records_customize_cols_title', 'Customize Swine Records Table Columns')}
              </h3>
                <InfoHint className="text-stone-500">{t('records_customize_cols_desc', 'Toggle column visibility to personalize your records view.')}</InfoHint>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={resetColumnsToDefault}
                className="text-[11px] text-emerald-700 font-semibold hover:underline cursor-pointer"
              >
                {t('records_show_all', 'Show All')}
              </button>
              <button
                type="button"
                onClick={() => setShowColumnPicker(false)}
                className="text-stone-400 hover:text-stone-700 p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2 pt-1 text-xs">
            {configurableColumns.map(item => {
              const isChecked = visibleColumnIds[item.field.id] !== false;
              return (
                <label
                  key={item.field.id}
                  className={`flex items-center gap-2 p-2 rounded-xl border cursor-pointer transition ${
                    isChecked
                      ? 'bg-emerald-50/50 border-emerald-300 text-stone-900 font-medium'
                      : 'bg-stone-50 border-stone-200 text-stone-400'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={isChecked}
                    onChange={() => toggleColumnVisibility(item.field.id)}
                    className="w-3.5 h-3.5 text-emerald-600 rounded border-stone-300 focus:ring-emerald-500"
                  />
                  <span className="truncate text-[11px]" title={registryFieldLabel(item.field)}>
                    {registryFieldLabel(item.field)}
                  </span>
                </label>
              );
            })}
          </div>
        </div>
      )}

      {refreshNotice && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-300 text-emerald-900 font-bold rounded-2xl flex items-center justify-between shadow-2xs animate-fadeIn">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700" />
            <span>{refreshNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setRefreshNotice('')}
            className="text-emerald-700 hover:text-emerald-950 text-xs cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {dbError && (
        <div className="p-4 bg-rose-50 border border-rose-300 text-rose-900 rounded-2xl flex items-center justify-between shadow-2xs animate-fadeIn">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-5 h-5 text-rose-700 shrink-0" />
            <div>
              <p className="font-bold text-xs text-rose-950"><InterfaceText source="Unable to load Swine Records." /></p>
              <p className="text-[11px] text-rose-700 font-medium"><InterfaceText source="The system could not retrieve records from the database." />{" "}{<LocalizedFeedback value={dbError} />}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => handleFetchFromDatabase(true)}
            className="px-3 py-1.5 rounded-xl bg-rose-700 hover:bg-rose-800 text-white font-bold text-xs shrink-0 shadow-2xs transition cursor-pointer flex items-center gap-1.5 ml-4"
          >
            <RotateCw className="w-3.5 h-3.5" />
            <span><InterfaceText source="Retry" /></span>
          </button>
        </div>
      )}

      {importSuccessMsg && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold rounded-2xl flex items-center justify-between shadow-2xs animate-fadeIn">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>{<LocalizedFeedback value={importSuccessMsg} />}</span>
          </div>
          <button
            type="button"
            onClick={() => setImportSuccessMsg('')}
            className="text-emerald-700 hover:text-emerald-900 text-xs cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* Comprehensive Search & Filters Suite */}
      <div className="bg-white p-4 sm:p-5 rounded-2xl border border-stone-200 shadow-xs space-y-3.5">
        {/* Real-time Search Filter Bar */}
        <div className="space-y-2">
          <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2.5">
            {/* Search Input Box */}
            <div className="relative flex-1">
              <Search
                className={`w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 transition-colors pointer-events-none ${
                  searchTerm ? 'text-emerald-700' : 'text-stone-400'
                }`}
              />
              <input
                type="text"
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Escape') setSearchTerm('');
                }}
                placeholder={
                  searchScope === 'tag'
                    ? 'Search by Pig ID Tag'
                    : searchScope === 'owner'
                    ? 'Search by Farmer Name'
                    : 'Search by Pig ID Tag or Farmer Name'
                }
                className={`min-h-11 w-full rounded-xl border py-2.5 pl-10 pr-28 text-xs font-medium transition focus:outline-hidden ${
                  searchTerm
                    ? 'border-emerald-600 bg-emerald-50/25 ring-2 ring-emerald-600/15'
                    : 'border-stone-300 bg-white hover:border-stone-400 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20'
                }`}
              />

              {/* Inside right: Live Match Counter & Clear Button */}
              <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                {searchTerm.trim() && (
                  <>
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md border ${
                        totalRecords > 0
                          ? 'bg-emerald-50 text-emerald-850 border-emerald-200'
                          : 'bg-rose-50 text-rose-800 border-rose-200'
                      }`}
                    >
                      {totalRecords} {totalRecords === 1 ? 'match' : 'matches'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSearchTerm('')}
                      className="p-1 text-stone-400 hover:text-stone-700 hover:bg-stone-100 rounded-md transition cursor-pointer"
                      title="Clear search (Esc)"
                      aria-label="Clear search"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Dedicated Search Scope Selector */}
            <div className="flex min-h-11 w-full flex-wrap items-center gap-1 self-start rounded-xl border border-stone-200 bg-stone-100 p-1 text-xs md:w-auto md:flex-nowrap md:self-auto">
              <span className="text-[10px] font-bold uppercase text-stone-400 px-1.5 tracking-wider hidden lg:inline">
                {t('records_scope', 'Scope')}:
              </span>
              <button
                type="button"
                onClick={() => setSearchScope('all')}
                className={`min-h-11 flex-1 rounded-lg px-2 py-1.5 font-bold text-xs transition cursor-pointer ${
                  searchScope === 'all'
                    ? 'bg-white text-stone-900 shadow-2xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                {t('records_all_fields', 'All Fields')}
              </button>
              <button
                type="button"
                onClick={() => setSearchScope('tag')}
                className={`inline-flex min-h-11 flex-1 items-center justify-center gap-1 rounded-lg px-2 py-1.5 font-bold text-xs transition cursor-pointer ${
                  searchScope === 'tag'
                    ? 'bg-emerald-800 text-white shadow-2xs'
                    : 'text-stone-600 hover:text-emerald-800'
                }`}
              >
                <Tag className="w-3 h-3" />
                <span>{t('records_tag_id', 'Tag ID')}</span>
              </button>
              <button
                type="button"
                onClick={() => setSearchScope('owner')}
                className={`inline-flex min-h-11 flex-1 items-center justify-center gap-1 rounded-lg px-2 py-1.5 font-bold text-xs transition cursor-pointer ${
                  searchScope === 'owner'
                    ? 'bg-emerald-800 text-white shadow-2xs'
                    : 'text-stone-600 hover:text-emerald-800'
                }`}
              >
                <User className="w-3 h-3" />
                <span>{t('records_owner_name', 'Owner Name')}</span>
              </button>
            </div>
          </div>

          {/* Real-time search status notice */}
          {searchTerm.trim() && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-xs text-stone-500">
              <div className="flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse"></span>
                <span className="text-[11px]">
                  Filtering by{' '}
                  <strong className="text-stone-900">
                    {searchScope === 'tag'
                      ? 'Tag ID / Ear Tag'
                      : searchScope === 'owner'
                      ? 'Owner / Raiser Name'
                      : 'Tag ID & Owner Name'}
                  </strong>{' '}
                  matching <strong className="text-emerald-900">&ldquo;{searchTerm}&rdquo;</strong> ({totalRecords} found)
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="text-[11px] text-emerald-800 hover:text-emerald-950 font-semibold cursor-pointer underline"
              >
                {t('common_reset', 'Reset')} (Esc)
              </button>
            </div>
          )}
        </div>

        {/* Primary filters remain visible; secondary filters stay available below. */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-2 border-t border-stone-100">
          {/* Barangay Filter */}
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-stone-600"><InterfaceText source="Barangay" /></label>
            <select
              value={selectedBarangay}
              disabled={currentRole === 'focal'}
              onChange={e => setSelectedBarangay(e.target.value)}
              className="min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3 py-2 font-medium focus:ring-2 focus:ring-emerald-600 focus:outline-hidden disabled:bg-stone-100"
            >
              <option value="all">{t('records_all_barangays', 'All Barangays')} ({barangays.length})</option>
              {barangays.map(b => (
                <option key={b.id} value={b.name}>
                  Brgy. {b.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold text-stone-600"><InterfaceText source="Record status" /></label>
            <select
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value)}
              className="min-h-11 w-full rounded-xl border border-stone-300 bg-white px-3 py-2 font-medium focus:ring-2 focus:ring-emerald-600 focus:outline-hidden"
            >
              <option value="all">{translateInterfaceText("All Statuses")}</option>
              <option value="active">{translateInterfaceText("Active")}</option>
              <option value="ready">{translateInterfaceText("Ready for Sale")}</option>
              <option value="sold">{translateInterfaceText("Sold")}</option>
              <option value="quarantined">{translateInterfaceText("Quarantined")}</option>
              <option value="sick">Suspected / Sick</option>
            </select>
          </div>
        </div>

        <details className="group border-t border-stone-100 pt-2">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-xs font-bold text-stone-700 focus-visible:outline-2 focus-visible:outline-emerald-700 [&::-webkit-details-marker]:hidden">
            <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" aria-hidden="true" /><InterfaceText source="Advanced filters" /><span className="rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-bold text-stone-600">{activeFilterCount} active</span>
          </summary>
          <div className="mt-3 space-y-3">
            {customDynamicColumns.some(item => item.field.filterable !== false) && <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {customDynamicColumns.filter(item => item.field.filterable !== false).map(item => <label key={item.field.id} className="text-[11px] font-semibold text-stone-600">
                {registryFieldLabel(item.field)}
                <input type="search" aria-label={`Filter ${registryFieldLabel(item.field)}`} placeholder={`Filter ${registryFieldLabel(item.field)}…`} value={customColumnFilters[item.field.id] || ''} onChange={event => setCustomColumnFilters(previous => ({...previous,[item.field.id]:event.target.value}))} className="mt-1 block w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs" />
              </label>)}
            </div>}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">

          {/* Swine Type Filter */}
          <div>
            <select
              value={swineTypeFilter}
              onChange={e => setSwineTypeFilter(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-white font-medium focus:ring-2 focus:ring-emerald-600 focus:outline-hidden"
            >
              <option value="all">{t('records_all_swine_types', 'All Swine Types')}</option>
              <option value="boar">{t('swine_type_breeding_boar', 'Breeding Boar')}</option>
              <option value="sow">{t('swine_type_breeding_sow', 'Breeding Sow')}</option>
              <option value="piglet">{t('swine_type_piglet', 'Piglet')}</option>
              <option value="grower">{t('swine_type_grower', 'Grower')}</option>
              <option value="finisher">{t('swine_type_finisher', 'Finisher')}</option>
            </select>
          </div>

          {/* Farm Scale Filter */}
          <div>
            <select
              value={farmScaleFilter}
              onChange={e => setFarmScaleFilter(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-white font-medium focus:ring-2 focus:ring-emerald-600 focus:outline-hidden"
            >
              <option value="all">{t('records_all_farm_scales', 'All Farm Scales')}</option>
              <option value="BACKYARD">{t('scale_backyard', 'Backyard')}</option>
              <option value="COMMERCIAL_MEDIUM">{t('scale_commercial_medium', 'Commercial Medium')}</option>
              <option value="COMMERCIAL_LARGE">{t('scale_commercial_large', 'Commercial Large')}</option>
            </select>
          </div>

          {/* ASF Zone Filter */}
          <div>
            <select
              value={asfZoneFilter}
              onChange={e => setAsfZoneFilter(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-white font-medium focus:ring-2 focus:ring-emerald-600 focus:outline-hidden"
            >
              <option value="all">{t('records_all_asf_zones', 'All ASF Zones')}</option>
              <option value="RED">{t('zone_red', 'RED Zone (Infected)')}</option>
              <option value="PINK">{t('zone_pink', 'PINK Zone (Buffer)')}</option>
              <option value="YELLOW">{t('zone_yellow', 'YELLOW Zone (Surveillance)')}</option>
              <option value="GREEN">{t('zone_dark_green', 'GREEN Zone (Free)')}</option>
            </select>
          </div>
        </div>

        {/* Advanced status, biosecurity, age, sorting, and archive controls */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 text-xs">
          {/* Biosecurity Warning Filter */}
          <div>
            <select
              value={biosecurityFilter}
              onChange={e => setBiosecurityFilter(e.target.value as any)}
              className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-white font-medium focus:ring-2 focus:ring-emerald-600 focus:outline-hidden"
            >
              <option value="all">{t('records_biosecurity_all', 'Biosecurity: All')}</option>
              <option value="warning">⚠ {t('records_biosecurity_warning', 'Biosecurity Warning')}</option>
              <option value="no_warning">{t('records_biosecurity_safe', 'Biosecurity Safe')}</option>
            </select>
          </div>

          {/* Age Dynamic Filter */}
          <div>
            <select
              value={ageFilter}
              onChange={e => setAgeFilter(e.target.value as any)}
              className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-white font-medium focus:ring-2 focus:ring-emerald-600 focus:outline-hidden"
              aria-label="Filter by Age"
            >
              <option value="all">All Ages</option>
              <option value="under_1m">Under 1 Month</option>
              <option value="1_3m">1–3 Months</option>
              <option value="4_6m">4–6 Months</option>
              <option value="7_12m">7–12 Months</option>
              <option value="over_1y">Over 1 Year</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold text-stone-600">Registration date</label>
            <div className="grid grid-cols-2 gap-2">
              <input type="date" aria-label="Registered from" value={registeredFrom} max={registeredTo || undefined} onChange={e => setRegisteredFrom(e.target.value)} className="min-h-11 min-w-0 w-full rounded-xl border border-stone-300 bg-white px-2 text-xs" />
              <input type="date" aria-label="Registered to" value={registeredTo} min={registeredFrom || undefined} onChange={e => setRegisteredTo(e.target.value)} className="min-h-11 min-w-0 w-full rounded-xl border border-stone-300 bg-white px-2 text-xs" />
            </div>
          </div>

          {/* Sort By Field */}
          <div className="flex items-center gap-1.5">
            <select
              value={sortFieldKey}
              onChange={e => setSortFieldKey(e.target.value)}
              className="flex-1 px-3 py-2 rounded-xl border border-stone-300 bg-white font-medium focus:ring-2 focus:ring-emerald-600 focus:outline-hidden"
            >
              <option value="registeredAt">{t('records_sort_date', 'Sort: Date Registered')}</option>
              <option value="pigIdTag">{t('records_sort_pig_id', 'Sort: Pig ID Tag')}</option>
              <option value="farmerName">{t('records_sort_farmer', 'Sort: Farmer Name')}</option>
              <option value="breed">Sort: Breed</option>
              <option value="gender">Sort: Sex</option>
              <option value="birthDate">{translateInterfaceText("Sort:")}{t('form_birth_date', 'Birth Date')}</option>
              <option value="age">{t('records_sort_age', 'Sort: Age')}</option>
              <option value="estimatedWeight">{translateInterfaceText("Sort:")}{t('records_th_est_weight', 'Est. Weight')}</option>
              <option value="actualWeight">{translateInterfaceText("Sort:")}{t('records_th_actual_weight', 'Actual Weight')}</option>
              <option value="barangay">{translateInterfaceText("Sort:")}{t('records_th_barangay', 'Barangay')}</option>
              <option value="swineType">{translateInterfaceText("Sort:")}{t('records_th_swine_type', 'Swine Type')}</option>
              <option value="farmScale">{translateInterfaceText("Sort:")}{t('records_th_farm_scale', 'Farm Scale')}</option>
              <option value="asfZone">{translateInterfaceText("Sort:")}{t('records_th_asf_zone', 'ASF Zone')}</option>
              <option value="status">{translateInterfaceText("Sort:")}{t('records_th_status', 'Status')}</option>
            </select>
            <button
              onClick={() => setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc')}
              className="p-2 border border-stone-300 rounded-xl hover:bg-stone-50 text-stone-600 cursor-pointer shadow-2xs"
              title={`Toggle ${sortOrder === 'asc' ? 'Descending' : 'Ascending'}`}
            >
              <ArrowUpDown className="w-4 h-4" />
            </button>
          </div>

          {/* Items Per Page */}
          <div>
            <select
              value={pageSize}
              onChange={e => {
                setPageSize(Number(e.target.value));
                setCurrentPage(1);
              }}
              className="w-full px-3 py-2 rounded-xl border border-stone-300 bg-white font-medium focus:ring-2 focus:ring-emerald-600 focus:outline-hidden"
            >
              <option value={10}>10 farmer groups / page</option>
              <option value={25}>25 farmer groups / page</option>
              <option value={50}>50 farmer groups / page</option>
              <option value={100}>100 farmer groups / page</option>
            </select>
          </div>

          {/* Show Archived Toggle */}
          <div className="flex items-center justify-end">
            <label className="flex items-center gap-1.5 cursor-pointer font-medium text-stone-700">
              <input
                type="checkbox"
                checked={showArchived}
                onChange={e => setShowArchived(e.target.checked)}
                className="w-3.5 h-3.5 text-emerald-600 rounded border-stone-300"
              />
              <span>Record Archives</span>
            </label>
          </div>
        </div>

          </div>
        </details>

        {/* Live Filter Summary & Counter */}
        <div className="flex flex-wrap items-center justify-between pt-1 border-t border-stone-100 text-xs text-stone-500">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="rounded-full border border-stone-200 bg-stone-50 px-2 py-1 font-semibold text-stone-700">
              {activeFilterCount} active {activeFilterCount === 1 ? 'filter' : 'filters'}
            </span>
            <span>
              {t('records_showing', {
                start: startRecordIndex,
                end: endRecordIndex,
                total: totalRecords,
              })}
            </span>
            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSearchTerm('');
                  setSearchScope('all');
                  setSelectedBarangay(currentRole === 'focal' && currentUser?.assignedBarangay ? currentUser.assignedBarangay : 'all');
                  setSwineTypeFilter('all');
                  setFarmScaleFilter('all');
                  setAsfZoneFilter('all');
                  setStatusFilter('all');
                  setBiosecurityFilter('all');
                  setReadyFilter('all');
                  setAgeFilter('all');
                  setRegisteredFrom('');
                  setRegisteredTo('');
                  setShowArchived(false);
                  setCustomColumnFilters({});
                }}
                className="min-h-11 text-emerald-700 hover:underline font-bold cursor-pointer"
              >
                Clear filters ({activeFilterCount})
              </button>
            )}
          </div>
          <span className="text-[11px]">
            {t('records_db_total', { total: swineList.length })}
          </span>
        </div>
      </div>

      {/* Admin Bulk Selection Actions Banner */}
      {currentRole === 'admin' && !showArchived && selectedRecordIds.size > 0 && (
        <div className="bg-stone-900 text-white p-3.5 sm:p-4 rounded-2xl flex flex-wrap items-center justify-between gap-3 shadow-md border border-stone-800 animate-fadeIn">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-red-500/20 border border-red-500/40 flex items-center justify-center text-red-400 font-black text-xs shrink-0">
              {selectedRecordIds.size}
            </div>
            <div>
              <div className="font-bold text-xs flex items-center gap-1.5">
                <span>
                  {selectedRecordIds.size}{" "}<InterfaceText source="swine" />{" "}{selectedRecordIds.size === 1 ? translateInterfaceText("record") : translateInterfaceText("records")} selected
                </span>
                <span className="text-[10px] text-stone-400 font-normal">
                  (out of {totalRecords} filtered)
                </span>
              </div>
              <p className="text-[11px] text-stone-400">Selected records can be archived without removing their history.</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {paginatedRecords.some(record => !selectedRecordIds.has(record.id)) && (
              <button
                type="button"
                onClick={handleSelectVisiblePage}
                className="px-3 py-1.5 rounded-xl border border-emerald-700 bg-emerald-900 hover:bg-emerald-800 text-emerald-100 text-xs font-semibold transition cursor-pointer"
                title="Select only swine matching the current filters on this page"
              >
                Select visible on this page ({paginatedRecords.length})
              </button>
            )}
            {selectedRecordIds.size < totalRecords && (
              <button
                type="button"
                onClick={handleSelectAllFiltered}
                className="px-3 py-1.5 rounded-xl border border-stone-700 bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-semibold transition cursor-pointer"
              >
                Select all {totalRecords} filtered
              </button>
            )}
            <button
              type="button"
              onClick={handleClearSelection}
              className="px-3 py-1.5 rounded-xl border border-stone-700 bg-stone-800/80 hover:bg-stone-700 text-stone-300 text-xs font-semibold transition cursor-pointer"
            >
              Clear selection
            </button>
            <button
              type="button"
              onClick={() => setShowBulkDeleteModal(true)}
              className="px-4 py-1.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer shadow-sm"
            >
              <Archive className="w-3.5 h-3.5" />
              <span>Bulk Archive ({selectedRecordIds.size})</span>
            </button>
          </div>
        </div>
      )}

      {recordActionNotice && (
        <div
          role={recordActionNotice.success ? 'status' : 'alert'}
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
            recordActionNotice.success
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-red-200 bg-red-50 text-red-900'
          }`}
        >
          <span>{recordActionNotice.message}</span>
          <button type="button" onClick={() => setRecordActionNotice(null)} aria-label="Dismiss notification">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Bulk archive feedback */}
      {bulkActionNotice && (
        <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-center justify-between gap-2 shadow-2xs animate-fadeIn">
          <div className="flex items-center gap-2 font-medium">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{bulkActionNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setBulkActionNotice('')}
            className="text-stone-400 hover:text-stone-700 p-1 cursor-pointer"
            aria-label="Close notice"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {showArchived && (
        <section aria-labelledby="record-archives-heading" className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3">
          <h2 id="record-archives-heading" className="text-sm font-black text-amber-950">Record Archives</h2>
          <p className="mt-1 text-xs text-amber-900">Archived records are excluded from active registry counts and GIS listings.</p>
        </section>
      )}

      {/* Phone card view shares the same filtered, grouped, and paginated records as the desktop table. */}
      <section className="mobile-record-cards space-y-3" aria-label={showArchived ? 'Record Archives' : 'Active swine records'}>
        {isLoadingDb && paginatedRecords.length === 0 ? (
          <div className="rounded-2xl border border-stone-200 bg-white p-6 text-center text-sm text-stone-600">
            Loading swine records…
          </div>
        ) : paginatedRecords.length === 0 ? (
          <div className="rounded-2xl border border-stone-200 bg-white p-6 text-center text-sm text-stone-600">
            {showArchived ? 'No archived swine records match the current filters.' : 'No swine records match the current filters.'}
          </div>
        ) : paginatedRecords.map(swine => {
          const farmerKey = getFarmerGroupKey(swine);
          const farmerGroup = groupByKey.get(farmerKey);
          const farmerSwineCount = farmerGroup?.records.length ?? 1;
          const isFarmerExpanded = expandedFarmerKey === farmerKey;
          const isFarmerRepresentative = farmerGroup?.records[0]?.id === swine.id;
          const isSelected = selectedRecordIds.has(swine.id);
          const displayStatus = swine.status === 'sold'
            ? getStatusLabel('sold')
            : swine.computedIsReady
              ? t('records_ready_to_sell', 'Ready to Sell')
              : getStatusLabel(swine.status || 'active');
          const menuActions = getRecordActionOptions(swine, farmerKey);

          return (
            <article
              key={swine.id}
              id={`mobile-swine-${swine.id}`}
              className="relative rounded-2xl border border-stone-200 bg-white p-4 shadow-xs"
            >
              <div className="flex min-w-0 items-start gap-2.5">
                {currentRole === 'admin' && !showArchived && (
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => handleToggleSelectRecord(swine.id)}
                    className="mt-1 h-5 w-5 shrink-0 accent-emerald-700"
                    aria-label={`Select record ${swine.computedPigId || swine.pigIdTag || swine.earTagNo}`}
                  />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-stone-500"><InterfaceText source="Pig ID Tag" /></p>
                  <p className="break-all font-mono text-base font-black leading-snug text-emerald-950">
                    {swine.computedPigId || swine.pigIdTag || swine.earTagNo || 'ID unavailable'}
                  </p>
                  {swine.earTagNo && swine.earTagNo !== swine.computedPigId && (
                    <p className="mt-0.5 break-all text-[11px] text-stone-500">Ear tag: {swine.earTagNo}</p>
                  )}
                </div>
                <div className="flex shrink-0 items-start gap-1.5">
                  {swine.isSynced === false ? (
                    <span className="mt-1 inline-flex min-h-6 items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 text-[10px] font-bold text-amber-900">
                      <span className="h-1.5 w-1.5 rounded-full bg-amber-600" /><InterfaceText source="Pending" /></span>
                  ) : (
                    <span className="mt-1 inline-flex min-h-6 items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 text-[10px] font-semibold text-emerald-800">
                      <CheckCircle2 className="h-3 w-3" /><InterfaceText source="Synced" /></span>
                  )}
                  <RecordActionMenu
                    label={`Actions for ${swine.computedPigId || swine.pigIdTag || swine.earTagNo}`}
                    actions={menuActions}
                    onAction={action => performRecordAction(action, swine, farmerKey)}
                    disabled={isSavingRecordAction}
                  />
                </div>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 border-t border-stone-100 pt-3 text-sm">
                <div className="col-span-2 min-w-0">
                  <span className="block text-[10px] font-semibold uppercase tracking-wide text-stone-500">Farmer</span>
                  <button
                    type="button"
                    disabled={!farmerKey}
                    onClick={() => farmerKey && performRecordAction('farmer', swine, farmerKey)}
                    aria-expanded={isFarmerExpanded}
                    className="min-h-11 max-w-full break-words text-left font-bold leading-snug text-stone-900 underline decoration-stone-300 underline-offset-2 disabled:no-underline"
                  >
                    {swine.farmerName || 'Farmer name unavailable'}
                  </button>
                  {farmerSwineCount > 1 && (
                    <span className="ml-2 inline-flex rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-semibold text-stone-700">
                      {farmerSwineCount}<InterfaceText source="swine" /></span>
                  )}
                </div>
                <div className="min-w-0">
                  <span className="block text-[10px] font-semibold uppercase tracking-wide text-stone-500"><InterfaceText source="Barangay" /></span>
                  <span className="break-words font-medium text-stone-800">{swine.barangay || '—'}</span>
                </div>
                <div className="min-w-0">
                  <span className="block text-[10px] font-semibold uppercase tracking-wide text-stone-500">Farm</span>
                  <span className="break-words font-medium text-stone-800">{swine.farmName || swine.farmType || '—'}</span>
                </div>
                <div className="min-w-0">
                  <span className="block text-[10px] font-semibold uppercase tracking-wide text-stone-500"><InterfaceText source="Breed" /></span>
                  <span className="break-words font-medium text-stone-800">{swine.breed || 'Large White Cross'}</span>
                </div>
                <div className="min-w-0">
                  <span className="block text-[10px] font-semibold uppercase tracking-wide text-stone-500"><InterfaceText source="Sex" /></span>
                  <span className="break-words font-medium capitalize text-stone-800">
                    {swine.gender === 'male' ? 'Male (Intact)' : swine.gender === 'female' ? 'Female (Gilt/Sow)' : 'Castrated'}
                  </span>
                </div>
                <div className="min-w-0">
                  <span className="block text-[10px] font-semibold uppercase tracking-wide text-stone-500">Registered</span>
                  <span className="break-words font-medium text-stone-800">
                    {swine.registeredAt ? new Date(swine.registeredAt).toLocaleDateString() : '—'}
                  </span>
                </div>
                <div className="min-w-0">
                  <span className="block text-[10px] font-semibold uppercase tracking-wide text-stone-500"><InterfaceText source="Status" /></span>
                  <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    swine.status === 'sold'
                      ? 'bg-stone-200 text-stone-800'
                      : swine.computedIsReady
                        ? 'bg-amber-100 text-amber-900'
                        : 'bg-emerald-50 text-emerald-800'
                  }`}>
                    {displayStatus}
                  </span>
                </div>
              </div>

              {isFarmerExpanded && isFarmerRepresentative && farmerGroup && (
                <section
                  id={`mobile-farmer-group-${encodeURIComponent(farmerKey)}`}
                  className="mt-3 space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3"
                  aria-label={`Swine records for ${farmerGroup.farmer.farmerName}`}
                >
                  <h3 className="text-xs font-bold text-emerald-950">Farmer’s swine ({farmerSwineCount})</h3>
                  <div className="space-y-1">
                    {farmerGroup.records.map(groupRecord => (
                      <button
                        key={groupRecord.id}
                        type="button"
                        onClick={() => document.getElementById(`mobile-swine-${groupRecord.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
                        className="flex min-h-11 w-full items-center justify-between gap-2 rounded-lg px-2 text-left text-xs font-medium text-stone-800 hover:bg-white"
                      >
                        <span className="break-all font-mono">{groupRecord.computedPigId || groupRecord.pigIdTag || groupRecord.earTagNo}</span>
                        <span className="shrink-0 text-stone-500">{groupRecord.breed || 'Breed unavailable'}</span>
                      </button>
                    ))}
                  </div>
                  {currentRole !== 'agent' && (
                    <button
                      type="button"
                      onClick={() => onAddSwine(farmerGroup.farmer)}
                      className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-emerald-700 px-3 text-xs font-bold text-white hover:bg-emerald-800"
                    >
                      <Plus className="h-4 w-4" />
                      Add Swine
                    </button>
                  )}
                </section>
              )}

              <details className="mt-3 border-t border-stone-100 pt-2">
                <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 text-xs font-semibold text-emerald-800 focus-visible:outline-2 focus-visible:outline-emerald-700">
                  <span>Additional record details</span>
                  <ChevronDown className="h-4 w-4" aria-hidden="true" />
                </summary>
                <div className="grid grid-cols-1 gap-2 border-t border-stone-100 pt-3 text-xs sm:grid-cols-2">
                  {[
                    ['Date of birth', swine.birthDate ? formatDobDisplay(swine.birthDate) : 'Not recorded'],
                    ['Age', swine.computedAgeLabel || 'Unavailable'],
                    ['Estimated weight', swine.computedEstimatedWeight || '—'],
                    ['Actual weight', swine.computedActualWeight ? `${swine.computedActualWeight} kg` : '—'],
                    ['Swine type', getSwineTypeLabel(swine.swineType)],
                    ['Farm scale', getFarmScaleLabel(swine.computedFarmScale)],
                    ['ASF zone', getAsfZoneLabel(swine.computedAsfZone)],
                    ['Farmer contact', swine.farmerContact || '—'],
                    ['Farmer address', swine.farmerAddress || '—'],
                    ['Farm name', swine.farmName || '—'],
                    ['Farm type', swine.farmType || '—'],
                    ['Pen capacity', swine.penCapacity ?? '—'],
                    ['Coordinates', Number.isFinite(swine.latitude) && Number.isFinite(swine.longitude) ? `${swine.latitude}, ${swine.longitude}` : '—'],
                    ['Notes', swine.notes || '—'],
                  ].map(([label, value]) => (
                    <div key={label} className="min-w-0 break-words rounded-lg bg-stone-50 p-2">
                      <span className="font-semibold text-stone-600">{label}: </span>
                      <span className="text-stone-800">{value}</span>
                    </div>
                  ))}
                  {activeFields.filter(item => !isDuplicateOrRetiredField(item.field, RECORD_CARD_FIELD_IDS)).map(item => (
                    <div key={item.field.id} className="min-w-0 break-words rounded-lg bg-stone-50 p-2">
                      <span className="font-semibold text-stone-600">{registryFieldLabel(item.field)}: </span>
                      <span className="text-stone-800">
                        {formatFieldValue(getFieldValue(swine, item.field), item.field) || '—'}
                      </span>
                    </div>
                  ))}
                </div>
              </details>

              <div className="mt-2 flex justify-end border-t border-stone-100 pt-2">
                <button
                  type="button"
                  onClick={() => openRecord(swine)}
                  className="inline-flex min-h-11 items-center justify-center rounded-lg px-3 text-sm font-bold text-emerald-800 hover:bg-emerald-50 focus-visible:outline-2 focus-visible:outline-emerald-700"
                ><InterfaceText source="View Details" /></button>
              </div>
            </article>
          );
        })}
      </section>

      {/* Primary Swine Records Table */}
      <div className="desktop-record-table bg-white rounded-2xl border border-stone-200 shadow-xs overflow-clip">
        {/* The left/right scrollbar stays pinned to the bottom of the screen while scrolling down. */}
        <StickyScrollX label="Scroll swine records left or right">
          <table className="w-full text-left text-xs whitespace-nowrap min-w-[1250px]">
            <thead className="bg-stone-100/90 text-stone-700 font-bold border-b border-stone-200 uppercase tracking-wider text-[10px]">
              <tr>
                {/* Column 0: Checkbox Selector (Admin Only) */}
                {currentRole === 'admin' && !showArchived && (
                  <th className="py-3.5 px-3 w-10 min-w-[40px] max-w-[40px] text-center sticky left-0 bg-stone-100/95 z-20 border-r border-stone-200 shadow-2xs">
                    <input
                      type="checkbox"
                      checked={isAllCurrentPageSelected}
                      ref={el => {
                        if (el) {
                          el.indeterminate = isSomeCurrentPageSelected && !isAllCurrentPageSelected;
                        }
                      }}
                      onChange={handleToggleSelectAllCurrentPage}
                      className="w-4 h-4 rounded text-emerald-700 focus:ring-emerald-500 border-stone-300 cursor-pointer accent-emerald-700"
                      aria-label="Select all swine records on this page"
                      title={isAllCurrentPageSelected ? 'Deselect all on this page' : 'Select all on this page'}
                    />
                  </th>
                )}

                {/* Column 1: Pig ID Tag (Sticky Left, Read-only) */}
                <th
                  className={`py-3.5 px-4 sticky ${
                    currentRole === 'admin' && !showArchived ? 'left-10' : 'left-0'
                  } bg-stone-100/95 z-10 border-r border-stone-200 shadow-2xs cursor-pointer hover:bg-stone-200/50`}
                  onClick={() => {
                    setSortFieldKey('pigIdTag');
                    setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
                  }}
                >
                  <div className="flex items-center gap-1.5">
                    <Lock className="w-3 h-3 text-stone-400" />
                    <span>{t('records_th_pig_id', 'Pig ID Tag')}</span>
                    {sortFieldKey === 'pigIdTag' && (
                      <span className="text-emerald-700 font-bold">{sortOrder === 'asc' ? '↑' : '↓'}</span>
                    )}
                  </div>
                </th>

                {/* Column 2: Farmer */}
                <th
                  className="py-3.5 px-4 border-r border-stone-200 cursor-pointer hover:bg-stone-200/50"
                  onClick={() => {
                    setSortFieldKey('farmerName');
                    setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
                  }}
                >
                  <div className="flex items-center gap-1.5">
                    <span>{t('records_th_farmer', 'Farmer')}</span>
                    {sortFieldKey === 'farmerName' && (
                      <span className="text-emerald-700 font-bold">{sortOrder === 'asc' ? '↑' : '↓'}</span>
                    )}
                  </div>
                </th>

                {/* Column 2a: Breed */}
                <th
                  className="py-3.5 px-4 border-r border-stone-200 cursor-pointer hover:bg-stone-200/50"
                  onClick={() => {
                    setSortFieldKey('breed');
                    setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
                  }}
                >
                  <div className="flex items-center gap-1.5">
                    <span>{t('records_th_breed', 'Breed')}</span>
                    {sortFieldKey === 'breed' && (
                      <span className="text-emerald-700 font-bold">{sortOrder === 'asc' ? '↑' : '↓'}</span>
                    )}
                  </div>
                </th>

                {/* Column 2b: Sex */}
                <th
                  className="py-3.5 px-4 border-r border-stone-200 cursor-pointer hover:bg-stone-200/50"
                  onClick={() => {
                    setSortFieldKey('gender');
                    setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
                  }}
                >
                  <div className="flex items-center gap-1.5">
                    <span>{t('records_th_sex', 'Sex')}</span>
                    {sortFieldKey === 'gender' && (
                      <span className="text-emerald-700 font-bold">{sortOrder === 'asc' ? '↑' : '↓'}</span>
                    )}
                  </div>
                </th>

                {/* Column 3: Barangay */}
                <th
                  className="py-3.5 px-4 border-r border-stone-200 cursor-pointer hover:bg-stone-200/50"
                  onClick={() => {
                    setSortFieldKey('barangay');
                    setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
                  }}
                >
                  <div className="flex items-center gap-1.5">
                    <span>{t('records_th_barangay', 'Barangay')}</span>
                    {sortFieldKey === 'barangay' && (
                      <span className="text-emerald-700 font-bold">{sortOrder === 'asc' ? '↑' : '↓'}</span>
                    )}
                  </div>
                </th>

                {/* Column 4: Birth Date */}
                <th
                  className="py-3.5 px-4 border-r border-stone-200 cursor-pointer hover:bg-stone-200/50"
                  onClick={() => {
                    setSortFieldKey('birthDate');
                    setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
                  }}
                >
                  <div className="flex items-center gap-1.5">
                    <span>{t('records_th_birth_date', 'Birth Date')}</span>
                    {sortFieldKey === 'birthDate' && (
                      <span className="text-emerald-700 font-bold">{sortOrder === 'asc' ? '↑' : '↓'}</span>
                    )}
                  </div>
                </th>

                {/* Column 5: Age (Automatically Calculated) */}
                <th
                  className="py-3.5 px-4 border-r border-stone-200 cursor-pointer hover:bg-stone-200/50"
                  onClick={() => {
                    setSortFieldKey('age');
                    setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
                  }}
                >
                  <div className="flex items-center gap-1.5">
                    <span>{t('records_th_age', 'Age')}</span>
                    {sortFieldKey === 'age' && (
                      <span className="text-emerald-700 font-bold">{sortOrder === 'asc' ? '↑' : '↓'}</span>
                    )}
                  </div>
                </th>

                {/* Column 6: Estimated Weight (Automatically Calculated) */}
                <th
                  className="py-3.5 px-4 border-r border-stone-200 cursor-pointer hover:bg-stone-200/50"
                  onClick={() => {
                    setSortFieldKey('estimatedWeight');
                    setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
                  }}
                >
                  <div className="flex items-center gap-1.5">
                    <span>{t('records_th_est_weight', 'Est. Weight')}</span>
                    {sortFieldKey === 'estimatedWeight' && (
                      <span className="text-emerald-700 font-bold">{sortOrder === 'asc' ? '↑' : '↓'}</span>
                    )}
                  </div>
                </th>

                {/* Column 7: Actual Weight */}
                <th
                  className="py-3.5 px-4 border-r border-stone-200 cursor-pointer hover:bg-stone-200/50"
                  onClick={() => {
                    setSortFieldKey('actualWeight');
                    setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
                  }}
                >
                  <div className="flex items-center gap-1.5">
                    <span>{t('records_th_actual_weight', 'Actual Weight')}</span>
                    {sortFieldKey === 'actualWeight' && (
                      <span className="text-emerald-700 font-bold">{sortOrder === 'asc' ? '↑' : '↓'}</span>
                    )}
                  </div>
                </th>

                {/* Column 8: Swine Type */}
                <th
                  className="py-3.5 px-4 border-r border-stone-200 cursor-pointer hover:bg-stone-200/50"
                  onClick={() => {
                    setSortFieldKey('swineType');
                    setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
                  }}
                >
                  <div className="flex items-center gap-1.5">
                    <span>{t('records_th_swine_type', 'Swine Type')}</span>
                    {sortFieldKey === 'swineType' && (
                      <span className="text-emerald-700 font-bold">{sortOrder === 'asc' ? '↑' : '↓'}</span>
                    )}
                  </div>
                </th>

                {/* Column 9: Farm Scale (Automatically Classified) */}
                <th
                  className="py-3.5 px-4 border-r border-stone-200 cursor-pointer hover:bg-stone-200/50"
                  onClick={() => {
                    setSortFieldKey('farmScale');
                    setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
                  }}
                >
                  <div className="flex items-center gap-1.5">
                    <span>{t('records_th_farm_scale', 'Farm Scale')}</span>
                    {sortFieldKey === 'farmScale' && (
                      <span className="text-emerald-700 font-bold">{sortOrder === 'asc' ? '↑' : '↓'}</span>
                    )}
                  </div>
                </th>

                {/* Column 10: ASF Zone */}
                <th
                  className="py-3.5 px-4 border-r border-stone-200 cursor-pointer hover:bg-stone-200/50"
                  onClick={() => {
                    setSortFieldKey('asfZone');
                    setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
                  }}
                >
                  <div className="flex items-center gap-1.5">
                    <span>{t('records_th_asf_zone', 'ASF Zone')}</span>
                    {sortFieldKey === 'asfZone' && (
                      <span className="text-emerald-700 font-bold">{sortOrder === 'asc' ? '↑' : '↓'}</span>
                    )}
                  </div>
                </th>

                {/* Column 11: Biosecurity Warning */}
                <th className="py-3.5 px-4 border-r border-stone-200 text-center">
                  {t('records_th_biosecurity', 'Biosecurity')}
                </th>

                {/* Column 12: Status */}
                <th
                  className="py-3.5 px-4 border-r border-stone-200 text-center cursor-pointer hover:bg-stone-200/50"
                  onClick={() => {
                    setSortFieldKey('status');
                    setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
                  }}
                >
                  <div className="flex items-center justify-center gap-1.5">
                    <span>{t('records_th_status', 'Status')}</span>
                    {sortFieldKey === 'status' && (
                      <span className="text-emerald-700 font-bold">{sortOrder === 'asc' ? '↑' : '↓'}</span>
                    )}
                  </div>
                </th>

                {/* Column 12.5+: Dynamic Admin-Configured Schema Columns */}
                {customDynamicColumns.map(item => (
                  <th
                    key={item.field.id}
                    className="py-3.5 px-4 border-r border-stone-200 cursor-pointer hover:bg-stone-200/50"
                    onClick={() => {
                      setSortFieldKey(item.field.id);
                      setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
                    }}
                  >
                    <div className="flex items-center gap-1.5">
                      <span>{registryFieldLabel(item.field)}</span>
                      {sortFieldKey === item.field.id && (
                        <span className="text-emerald-700 font-bold">{sortOrder === 'asc' ? '↑' : '↓'}</span>
                      )}
                    </div>
                  </th>
                ))}

                {/* Column 13: Sticky Actions */}
                <th scope="col" className={`${actionsColumnClass} z-30 bg-stone-100 py-3.5`}>
                  {t('records_th_actions', 'Actions')}
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-stone-200">
              {isLoadingDb && paginatedRecords.length === 0 ? (
                <tr>
                  <td colSpan={((currentRole === 'admin' && !showArchived) ? 16 : 15) + customDynamicColumns.length} className="py-20 text-center">
                    <div className="max-w-md mx-auto space-y-3 px-4">
                      <div className="w-10 h-10 border-3 border-emerald-600 border-t-transparent rounded-full animate-spin mx-auto" />
                      <h4 className="font-bold text-stone-900 text-sm">{t('loading_records', 'Loading swine records...')}</h4>
                      <p className="text-xs text-stone-500">{t('records_db_status_connected', 'Retrieving actual records from the Swine Registry database...')}</p>
                    </div>
                  </td>
                </tr>
              ) : dbError && paginatedRecords.length === 0 ? (
                <tr>
                  <td colSpan={((currentRole === 'admin' && !showArchived) ? 16 : 15) + customDynamicColumns.length} className="py-16 text-center">
                    <div className="max-w-md mx-auto space-y-3 px-4 bg-rose-50 border border-rose-200 rounded-2xl p-6">
                      <div className="w-12 h-12 rounded-2xl bg-rose-100 text-rose-700 border border-rose-200 flex items-center justify-center mx-auto">
                        <AlertTriangle className="w-6 h-6" />
                      </div>
                      <div>
                        <h4 className="font-bold text-rose-900 text-sm">{t('records_load_error', 'Unable to load Swine Records.')}</h4>
                        <p className="text-xs text-rose-700 font-medium mt-1">{t('records_db_error_generic', 'The system could not retrieve records from the database.')}</p>
                        <p className="text-[11px] text-rose-600/80 mt-1">{<LocalizedFeedback value={dbError} />}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleFetchFromDatabase(true)}
                        className="px-4 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-white font-bold text-xs transition cursor-pointer shadow-sm flex items-center gap-1.5 mx-auto"
                      >
                        <RotateCw className="w-3.5 h-3.5" />
                        <span>{t('btn_retry', 'Retry')}</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ) : paginatedRecords.length === 0 ? (
                <tr>
                  <td colSpan={((currentRole === 'admin' && !showArchived) ? 16 : 15) + customDynamicColumns.length} className="py-16 text-center">
                    {swineList.length === 0 && !searchTerm.trim() ? (
                      <div className="max-w-md mx-auto space-y-3 px-4">
                        <div className="w-14 h-14 rounded-3xl bg-stone-100 text-stone-400 border border-stone-200 flex items-center justify-center mx-auto">
                          <Database className="w-7 h-7 text-stone-400" />
                        </div>
                        <div>
                          <h4 className="font-black text-stone-900 text-base">{t('records_empty_title', 'No Swine Records Found')}</h4>
                          <p className="text-xs text-stone-500 mt-1">{t('records_empty_desc', 'There are currently no swine records in the database.')}</p>
                        </div>
                        {currentRole !== 'agent' && (
                          <div className="pt-2">
                            <button
                              type="button"
                              onClick={() => onAddSwine()}
                              className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs transition cursor-pointer shadow-sm flex items-center gap-1.5 mx-auto"
                            >
                              <Plus className="w-4 h-4" />
                              <span>{t('records_add_first', 'Add Swine Record')}</span>
                            </button>
                          </div>
                        )}
                      </div>
                    ) : searchTerm.trim() ? (
                      <div className="max-w-md mx-auto space-y-3 px-4">
                        <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-700 border border-amber-200 flex items-center justify-center mx-auto shadow-2xs">
                          <Search className="w-6 h-6" />
                        </div>
                        <div>
                          <h4 className="font-bold text-stone-900 text-sm">
                            {t('records_no_match', { query: searchTerm })}
                          </h4>
                          <p className="text-xs text-stone-500 mt-1">
                            {t('records_try_different_search', 'Try adjusting your search keywords or broadening the scope.')}
                          </p>
                        </div>
                        <div className="flex items-center justify-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => setSearchTerm('')}
                            className="px-3.5 py-1.5 rounded-xl bg-emerald-750 hover:bg-emerald-850 text-white font-bold text-xs transition cursor-pointer shadow-2xs"
                          >
                            {t('records_clear_search', 'Clear Search')}
                          </button>
                          {searchScope !== 'all' && (
                            <button
                              type="button"
                              onClick={() => setSearchScope('all')}
                              className="px-3.5 py-1.5 rounded-xl border border-stone-300 hover:bg-stone-50 text-stone-700 font-semibold text-xs transition cursor-pointer"
                            >
                              {t('records_all_fields', 'Search All Fields')}
                            </button>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2 py-4">
                        <p className="text-stone-400 text-sm">{t('records_no_matching_filters', 'No swine records found matching your active filters.')}</p>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedBarangay('all');
                            setSwineTypeFilter('all');
                            setFarmScaleFilter('all');
                            setAsfZoneFilter('all');
                            setStatusFilter('all');
                            setBiosecurityFilter('all');
                            setReadyFilter('all');
                            setAgeFilter('all');
                          }}
                          className="text-xs text-emerald-800 hover:text-emerald-950 font-bold underline cursor-pointer"
                        >
                          {t('common_reset', 'Reset all filters')}
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ) : (
                paginatedFarmerRepresentatives.map(swine => {
                  const farmerKey = getFarmerGroupKey(swine);
                  const farmerGroup = groupByKey.get(farmerKey)!;
                  const farmerRecords = farmerGroup.records;
                  const farmerSelectedCount = farmerRecords.filter(record => selectedRecordIds.has(record.id)).length;
                  const isSelected = farmerRecords.length > 0 && farmerSelectedCount === farmerRecords.length;
                  const isFarmerExpanded = expandedFarmerKey === farmerKey;
                  const farmerSwineCount = farmerRecords.length;
                  const panelId = `farmer-swines-${swine.id}`;
                  return (
                  <React.Fragment key={swine.id}>
                    <tr
                      className={`transition group ${
                        isSelected ? 'bg-amber-50/75 hover:bg-amber-100/70' : 'hover:bg-emerald-50/40'
                      }`}
                    >
                    {/* Column 0: Checkbox Selector (Admin Only) */}
                    {currentRole === 'admin' && !showArchived && (
                      <td
                        className={`py-3 px-3 text-center sticky left-0 z-20 border-r border-stone-200 w-10 min-w-[40px] max-w-[40px] ${
                          isSelected
                            ? 'bg-amber-50/95 group-hover:bg-amber-100/90'
                            : 'bg-white group-hover:bg-emerald-50/90'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isSelected}
                          ref={element => {
                            if (element) {
                              element.indeterminate = farmerSelectedCount > 0 && !isSelected;
                            }
                          }}
                          onChange={() => handleToggleSelectFarmer(farmerRecords)}
                          className="w-4 h-4 rounded text-emerald-700 focus:ring-emerald-500 border-stone-300 cursor-pointer accent-emerald-700"
                          aria-label={`Select all ${farmerSwineCount} swine records for ${farmerGroup.farmer.farmerName}`}
                        />
                      </td>
                    )}

                    {/* Column 1: Pig ID Tag (Immutable Read-only) */}
                    <td
                      className={`py-3 px-4 sticky ${
                        currentRole === 'admin' && !showArchived ? 'left-10' : 'left-0'
                      } z-10 border-r border-stone-200 ${
                        isSelected
                          ? 'bg-amber-50/95 group-hover:bg-amber-100/90'
                          : 'bg-white group-hover:bg-emerald-50/90'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <SwinePhoto src={swine.photoUrl} className="h-9 w-9 shrink-0 shadow-2xs" />
                        <div>
                          <span className="font-mono font-black text-emerald-950 block text-xs flex items-center gap-1">
                            <Lock className="w-2.5 h-2.5 text-stone-400" />
                            <HighlightMatch text={swine.computedPigId} query={searchTerm} />
                          </span>
                          {swine.earTagNo && swine.earTagNo !== swine.computedPigId && (
                            <span className="text-[10px] text-stone-500 font-mono block">
                              Ear: <HighlightMatch text={swine.earTagNo} query={searchTerm} />
                            </span>
                          )}
                          <span className="text-[10px] text-stone-400 block">
                            Reg: {new Date(swine.registeredAt).toLocaleDateString()}
                          </span>
                          {swine.isSynced === false ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-800 bg-amber-100 px-1.5 py-0.2 rounded-full mt-0.5 border border-amber-300">
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-600 animate-pulse"></span>
                              {t('sync_badge_pending', 'Pending Sync')}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-800 bg-emerald-50 px-1.5 py-0.2 rounded-full mt-0.5 border border-emerald-200">
                              <CheckCircle2 className="w-2.5 h-2.5 text-emerald-600" />
                              {t('sync_badge_synced', 'Synced')}
                            </span>
                          )}
                        </div>
                      </div>
                    </td>

                    {/* Column 2: Farmer / Owner */}
                    <td className="py-3 px-4 border-r border-stone-200">
                      <div className="flex items-start gap-1.5">
                        {farmerKey ? (
                          <button
                            type="button"
                            onClick={() => {
                              if (isFarmerExpanded) {
                                setExpandedFarmerKey(null);
                              } else {
                                setExpandedFarmerKey(farmerKey);
                              }
                            }}
                            aria-expanded={isFarmerExpanded}
                            aria-controls={panelId}
                            className="mt-0.5 rounded-sm text-stone-500 transition hover:text-emerald-800 focus-visible:outline-2 focus-visible:outline-emerald-700"
                            title={isFarmerExpanded ? 'Collapse this farmer’s swine' : 'Expand this farmer’s swine'}
                          >
                            <ChevronDown className={`h-3.5 w-3.5 transition-transform ${isFarmerExpanded ? '' : '-rotate-90'}`} />
                          </button>
                        ) : (
                          <span className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        )}
                        <div className="min-w-0 flex-1">
                          <button
                            type="button"
                            disabled={!farmerKey}
                            onClick={() => {
                              if (!farmerKey) return;
                              if (isFarmerExpanded) {
                                setExpandedFarmerKey(null);
                              } else {
                                setExpandedFarmerKey(farmerKey);
                              }
                            }}
                            aria-expanded={isFarmerExpanded}
                            aria-controls={panelId}
                            className="text-left font-bold text-stone-900 disabled:cursor-default"
                          >
                            <HighlightMatch text={swine.farmerName} query={searchTerm} />
                          </button>
                      {swine.farmName && (
                        <div className="text-[10px] text-emerald-800 font-medium truncate max-w-[180px]">
                          Farm: <HighlightMatch text={swine.farmName} query={searchTerm} />
                        </div>
                      )}
                      {swine.farmerContact && (
                        <div className="text-[10px] text-stone-400 font-mono">
                          <HighlightMatch text={swine.farmerContact} query={searchTerm} />
                        </div>
                      )}
                          {farmerKey && (
                            <div className="mt-1 flex flex-wrap items-center gap-1.5">
                              <span className="rounded-full bg-stone-100 px-1.5 py-0.5 text-[10px] font-semibold text-stone-600">
                                {farmerSwineCount}<InterfaceText source="swine" /></span>
                            </div>
                          )}
                        </div>
                      </div>
                    </td>

                    {/* Column 2a: Breed */}
                    <td className="py-3 px-4 border-r border-stone-200">
                      <span className="font-semibold text-stone-800 text-xs">
                        <HighlightMatch text={swine.breed || 'Large White Cross'} query={searchTerm} />
                      </span>
                    </td>

                    {/* Column 2b: Sex */}
                    <td className="py-3 px-4 border-r border-stone-200">
                      <span className="capitalize text-stone-700 text-xs font-medium">
                        {swine.gender === 'male' ? 'Male (Intact)' : swine.gender === 'female' ? 'Female (Gilt/Sow)' : 'Castrated'}
                      </span>
                    </td>

                    {/* Column 3: Barangay */}
                    <td className="py-3 px-4 border-r border-stone-200">
                      <span className="font-semibold text-stone-800">
                        Brgy. <HighlightMatch text={swine.barangay} query={searchTerm} />
                      </span>
                    </td>

                    {/* Column 4: Birth Date */}
                    <td className="py-3 px-4 border-r border-stone-200 text-stone-600">
                      {swine.birthDate ? (
                        <span className="font-medium text-xs text-stone-800">
                          {formatDobDisplay(swine.birthDate)}
                        </span>
                      ) : (
                        <span className="text-amber-800 bg-amber-50 px-2 py-0.5 rounded text-[10px] font-semibold border border-amber-200">
                          DOB not recorded
                        </span>
                      )}
                    </td>

                    {/* Column 5: Age (Automatically Calculated) */}
                    <td className="py-3 px-4 border-r border-stone-200">
                      {swine.computedHasDob ? (
                        <span className="font-bold text-emerald-950 bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200 text-xs shadow-2xs inline-flex items-center gap-1.5 whitespace-nowrap">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                          {swine.computedAgeLabel}
                        </span>
                      ) : (
                        <span className="font-medium text-stone-500 bg-stone-100 px-2 py-0.5 rounded text-[11px] italic whitespace-nowrap">
                          Age unavailable — DOB not recorded
                        </span>
                      )}
                    </td>

                    {/* Column 6: Estimated Weight (Automated Range) */}
                    <td className="py-3 px-4 border-r border-stone-200">
                      <span className="font-bold text-emerald-900 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 text-[11px]">
                        {swine.computedEstimatedWeight}
                      </span>
                    </td>

                    {/* Column 7: Actual Weight */}
                    <td className="py-3 px-4 border-r border-stone-200">
                      {swine.computedActualWeight ? (
                        <span className="font-bold text-stone-900">
                          {swine.computedActualWeight} kg
                        </span>
                      ) : (
                        <span className="text-stone-400 italic">—</span>
                      )}
                    </td>

                    {/* Column 8: Swine Type */}
                    <td className="py-3 px-4 border-r border-stone-200">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-stone-100 text-stone-800 border border-stone-200">
                        {getSwineTypeLabel(swine.swineType)}
                      </span>
                    </td>

                    {/* Column 9: Farm Scale */}
                    <td className="py-3 px-4 border-r border-stone-200">
                      {getFarmScaleBadge(swine.computedFarmScale)}
                    </td>

                    {/* Column 10: ASF Zone */}
                    <td className="py-3 px-4 border-r border-stone-200">
                      {getAsfZoneBadge(swine.computedAsfZone)}
                    </td>

                    {/* Column 11: Biosecurity Warning */}
                    <td className="py-3 px-4 border-r border-stone-200 text-center">
                      {swine.computedHasWarning ? (
                        <span
                          className="px-2 py-0.5 rounded-full text-[10px] font-black bg-red-100 text-red-900 border border-red-300 inline-flex items-center gap-1 animate-pulse"
                          title={`Breeding Boar in ${swine.computedAsfZone} Zone. Movement restrictions apply.`}
                        >
                          <AlertTriangle className="w-3 h-3 text-red-600" />
                          <span>{t('records_biosecurity_warning', 'BIOSECURITY')}</span>
                        </span>
                      ) : (
                        <span className="text-[11px] text-stone-400 font-medium">—</span>
                      )}
                    </td>

                    {/* Column 12: Status */}
                    <td className="py-3 px-4 border-r border-stone-200 text-center">
                      {swine.status === 'sold' ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-stone-200 text-stone-700">
                          {getStatusLabel('sold')}
                        </span>
                      ) : swine.computedIsReady ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300 inline-flex items-center gap-1">
                          <Sparkles className="w-2.5 h-2.5 text-amber-600" /> {t('records_ready_to_sell', 'READY')}
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                          {getStatusLabel(swine.status || 'active')}
                        </span>
                      )}
                    </td>

                    {/* Column 12.5+: Dynamic Admin-Configured Schema Values */}
                    {customDynamicColumns.map(item => {
                      const rawVal = getFieldValue(swine, item.field);
                      const formattedVal = formatFieldValue(rawVal, item.field);
                      return (
                        <td
                          key={item.field.id}
                          className="py-3 px-4 border-r border-stone-200 text-stone-700"
                        >
                          <span className="font-medium text-xs break-words max-w-[200px] inline-block">
                            {formattedVal}
                          </span>
                        </td>
                      );
                    })}

                    {/* Column 13: Actions */}
                    <td className={`${actionsColumnClass} z-20 py-3 ${
                      isSelected ? 'bg-amber-50 group-hover:bg-amber-100' : 'bg-white group-hover:bg-emerald-50'
                    }`}>
                      <RecordActionMenu
                        label={`Actions for ${swine.computedPigId || swine.pigIdTag || swine.earTagNo}`}
                        actions={getRecordActionOptions(swine, farmerKey)}
                        onAction={action => performRecordAction(action, swine, farmerKey)}
                        disabled={isSavingRecordAction}
                      />
                    </td>
                    </tr>
                    {isFarmerExpanded
                      ? renderExpandedFarmerRow(farmerKey, swine.id)
                      : null}
                  </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </StickyScrollX>

        {/* Pagination Footer */}
        {totalRecords > 0 && (
          <div className="px-4 py-3 bg-stone-50 border-t border-stone-200 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="text-stone-600 font-medium flex items-center gap-2">
              <span>
                {t('pagination_page', 'Page')} <strong>{validCurrentPage}</strong> {t('pagination_of', 'of')} <strong>{totalPages}</strong> ({totalFarmerGroups} farmers · {totalRecords} {t('records_total_heads', 'records')})
              </span>
              {currentRole === 'admin' && !showArchived && selectedRecordIds.size > 0 && (
                <span className="text-emerald-800 font-bold bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200 text-[11px]">
                  {t('records_selected_count', { count: selectedRecordIds.size }, `${selectedRecordIds.size} selected`)}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label={t('pagination_first', 'First page')}
                disabled={validCurrentPage <= 1}
                onClick={() => setCurrentPage(1)}
                className="pagination-edge-control min-h-11 px-2.5 py-1 rounded-lg border border-stone-300 bg-white font-semibold disabled:opacity-40 disabled:cursor-not-allowed hover:bg-stone-100 cursor-pointer shadow-2xs"
              >
                {t('pagination_first', 'First')}
              </button>
              <button
                type="button"
                aria-label={t('pagination_prev', 'Previous page')}
                disabled={validCurrentPage <= 1}
                onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg border border-stone-300 bg-white px-2 font-semibold disabled:opacity-40 disabled:cursor-not-allowed hover:bg-stone-100 cursor-pointer shadow-2xs"
                title={t('pagination_prev', 'Previous')}
              >
                <ChevronLeft className="w-4 h-4" />
                <span className="pagination-button-label">{t('pagination_prev', 'Previous')}</span>
              </button>

              <span className="min-h-11 px-3 py-1 font-bold text-emerald-900 bg-emerald-100 rounded-lg inline-flex items-center" aria-current="page">
                {t('pagination_page', 'Page')} {validCurrentPage} {t('pagination_of', 'of')} {totalPages}
              </span>

              <button
                type="button"
                aria-label={t('pagination_next', 'Next page')}
                disabled={validCurrentPage >= totalPages}
                onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg border border-stone-300 bg-white px-2 font-semibold disabled:opacity-40 disabled:cursor-not-allowed hover:bg-stone-100 cursor-pointer shadow-2xs"
                title={t('pagination_next', 'Next')}
              >
                <ChevronRight className="w-4 h-4" />
                <span className="pagination-button-label">{t('pagination_next', 'Next')}</span>
              </button>
              <button
                type="button"
                aria-label={t('pagination_last', 'Last page')}
                disabled={validCurrentPage >= totalPages}
                onClick={() => setCurrentPage(totalPages)}
                className="pagination-edge-control min-h-11 px-2.5 py-1 rounded-lg border border-stone-300 bg-white font-semibold disabled:opacity-40 disabled:cursor-not-allowed hover:bg-stone-100 cursor-pointer shadow-2xs"
              >
                {t('pagination_last', 'Last')}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ===================== VIEW DETAILS MODAL ===================== */}
      {viewingRecord && createPortal(
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-2 sm:p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="swine-details-title"
            className="my-auto flex max-h-[calc(100dvh-1rem)] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-2xl animate-fadeIn sm:max-h-[calc(100dvh-2rem)]"
          >
            {/* Modal Header */}
            <div className="sticky top-0 z-10 flex shrink-0 items-center justify-between bg-gradient-to-r from-emerald-950 via-emerald-900 to-teal-900 p-4 text-white sm:p-6">
              <div className="flex items-center gap-3">
                <img
                  src={viewingRecord.photoUrl || '/icon.svg'}
                  alt={translateInterfaceText("Swine")}
                  className="w-14 h-14 rounded-2xl object-cover border-2 border-emerald-400/50 shadow-md"
                />
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-black text-lg text-emerald-200 flex items-center gap-1.5">
                      <Lock className="w-4 h-4 text-emerald-400" />
                      {viewingRecord.pigIdTag || viewingRecord.earTagNo}
                    </span>
                    {getFarmScaleBadge(farmScaleFor(viewingRecord))}
                    {getAsfZoneBadge(getBarangayASFZone(viewingRecord.barangay, barangays))}
                    <span className="bg-emerald-800 text-emerald-100 px-2 py-0.5 rounded-full text-[10px] font-bold">
                      {viewingRecord.readyToSell ? 'READY FOR SALE' : viewingRecord.status.toUpperCase()}
                    </span>
                  </div>
                  <h3 id="swine-details-title" className="text-sm font-bold text-white mt-1">
                    {viewingRecord.farmerName}{" "}<InterfaceText source="• Brgy." />{" "}{viewingRecord.barangay}
                  </h3>
                </div>
              </div>
              <button
                ref={viewingRecordCloseRef}
                type="button"
                onClick={() => closeRecord()}
                aria-label="Close record details"
                className="text-white/70 hover:text-white p-2 rounded-xl hover:bg-white/10 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 text-xs text-stone-800 sm:space-y-6 sm:p-6">
              {/* Biosecurity Warning Banner if applicable */}
              {shouldShowASFWarning(
                viewingRecord.swineType,
                getBarangayASFZone(viewingRecord.barangay, barangays)
              ) && (
                <div className="bg-red-50 border-2 border-red-400 p-4 rounded-2xl space-y-2 animate-fadeIn shadow-2xs">
                  <div className="flex items-center gap-2 text-red-900 font-black text-sm">
                    <AlertTriangle className="w-5 h-5 text-red-600 shrink-0" />
                    <span>⚠ BIOSECURITY WARNING</span>
                  </div>
                  <p className="text-xs text-red-800 font-semibold leading-relaxed">
                    This swine is classified as a <strong>BREEDING_BOAR</strong> and is currently associated with a{' '}
                    <strong>{getBarangayASFZone(viewingRecord.barangay, barangays)}</strong> ASF zone.
                    Review applicable biosecurity requirements and local veterinary quarantine protocols before movement or transport.
                  </p>
                </div>
              )}

              {/* Core Recalculated Identification Block */}
              <div className="bg-stone-50 p-4 rounded-2xl border border-stone-200 space-y-3">
                <div className="flex items-center gap-2 border-b border-stone-200 pb-2">
                  <Lock className="w-4 h-4 text-emerald-700" />
                  <h4 className="font-black text-stone-900 text-xs uppercase tracking-wide">
                    Immutable Swine Identification & Core Metrics
                  </h4>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  <div className="bg-white p-3 rounded-xl border border-stone-200/80 shadow-2xs">
                    <span className="text-[10px] text-stone-500 font-bold block uppercase tracking-wider">Swine ID / Registry ID</span>
                    <span className="font-mono font-black text-emerald-950 text-sm block mt-0.5">
                      🔒 {viewingRecord.registry_id || viewingRecord.pigIdTag || viewingRecord.earTagNo}
                    </span>
                  </div>

                  <div className="bg-white p-3 rounded-xl border border-stone-200/80 shadow-2xs">
                    <span className="text-[10px] text-stone-500 font-bold block uppercase tracking-wider"><InterfaceText source="Farmer / Raiser" /></span>
                    <span className="font-bold text-stone-900 block mt-0.5">{viewingRecord.farmerName}</span>
                  </div>

                  <div className="bg-white p-3 rounded-xl border border-stone-200/80 shadow-2xs">
                    <span className="text-[10px] text-stone-500 font-bold block uppercase tracking-wider"><InterfaceText source="Barangay" /></span>
                    <span className="font-bold text-stone-900 block mt-0.5">Brgy. {viewingRecord.barangay}</span>
                  </div>

                  <div className="bg-white p-3 rounded-xl border border-stone-200/80 shadow-2xs">
                    <span className="text-[10px] text-stone-500 font-bold block uppercase tracking-wider"><InterfaceText source="Date of Birth" /></span>
                    <span className="font-bold text-stone-900 block mt-0.5">
                      {formatDobDisplay(viewingRecord.birthDate || viewingRecord.dateOfBirth || viewingRecord.date_of_birth || viewingRecord.dob)}
                    </span>
                  </div>

                  <div className="bg-white p-3 rounded-xl border border-stone-200/80 shadow-2xs">
                    <span className="text-[10px] text-stone-500 font-bold block uppercase tracking-wider"><InterfaceText source="Breed" /></span>
                    <span className="font-bold text-stone-900 block mt-0.5">{viewingRecord.breed || translateInterfaceText("Standard Commercial")}</span>
                  </div>

                  <div className="bg-white p-3 rounded-xl border border-stone-200/80 shadow-2xs">
                    <span className="text-[10px] text-stone-500 font-bold block uppercase tracking-wider"><InterfaceText source="Sex" /></span>
                    <span className="font-bold text-stone-900 block mt-0.5">
                      {viewingRecord.gender ? viewingRecord.gender.toUpperCase() : (viewingRecord.sex ? viewingRecord.sex.toUpperCase() : translateInterfaceText("Not recorded"))}
                    </span>
                  </div>

                  {/* Visually Distinct Auto-Aging CURRENT AGE Card */}
                  <div className="bg-gradient-to-br from-emerald-50 via-teal-50/50 to-emerald-100/60 p-4 rounded-xl border-2 border-emerald-500/80 shadow-xs sm:col-span-2 md:col-span-3">
                    {(() => {
                      const dobVal = viewingRecord.birthDate || viewingRecord.dateOfBirth || viewingRecord.date_of_birth || viewingRecord.dob;
                      const age = calculateSwineAge(dobVal);
                      return (
                        <div>
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-200/80 pb-2 mb-2">
                            <span className="text-[11px] font-black text-emerald-950 uppercase tracking-wider">
                              CURRENT AGE
                            </span>
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-800 bg-emerald-100/90 border border-emerald-300 px-2.5 py-0.5 rounded-full shadow-2xs">
                              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                              Automatically updated
                            </span>
                          </div>
                          <div className="flex flex-wrap items-baseline gap-3">
                            <span className="text-xl sm:text-2xl font-black text-emerald-950 tracking-tight">
                              {age.display}
                            </span>
                            {age.hasDob && (
                              <span className="text-xs font-semibold text-emerald-800/90">
                                ({age.totalDays.toLocaleString()} calendar days • continuously aging based on today's date)
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })()}
                  </div>

                  <div className="bg-white p-3 rounded-xl border border-stone-200/80 shadow-2xs">
                    <span className="text-[10px] text-stone-500 font-bold block uppercase tracking-wider">Estimated Weight (Auto)</span>
                    <span className="font-bold text-emerald-900 block mt-0.5">
                      {(() => {
                        const dobVal = viewingRecord.birthDate || viewingRecord.dateOfBirth || viewingRecord.date_of_birth || viewingRecord.dob;
                        const age = calculateSwineAge(dobVal);
                        return getEstimatedWeightRange(age.hasDob ? age.totalDays : (viewingRecord.ageDays || 0));
                      })()}
                    </span>
                  </div>

                  <div className="bg-white p-3 rounded-xl border border-stone-200/80 shadow-2xs">
                    <span className="text-[10px] text-stone-500 font-bold block uppercase tracking-wider"><InterfaceText source="Actual Weight" /></span>
                    <span className="font-bold text-stone-900 block mt-0.5">
                      {viewingRecord.actualWeightKg ? `${viewingRecord.actualWeightKg} kg` : viewingRecord.weightKg ? `${viewingRecord.weightKg} kg` : translateInterfaceText("Not recorded")}
                    </span>
                  </div>

                  <div className="bg-white p-3 rounded-xl border border-stone-200/80 shadow-2xs">
                    <span className="text-[10px] text-stone-500 font-bold block uppercase tracking-wider">Swine Classification</span>
                    <span className="font-bold text-stone-900 block mt-0.5 uppercase">
                      {viewingRecord.swineType}
                    </span>
                  </div>

                  <div className="bg-white p-3 rounded-xl border border-stone-200/80 shadow-2xs sm:col-span-2 md:col-span-3">
                    <span className="text-[10px] text-stone-500 font-bold block uppercase tracking-wider"><InterfaceText source="Market Status" /></span>
                    <span className="font-bold text-amber-900 block mt-0.5">
                      {viewingRecord.readyToSell ? '🌟 Ready for Market Sale' : viewingRecord.status.toUpperCase()}
                    </span>
                  </div>
                  <div className="bg-white p-3 rounded-xl border border-stone-200/80 shadow-2xs">
                    <span className="text-[10px] text-stone-500 font-bold block uppercase tracking-wider">GPS Location</span>
                    <span className="font-semibold text-stone-900 block mt-0.5">
                      {Number.isFinite(viewingRecord.latitude) && Number.isFinite(viewingRecord.longitude)
                        ? `${viewingRecord.latitude}, ${viewingRecord.longitude}`
                        : 'Not recorded'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Dynamic Form Sections from Schema */}
              {formSchema.sections
                .filter(sec => sec.visible !== false)
                .map(section => {
                  // Breed, sex, birth date, etc. are already in the summary above; RSBSA is retired.
                  const secFields = (section.fields || []).filter(f => f.visible !== false && !isDuplicateOrRetiredField(f, RECORD_SUMMARY_FIELD_IDS));
                  if (secFields.length === 0) return null;

                  return (
                    <div key={section.id} className="bg-stone-50 p-4 rounded-2xl border border-stone-200 space-y-3">
                      <div className="flex items-center gap-2 border-b border-stone-200 pb-2">
                        <Layers className="w-4 h-4 text-emerald-700" />
                        <h4 className="font-black text-stone-900 text-xs uppercase tracking-wide">
                          {registrySectionTitle(section)}
                        </h4>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                        {secFields.map(field => {
                          const val = getFieldValue(viewingRecord, field);
                          const formatted = formatFieldValue(val, field);

                          return (
                            <div key={field.id} className="bg-white p-2.5 rounded-xl border border-stone-200/80 shadow-2xs">
                              <span className="text-[10px] text-stone-500 font-bold block">
                                {registryFieldLabel(field)}
                              </span>
                              <span className="font-semibold text-stone-900 block mt-0.5 break-words">
                                {formatted}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
            </div>

            {/* Modal Footer Actions */}
            <div className="sticky bottom-0 z-10 flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-stone-200 bg-stone-100 px-4 py-3.5 sm:px-6">
              <span className="text-[11px] text-stone-500">
                Registered on {new Date(viewingRecord.registeredAt).toLocaleString()} by {viewingRecord.registeredBy || 'DA Extension Worker'}
              </span>

              <div className="flex items-center gap-2 flex-wrap">
                {onViewOnMap && !viewingRecord.isArchived && (
                  <button
                    type="button"
                    onClick={() => {
                      const rec = viewingRecord;
                      closeRecord();
                      onViewOnMap(rec);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-teal-700 hover:bg-teal-600 text-white font-bold flex items-center gap-1.5 transition cursor-pointer text-xs shadow-2xs"
                  >
                    <MapPin className="w-3.5 h-3.5" /> View on Map
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    const rec = viewingRecord;
                    closeRecord();
                    setPrintSingleRecord(rec);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-stone-200 hover:bg-stone-300 text-stone-800 font-bold flex items-center gap-1.5 transition cursor-pointer text-xs"
                >
                  <Printer className="w-3.5 h-3.5" /> Print Record
                </button>

                <button
                  type="button"
                  disabled={isDownloadingRecordPdf}
                  onClick={() => {
                    const record = viewingRecord;
                    closeRecord();
                    requestRecordPdfDownload(record);
                  }}
                  className="px-3 py-1.5 rounded-xl border border-emerald-700 bg-white text-emerald-800 font-bold flex items-center gap-1.5 transition cursor-pointer text-xs disabled:opacity-50"
                >
                  <FileDown className="w-3.5 h-3.5" /> Download PDF
                </button>

                {currentRole !== 'agent' && !viewingRecord.isArchived && (
                  <button
                    type="button"
                    onClick={() => {
                      const rec = viewingRecord;
                      closeRecord();
                      onEditSwine(rec);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-stone-200 hover:bg-stone-300 text-stone-800 font-bold flex items-center gap-1.5 transition cursor-pointer text-xs"
                  >
                    <Edit className="w-3.5 h-3.5" /><InterfaceText source="Edit Record" />
                  </button>
                )}

                {!viewingRecord.isArchived && <button
                  type="button"
                  onClick={() => {
                    const rec = viewingRecord;
                    closeRecord();
                    onIssueCertificate(rec);
                  }}
                  className="px-4 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white font-bold flex items-center gap-1.5 shadow-sm transition cursor-pointer text-xs"
                >
                  <FileText className="w-3.5 h-3.5" /><InterfaceText source="Issue Certificate" />
                </button>}
              </div>
            </div>
          </div>
        </div>
      , document.body)}

      {archiveConfirmRecord && (
        <div role="dialog" aria-modal="true" aria-labelledby="archive-record-title" className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <div className="w-full max-w-md space-y-4 rounded-3xl border border-stone-200 bg-white p-6 shadow-2xl">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100 text-amber-800"><Archive className="h-6 w-6" /></div>
            <div className="text-center">
              <h3 id="archive-record-title" className="font-black text-stone-900">Archive Swine Record?</h3>
              <p className="mt-1 text-xs text-stone-600">Are you sure you want to archive this swine record? It will be removed from the active list but can be restored later.</p>
            </div>
            <div className="rounded-2xl border border-stone-200 bg-stone-50 p-3 text-center">
              <p className="font-mono text-sm font-black text-stone-900">{archiveConfirmRecord.pigIdTag || archiveConfirmRecord.earTagNo || archiveConfirmRecord.id}</p>
              <p className="text-xs font-semibold text-stone-700">{archiveConfirmRecord.farmerName}</p>
              <p className="text-[11px] text-stone-500">Brgy. {archiveConfirmRecord.barangay}</p>
            </div>
            <div className="flex gap-3">
              <button type="button" disabled={isSavingRecordAction} onClick={() => setArchiveConfirmRecord(null)} className="flex-1 rounded-xl border border-stone-300 py-2 text-xs font-bold text-stone-700 disabled:opacity-50">Cancel</button>
              <button type="button" disabled={isSavingRecordAction} onClick={handleConfirmArchive} className="flex-1 rounded-xl bg-amber-700 py-2 text-xs font-bold text-white disabled:opacity-50">{isSavingRecordAction ? 'Saving…' : 'Archive Record'}</button>
            </div>
          </div>
        </div>
      )}

      {restoreConfirmRecord && (
        <div role="dialog" aria-modal="true" aria-labelledby="restore-record-title" className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <div className="w-full max-w-md space-y-4 rounded-3xl border border-stone-200 bg-white p-6 shadow-2xl">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-800"><ArchiveRestore className="h-6 w-6" /></div>
            <div className="text-center">
              <h3 id="restore-record-title" className="font-black text-stone-900">Restore Swine Record?</h3>
              <p className="mt-1 text-xs text-stone-600">It will return to active records and current dashboard/GIS data.</p>
            </div>
            <div className="rounded-2xl border border-stone-200 bg-stone-50 p-3 text-center">
              <p className="font-mono text-sm font-black text-stone-900">{restoreConfirmRecord.pigIdTag || restoreConfirmRecord.earTagNo || restoreConfirmRecord.id}</p>
              <p className="text-xs font-semibold text-stone-700">{restoreConfirmRecord.farmerName}</p>
              <p className="text-[11px] text-stone-500">Brgy. {restoreConfirmRecord.barangay}</p>
            </div>
            <div className="flex gap-3">
              <button type="button" disabled={isSavingRecordAction} onClick={() => setRestoreConfirmRecord(null)} className="flex-1 rounded-xl border border-stone-300 py-2 text-xs font-bold text-stone-700 disabled:opacity-50">Cancel</button>
              <button type="button" disabled={isSavingRecordAction} onClick={handleConfirmRestore} className="flex-1 rounded-xl bg-emerald-700 py-2 text-xs font-bold text-white disabled:opacity-50">{isSavingRecordAction ? 'Saving…' : 'Restore Record'}</button>
            </div>
          </div>
        </div>
      )}

      {permanentDeleteConfirmRecord && canPermanentlyDelete && (
        <div role="alertdialog" aria-modal="true" aria-labelledby="permanent-delete-title" className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <div className="w-full max-w-md space-y-4 rounded-3xl border border-red-200 bg-white p-6 shadow-2xl">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-red-100 text-red-700"><Trash2 className="h-6 w-6" /></div>
            <div className="text-center">
              <h3 id="permanent-delete-title" className="font-black text-red-900">Permanently delete this archived record?</h3>
              <p className="mt-1 text-xs font-semibold text-red-800">This cannot be undone. Related certificates, references, or audit history may prevent deletion.</p>
            </div>
            <div className="rounded-2xl border border-red-200 bg-red-50 p-3 text-center">
              <p className="font-mono text-sm font-black text-stone-900">{permanentDeleteConfirmRecord.pigIdTag || permanentDeleteConfirmRecord.earTagNo || permanentDeleteConfirmRecord.id}</p>
              <p className="text-xs font-semibold text-stone-700">{permanentDeleteConfirmRecord.farmerName}</p>
              <p className="text-[11px] text-stone-500">Brgy. {permanentDeleteConfirmRecord.barangay}</p>
            </div>
            <label className="block text-xs font-semibold text-stone-700">
              Type <span className="font-mono">{permanentDeleteConfirmRecord.pigIdTag || permanentDeleteConfirmRecord.earTagNo || permanentDeleteConfirmRecord.id}</span> to confirm
              <input
                autoComplete="off"
                value={permanentDeleteConfirmation}
                onChange={event => setPermanentDeleteConfirmation(event.target.value)}
                className="mt-1 min-h-11 w-full rounded-xl border border-stone-300 px-3 font-mono"
              />
            </label>
            {storageService.isEffectiveOffline() && <p className="text-xs font-semibold text-red-800">Permanent deletion requires an active internet connection and cannot be queued offline.</p>}
            <div className="flex gap-3">
              <button type="button" disabled={isSavingRecordAction} onClick={() => { setPermanentDeleteConfirmRecord(null); setPermanentDeleteConfirmation(''); }} className="flex-1 rounded-xl border border-stone-300 py-2 text-xs font-bold text-stone-700 disabled:opacity-50">Cancel</button>
              <button
                type="button"
                disabled={isSavingRecordAction || storageService.isEffectiveOffline() || permanentDeleteConfirmation.trim() !== (permanentDeleteConfirmRecord.pigIdTag || permanentDeleteConfirmRecord.earTagNo || permanentDeleteConfirmRecord.id)}
                onClick={handleConfirmPermanentDelete}
                className="flex-1 rounded-xl bg-red-700 py-2 text-xs font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"
              >{isSavingRecordAction ? 'Deleting…' : 'Permanently delete'}</button>
            </div>
          </div>
        </div>
      )}

      {/* ===================== BULK DELETE CONFIRMATION MODAL ===================== */}
      {showBulkDeleteModal && selectedRecordIds.size > 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4 animate-fadeIn">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-stone-200 space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-red-100 flex items-center justify-center text-red-600 mx-auto shadow-2xs">
              <Trash2 className="w-7 h-7" />
            </div>

            <div className="text-center space-y-1">
              <h3 className="text-lg font-black text-stone-900">Bulk Archive Swine Records?</h3>
              <p className="text-xs text-stone-500 font-medium">
                You are about to archive{' '}
                <strong className="text-red-700 font-bold">
                  {selectedRecordIds.size}{" "}<InterfaceText source="swine" />{" "}{selectedRecordIds.size === 1 ? translateInterfaceText("record") : translateInterfaceText("records")}
                </strong>{' '}
                from active registry lists. Their registration details and history will be preserved.
              </p>
            </div>

            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3.5 text-xs space-y-1 text-amber-900">
              <div className="flex items-center gap-1.5 font-bold text-amber-800">
                <AlertCircle className="w-4 h-4 shrink-0 text-amber-700" />
                <span>Records can be restored later</span>
              </div>
              <p className="text-[11px] text-amber-800 leading-relaxed">
                This removes the selected swine from active counts and GIS listings. No farmer or swine data will be permanently erased.
              </p>
            </div>

            {/* Selected Swine Summary & Preview */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-stone-600 px-1 font-semibold">
                <span>Selected Records ({selectedRecordIds.size}):</span>
                <span className="text-[10px] text-stone-400">
                  {new Set(selectedRecordsList.map(s => s.barangay)).size} barangay(s) affected
                </span>
              </div>
              <div className="bg-stone-50 rounded-2xl border border-stone-200 max-h-48 overflow-y-auto divide-y divide-stone-200/70 p-2">
                {selectedRecordsList.slice(0, 8).map(record => (
                  <div key={record.id} className="py-2 px-2 flex items-center justify-between text-xs">
                    <div className="min-w-0 pr-2">
                      <span className="font-mono font-black text-stone-900 text-[11px] block truncate">
                        🔒 {record.computedPigId || record.pigIdTag || record.earTagNo}
                      </span>
                      <span className="text-[10px] text-stone-500 block truncate">
                        {record.farmerName}{" "}<InterfaceText source="• Brgy." />{" "}{record.barangay}
                      </span>
                    </div>
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded uppercase bg-stone-200 text-stone-700 shrink-0">
                      {record.swineType || translateInterfaceText("Swine")}
                    </span>
                  </div>
                ))}
                {selectedRecordIds.size > 8 && (
                  <div className="py-2 text-center text-[11px] text-stone-500 font-semibold bg-stone-100/60 rounded-xl mt-1">
                    + {selectedRecordIds.size - 8} more selected records
                  </div>
                )}
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowBulkDeleteModal(false)}
                className="flex-1 py-2.5 rounded-xl border border-stone-300 text-stone-700 font-bold hover:bg-stone-50 transition cursor-pointer text-xs"
              ><InterfaceText source="Cancel" /></button>
              <button
                type="button"
                onClick={handleConfirmBulkDelete}
                className="flex-1 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-bold transition cursor-pointer text-xs shadow-sm flex items-center justify-center gap-1.5"
              >
                <Archive className="w-4 h-4" />
                <span>Archive {selectedRecordIds.size} Records</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================== PRINT SINGLE SWINE RECORD MODAL ===================== */}
      {printSingleRecord && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="swine-print-title"
          className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/70 p-2 backdrop-blur-xs sm:p-4"
        >
          <div className="my-auto flex max-h-[calc(100dvh-1rem)] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-2xl animate-fadeIn sm:max-h-[calc(100dvh-2rem)]">
            {/* Action Bar */}
            <div className="bg-stone-900 text-white p-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Printer className="w-4 h-4 text-emerald-400" />
                <span id="swine-print-title" className="font-bold text-xs">
                  Official Swine Record · {printSingleRecord.pigIdTag || printSingleRecord.earTagNo || printSingleRecord.id}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => triggerScopedPrint('swine-record')}
                  className="bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-1.5 rounded-xl font-bold text-xs flex items-center gap-1.5 transition cursor-pointer shadow-xs"
                >
                  <Printer className="w-3.5 h-3.5" /> Print Now
                </button>
                <button
                  ref={printPreviewCloseRef}
                  type="button"
                  onClick={() => setPrintSingleRecord(null)}
                  aria-label="Close print preview"
                  className="text-stone-400 hover:text-white p-1 rounded cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Document Body */}
            <div data-print-document="swine-record" className="printable-document min-h-0 flex-1 space-y-6 overflow-y-auto bg-white p-5 text-xs text-stone-800 sm:p-8">
              {/* Header */}
              <div className="text-center border-b-2 border-emerald-800 pb-4">
                <div className="flex items-center justify-between gap-4 mb-2">
                  <PrintLogoSlot position="left" sizeClass="h-16 w-16" fallback={<img src="/icon.svg" alt={translateInterfaceText("Left Seal")} className="w-16 h-16 object-contain" />} />
                  <div className="flex-1">
                    <p className="text-[11px] uppercase tracking-wider text-stone-600 font-medium"><InterfaceText source="Republic of the Philippines • Province of Southern Leyte" /></p>
                    <h2 className="text-base font-black text-emerald-950 tracking-tight">
                      MUNICIPALITY OF HINUNANGAN
                    </h2>
                    <h3 className="text-xs font-bold text-emerald-800"><InterfaceText source="OFFICE OF THE MUNICIPAL AGRICULTURIST" /></h3>
                  </div>
                  <PrintLogoSlot position="right" sizeClass="h-16 w-16" fallback={<img src="/icon.svg" alt={translateInterfaceText("Right Seal")} className="w-16 h-16 object-contain" />} />
                </div>
                <h4 className="text-sm font-black uppercase text-stone-900 mt-3 tracking-wide">
                  HINUNANGAN SWINE REGISTRY - OFFICIAL SWINE RECORD
                </h4>
              </div>

              {/* Warning box if applicable */}
              {shouldShowASFWarning(
                printSingleRecord.swineType,
                getBarangayASFZone(printSingleRecord.barangay, barangays)
              ) && (
                <div className="border-2 border-red-600 bg-red-50 p-3.5 rounded-xl text-red-900 font-bold space-y-1">
                  <div className="flex items-center gap-1.5 text-xs text-red-700">
                    <AlertTriangle className="w-4 h-4 text-red-600" />
                    <span>⚠ BIOSECURITY WARNING</span>
                  </div>
                  <p className="text-[11px] font-normal leading-tight">
                    This swine is classified as a <strong>BREEDING_BOAR</strong> and is currently associated with a{' '}
                    <strong>{getBarangayASFZone(printSingleRecord.barangay, barangays)}</strong> ASF zone.
                    Review applicable biosecurity requirements before movement or transport.
                  </p>
                </div>
              )}

              {/* Data Grid matching Official Swine Record format */}
              <div className="grid grid-cols-2 gap-4 border border-stone-300 p-4 rounded-xl bg-stone-50/50">
                <div>
                  <span className="text-[10px] text-stone-500 font-bold block uppercase">Swine ID / Tag</span>
                  <span className="font-mono font-black text-sm text-emerald-950 block mt-0.5">
                    {printSingleRecord.registry_id || printSingleRecord.pigIdTag || printSingleRecord.earTagNo}
                  </span>
                </div>

                <div>
                  <span className="text-[10px] text-stone-500 font-bold block uppercase">Farmer / Hog Raiser</span>
                  <span className="font-bold text-stone-900 block mt-0.5">{printSingleRecord.farmerName}</span>
                </div>

                <div>
                  <span className="text-[10px] text-stone-500 font-bold block uppercase"><InterfaceText source="Barangay" /></span>
                  <span className="font-bold text-stone-900 block mt-0.5">Brgy. {printSingleRecord.barangay}</span>
                </div>

                <div>
                  <span className="text-[10px] text-stone-500 font-bold block uppercase">Registration Date</span>
                  <span className="font-bold text-stone-900 block mt-0.5">
                    {Number.isNaN(new Date(printSingleRecord.registeredAt).getTime())
                      ? 'Not recorded'
                      : new Date(printSingleRecord.registeredAt).toLocaleDateString()}
                  </span>
                </div>

                <div>
                  <span className="text-[10px] text-stone-500 font-bold block uppercase">GPS Location</span>
                  <span className="font-bold text-stone-900 block mt-0.5">
                    {Number.isFinite(printSingleRecord.latitude) && Number.isFinite(printSingleRecord.longitude)
                      ? `${printSingleRecord.latitude}, ${printSingleRecord.longitude}`
                      : 'Not recorded'}
                  </span>
                </div>

                <div>
                  <span className="text-[10px] text-stone-500 font-bold block uppercase"><InterfaceText source="Date of Birth" /></span>
                  <span className="font-bold text-stone-900 block mt-0.5">
                    {formatDobDisplay(printSingleRecord.birthDate || printSingleRecord.dateOfBirth || printSingleRecord.date_of_birth || printSingleRecord.dob)}
                  </span>
                </div>

                <div>
                  <span className="text-[10px] text-stone-500 font-bold block uppercase"><InterfaceText source="Breed" /></span>
                  <span className="font-bold text-stone-900 block mt-0.5">
                    {printSingleRecord.breed || translateInterfaceText("Standard Commercial")}
                  </span>
                </div>

                <div>
                  <span className="text-[10px] text-stone-500 font-bold block uppercase"><InterfaceText source="Sex" /></span>
                  <span className="font-bold text-stone-900 block mt-0.5">
                    {printSingleRecord.gender ? printSingleRecord.gender.toUpperCase() : (printSingleRecord.sex ? printSingleRecord.sex.toUpperCase() : translateInterfaceText("Not recorded"))}
                  </span>
                </div>

                <div className="col-span-2 bg-emerald-50/60 p-3 rounded-xl border border-emerald-300/80">
                  <span className="text-[10px] text-emerald-900 font-extrabold block uppercase tracking-wider">
                    Age at Time of Report
                  </span>
                  <span className="font-black text-emerald-950 text-sm block mt-0.5">
                    {calculateSwineAge(printSingleRecord.birthDate || printSingleRecord.dateOfBirth || printSingleRecord.date_of_birth || printSingleRecord.dob).display}
                  </span>
                  <span className="text-[10px] text-emerald-800 font-medium">
                    Calculated dynamically as of {new Date().toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })}
                  </span>
                </div>

                <div>
                  <span className="text-[10px] text-stone-500 font-bold block uppercase"><InterfaceText source="Swine Type" /></span>
                  <span className="font-bold text-stone-900 block mt-0.5 uppercase">
                    {printSingleRecord.swineType === 'boar' ? 'BREEDING_BOAR' : printSingleRecord.swineType.toUpperCase()}
                  </span>
                </div>

                <div>
                  <span className="text-[10px] text-stone-500 font-bold block uppercase">Estimated Weight (Automated)</span>
                  <span className="font-bold text-emerald-900 block mt-0.5">
                    {(() => {
                      const dobVal = printSingleRecord.birthDate || printSingleRecord.dateOfBirth || printSingleRecord.date_of_birth || printSingleRecord.dob;
                      const age = calculateSwineAge(dobVal);
                      return getEstimatedWeightRange(age.hasDob ? age.totalDays : (printSingleRecord.ageDays || 0));
                    })()}
                  </span>
                </div>

                <div>
                  <span className="text-[10px] text-stone-500 font-bold block uppercase">Actual Measured Weight</span>
                  <span className="font-bold text-stone-900 block mt-0.5">
                    {printSingleRecord.actualWeightKg ? `${printSingleRecord.actualWeightKg} kg` : printSingleRecord.weightKg ? `${printSingleRecord.weightKg} kg` : translateInterfaceText("Not recorded")}
                  </span>
                </div>

                <div>
                  <span className="text-[10px] text-stone-500 font-bold block uppercase"><InterfaceText source="Farm Classification" /></span>
                  <span className="font-bold text-stone-900 block mt-0.5">
                    {farmScaleFor(printSingleRecord)}
                  </span>
                </div>

                <div>
                  <span className="text-[10px] text-stone-500 font-bold block uppercase">Current ASF Zone</span>
                  <span className="font-bold text-stone-900 block mt-0.5">
                    {getBarangayASFZone(printSingleRecord.barangay, barangays)}<InterfaceText source="ZONE" /></span>
                </div>

                <div>
                  <span className="text-[10px] text-stone-500 font-bold block uppercase">Registry Status</span>
                  <span className="font-bold text-stone-900 block mt-0.5 uppercase">
                    {printSingleRecord.status}
                  </span>
                </div>

                <div>
                  <span className="text-[10px] text-stone-500 font-bold block uppercase">Market Readiness</span>
                  <span className="font-bold text-emerald-900 block mt-0.5">
                    {printSingleRecord.readyToSell ? 'READY FOR SALE' : 'GROWING HERD'}
                  </span>
                </div>
              </div>
              {/* Signatures Footer */}
              <div className="pt-8 grid grid-cols-2 gap-8 text-center">
                <div>
                  <p className="text-stone-500 mb-8">Prepared & Inspected by:</p>
                  <p className="font-bold border-t border-stone-400 pt-1 text-stone-900 uppercase">
                    {currentUser?.name || '—'}
                  </p>
                  <p className="text-[10px] text-stone-500">Barangay Agricultural Extension Worker</p>
                </div>
                <div>
                  <p className="text-stone-500 mb-8">Attested & Approved by:</p>
                  <p className="font-bold border-t border-stone-400 pt-1 text-stone-900 uppercase">
                    ENGR. ARNEL M. VASQUEZ
                  </p>
                  <p className="text-[10px] text-stone-500">
                    Municipal Agricultural Officer (MAO) - Hinunangan
                  </p>
                </div>
              </div>
              </div>
              <div className="no-print sticky bottom-0 z-10 flex shrink-0 flex-wrap justify-end gap-2 border-t border-stone-200 bg-stone-100 p-3 sm:p-4">
                <button
                  type="button"
                  onClick={() => setPrintSingleRecord(null)}
                  className="min-h-11 rounded-xl border border-stone-300 bg-white px-4 text-xs font-bold text-stone-700 hover:bg-stone-50"
                >Close</button>
                {!printSingleRecord.isArchived && currentRole !== 'agent' && (
                  <button
                    type="button"
                    onClick={() => {
                      const record = printSingleRecord;
                      setPrintSingleRecord(null);
                      onEditSwine(record);
                    }}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-4 text-xs font-bold text-stone-700 hover:bg-stone-50"
                  ><Edit className="h-4 w-4" /> Edit</button>
                )}
                <button
                  type="button"
                  disabled={isDownloadingRecordPdf}
                  onClick={() => requestRecordPdfDownload(printSingleRecord)}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-emerald-700 bg-white px-4 text-xs font-bold text-emerald-800 hover:bg-emerald-50 disabled:opacity-50"
                ><FileDown className="h-4 w-4" />{isDownloadingRecordPdf ? 'Preparing PDF…' : 'Download PDF'}</button>
                <button
                  type="button"
                  onClick={() => triggerScopedPrint('swine-record')}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-emerald-700 px-4 text-xs font-bold text-white hover:bg-emerald-600"
                ><Printer className="h-4 w-4" /> Print</button>
              </div>
          </div>
        </div>
      )}

      {/* ===================== TABLE PRINT REPORT MODAL ===================== */}
      {showPrintModal && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/70 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="relative bg-white w-full max-w-5xl rounded-2xl shadow-2xl overflow-hidden my-6 border border-stone-200">
            <button
              type="button"
              onClick={() => setShowPrintModal(false)}
              aria-label={translateInterfaceText("Close")}
              title={translateInterfaceText("Close")}
              className="absolute right-4 top-4 z-10 inline-flex items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 transition focus:outline-hidden focus:ring-2 focus:ring-emerald-400/70"
            >
              <X className="w-5 h-5" />
            </button>
            {/* Top Bar */}
            <div className="bg-stone-900 text-white px-6 py-4 flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <Printer className="w-5 h-5 text-emerald-400" />
                <div>
                  <div className="flex items-center gap-1.5 min-w-0">
                    <h3 className="font-bold text-sm">Print Official Swine Registry Summary Report</h3>
                    <InfoHint className="text-stone-400">Official Municipal Agriculture Document with Customizable Logos & Recalculated Business Rules</InfoHint>
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowLogoManager(true)}
                  className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-stone-700 bg-stone-800 text-stone-300 hover:bg-stone-700 flex items-center gap-1.5 transition cursor-pointer"
                  title="Logos printed on reports and documents"
                >
                  <ImageIcon className="w-3.5 h-3.5 text-amber-400" />
                  <span>Logos</span>
                </button>

                <button
                  type="button"
                  onClick={() => void exportRegistryReport('word')}
                  disabled={reportRecords.length === 0 || Boolean(registryExporting)}
                  className="text-xs font-bold px-3 py-1.5 rounded-lg border border-blue-300 bg-white text-blue-800 hover:bg-blue-50 flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                >
                  <FileText className="w-3.5 h-3.5" /> {registryExporting === 'word' ? 'Preparing…' : 'Word'}
                </button>
                <button
                  type="button"
                  onClick={() => void exportRegistryReport('excel')}
                  disabled={reportRecords.length === 0 || Boolean(registryExporting)}
                  className="text-xs font-bold px-3 py-1.5 rounded-lg border border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-50 flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" /> {registryExporting === 'excel' ? 'Preparing…' : 'Excel'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (reportRecords.length === 0) {
                      setPrintValidationError('No records match this print selection. Select records or change the filters.');
                      return;
                    }
                    setPrintValidationError(null);
                    triggerScopedPrint('registry-report');
                  }}
                  disabled={reportRecords.length === 0}
                  className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition cursor-pointer shadow-xs"
                >
                  <Printer className="w-3.5 h-3.5" /> Print Now
                </button>
                <button
                  type="button"
                  onClick={() => setShowPrintModal(false)}
                  className="text-stone-400 hover:text-white px-2 py-1 text-sm font-bold cursor-pointer"
                >
                  ✕
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 bg-stone-50 px-6 py-3 text-xs">
              <fieldset className="flex flex-wrap items-center gap-4">
                <legend className="sr-only">Records to print</legend>
                <label className="inline-flex min-h-11 items-center gap-2 font-semibold text-stone-800">
                  <input
                    type="radio"
                    name="registry-print-scope"
                    checked={printRecordScope === 'all'}
                    onChange={() => setPrintRecordScope('all')}
                  /><InterfaceText source="All" />{sortedRecords.length} filtered records
                </label>
                <label className={`inline-flex min-h-11 items-center gap-2 font-semibold ${
                  selectedFilteredRecords.length ? 'text-stone-800' : 'text-stone-400'
                }`}>
                  <input
                    type="radio"
                    name="registry-print-scope"
                    checked={printRecordScope === 'selected'}
                    onChange={() => setPrintRecordScope('selected')}
                    disabled={selectedFilteredRecords.length === 0}
                  />
                  Selected {selectedFilteredRecords.length} filtered records
                </label>
              </fieldset>
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 font-semibold text-stone-800">
                  <InterfaceText source="Barangay" />
                  <select value={printBarangay} onChange={e => setPrintBarangay(e.target.value)} className="min-h-9 rounded-lg border border-stone-300 bg-white px-2 text-xs">
                    <option value="all">All barangays ({registryPrintRecords.length})</option>
                    {printBarangayOptions.map(([name, count]) => <option key={name} value={name}>{name} ({count})</option>)}
                  </select>
                </label>
                <label className="inline-flex items-center gap-2 font-semibold text-stone-800">
                  Paper
                  <select aria-label="Paper size" value={registryPaper.paper} onChange={e => setRegistryPaper(previous => ({ ...previous, paper: e.target.value as ReportPageSettings['paper'] }))} className="min-h-9 rounded-lg border border-stone-300 bg-white px-2 text-xs">
                    {REPORT_PAPERS.map(paper => <option key={paper} value={paper}>{PAPER_LABELS[paper]}</option>)}
                  </select>
                </label>
                <label className="inline-flex items-center gap-2 font-semibold text-stone-800">
                  Orientation
                  <select aria-label="Orientation" value={registryPaper.orientation} onChange={e => setRegistryPaper(previous => ({ ...previous, orientation: e.target.value as ReportPageSettings['orientation'] }))} className="min-h-9 rounded-lg border border-stone-300 bg-white px-2 text-xs">
                    <option value="landscape">Landscape</option>
                    <option value="portrait">Portrait</option>
                  </select>
                </label>
                <label className="inline-flex items-center gap-2 font-semibold text-stone-800">
                  Margins
                  <select aria-label="Margins" value={registryPaper.margins} onChange={e => setRegistryPaper(previous => ({ ...previous, margins: e.target.value as ReportPageSettings['margins'] }))} className="min-h-9 rounded-lg border border-stone-300 bg-white px-2 text-xs">
                    {REPORT_MARGIN_OPTIONS.map(margin => <option key={margin} value={margin}>{MARGIN_LABELS[margin]}</option>)}
                  </select>
                </label>
                <label className="inline-flex items-center gap-2 font-semibold text-stone-800">
                  Rows per page
                  <select value={printRowsPerPage} onChange={e => setPrintRowsPerPage(Number(e.target.value))} className="min-h-9 rounded-lg border border-stone-300 bg-white px-2 text-xs">
                    {PRINT_ROWS_PER_PAGE_OPTIONS.map(n => <option key={n} value={n}>{n}</option>)}
                  </select>
                </label>
                {printBarangay === 'all' && (
                  <label className="inline-flex items-center gap-2 font-semibold text-stone-800">
                    <input type="checkbox" checked={printPagePerBarangay} onChange={e => setPrintPagePerBarangay(e.target.checked)} />
                    New page for each barangay
                  </label>
                )}
              </div>
              <p className="font-semibold text-stone-700" role="status">
                {reportRecords.length}{" "}<InterfaceText source="record" />{reportRecords.length === 1 ? '' : 's'} · {reportPages.length} page{reportPages.length === 1 ? '' : 's'}
              </p>
            </div>

            {printValidationError && (
              <p role="alert" className="border-b border-rose-200 bg-rose-50 px-6 py-3 text-xs font-semibold text-rose-800">
                {<LocalizedFeedback value={printValidationError} />}
              </p>
            )}

            {/* Printable Content Area: one sheet per page, each with the official header */}
            <FitPagePreview mode="width" className="bg-stone-200/70 p-4 sm:p-6">
            <div data-print-document="registry-report" className="printable-document registry-report space-y-6 text-xs text-stone-800">
              {reportPages.map((page, pageIndex) => {
                const isFirst = pageIndex === 0;
                const isLast = pageIndex === reportPages.length - 1;
                const pageBarangay = page.group || (printBarangay === 'all' ? 'All authorized barangays' : printBarangay);
                return (
                  <section
                    key={`${page.group || 'all'}-${pageIndex}`}
                    className="report-sheet mx-auto flex flex-col bg-white shadow-sm"
                    style={{ width: registryGeometry.pageWidthPx, minHeight: registryGeometry.pageHeightPx, padding: registryGeometry.marginPx, ['--sheet-content-h' as string]: `${registryGeometry.contentHeightIn}in` }}
                    aria-label={`Page ${pageIndex + 1} of ${reportPages.length}`}
                  >
                    {/* Official Header (repeated on every page) */}
                    <header className="border-b-2 border-emerald-800 pb-3 text-center">
                      <div className="flex items-center justify-between gap-4">
                        <div className="flex min-w-16 justify-start"><PrintLogoSlot position="left" sizeClass="h-16 w-16" fallback={<img src="/icon.svg" alt={translateInterfaceText("Left Seal")} className="h-16 w-16 object-contain" />} /></div>
                        <div className="flex-1">
                          <div className="mb-1 flex justify-center"><PrintLogoSlot position="center" sizeClass="h-10 w-10" /></div>
                          <p className="text-[11px] font-medium uppercase tracking-wider text-stone-600"><InterfaceText source="Republic of the Philippines • Province of Southern Leyte" /></p>
                          <h2 className="text-base font-black tracking-tight text-emerald-950">MUNICIPALITY OF HINUNANGAN</h2>
                          <h3 className="text-xs font-bold text-emerald-800"><InterfaceText source="OFFICE OF THE MUNICIPAL AGRICULTURIST" /></h3>
                        </div>
                        <div className="flex min-w-16 justify-end"><PrintLogoSlot position="right" sizeClass="h-16 w-16" fallback={<img src="/icon.svg" alt={translateInterfaceText("Right Seal")} className="h-16 w-16 object-contain" />} /></div>
                      </div>
                      <h4 className="mt-2 text-sm font-black uppercase tracking-wide text-stone-900">OFFICIAL SWINE REGISTRY &amp; MONITORING SUMMARY REPORT</h4>
                      <p className="text-[10px] text-stone-600">
                        Barangay: <strong>{pageBarangay}</strong> • Generated {new Date().toLocaleDateString()} • Hinunangan, Southern Leyte
                      </p>
                    </header>

                    {isFirst && (
                      <div className="mt-4 grid grid-cols-4 gap-3 text-center">
                        <div className="rounded-lg border border-stone-300 p-2">
                          <span className="block text-[10px] text-stone-600">Total Listed Swine</span>
                          <span className="text-sm font-bold text-stone-900">{reportRecords.length} <InterfaceText source="Heads" /></span>
                        </div>
                        <div className="rounded-lg border border-stone-300 p-2">
                          <span className="block text-[10px] text-stone-600"><InterfaceText source="Ready for Market" /></span>
                          <span className="text-sm font-bold text-stone-900">{reportRecords.filter(s => s.computedIsReady).length} <InterfaceText source="Heads" /></span>
                        </div>
                        <div className="rounded-lg border border-stone-300 p-2">
                          <span className="block text-[10px] text-stone-600">Raisers</span>
                          <span className="text-sm font-bold text-stone-900">{new Set(reportRecords.map(s => getFarmerGroupKey(s))).size}</span>
                        </div>
                        <div className="rounded-lg border border-stone-300 p-2">
                          <span className="block text-[10px] text-stone-600">Barangays</span>
                          <span className="text-sm font-bold text-stone-900">{new Set(reportRecords.map(s => s.barangay || 'Unassigned')).size}</span>
                        </div>
                      </div>
                    )}

                    <table className="mt-4 w-full border-collapse text-left" style={{ tableLayout: 'fixed', width: '100%', fontSize: `${registryTableFit.fontPx}px`, lineHeight: 1.25 }} data-report-font={registryTableFit.fontPx}>
                      <colgroup>{registryTableFit.widthsPct.map((pct, index) => <col key={index} style={{ width: `${pct}%` }} />)}</colgroup>
                      <thead className="bg-stone-100 font-bold text-stone-800">
                        <tr>
                          <th className="border border-stone-400 text-center" style={{ padding: `${registryTableFit.padY}px ${registryTableFit.padX}px` }}>#</th>
                          <th className="border border-stone-400" style={{ padding: `${registryTableFit.padY}px ${registryTableFit.padX}px` }}><InterfaceText source="Pig ID Tag" /></th>
                          {activePrintColumns.map(item => (
                            <th key={item.field.id} className="border border-stone-400" style={{ padding: `${registryTableFit.padY}px ${registryTableFit.padX}px` }}>{registryFieldLabel(item.field)}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {page.rows.length === 0 ? (
                          <tr>
                            <td colSpan={activePrintColumns.length + 2} className="border border-stone-400 p-6 text-center text-stone-600">
                              No records match the selected print options.
                            </td>
                          </tr>
                        ) : page.rows.map((s, idx) => (
                          <tr key={s.id}>
                            <td className="border border-stone-400 text-center font-mono text-stone-600" style={{ padding: `${registryTableFit.padY}px ${registryTableFit.padX}px` }}>{page.firstRowNumber + idx}</td>
                            <td className="border border-stone-400 font-mono font-bold text-emerald-950" style={{ padding: `${registryTableFit.padY}px ${registryTableFit.padX}px`, overflowWrap: 'anywhere' }}>{s.computedPigId}</td>
                            {activePrintColumns.map(item => (
                              <td key={item.field.id} className="border border-stone-400" style={{ padding: `${registryTableFit.padY}px ${registryTableFit.padX}px`, overflowWrap: 'anywhere', verticalAlign: 'top' }}>
                                {formatFieldValue(getFieldValue(s, item.field), item.field)}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>

                    {isLast && (
                      <div className="mt-8 grid grid-cols-2 gap-10 text-center">
                        <div>
                          <p className="mb-8 text-stone-600">Prepared &amp; Inspected by:</p>
                          <p className="border-t border-stone-500 pt-1 font-bold uppercase text-stone-900">{currentUser?.name || translateInterfaceText("Authorized DA Inspector")}</p>
                          <p className="text-[10px] text-stone-600">Barangay Agricultural Focal Officer</p>
                        </div>
                        <div>
                          <p className="mb-8 text-stone-600">Attested &amp; Approved by:</p>
                          <p className="border-t border-stone-500 pt-1 font-bold uppercase text-stone-900">ENGR. ARNEL M. VASQUEZ</p>
                          <p className="text-[10px] text-stone-600">Municipal Agricultural Officer (MAO) - Hinunangan</p>
                        </div>
                      </div>
                    )}

                    <footer className="mt-auto flex justify-between border-t border-stone-200 pt-2 text-[9px] text-stone-500">
                      <span>DA Hinunangan Swine Registry{page.group ? ` • ${page.group}` : ''}</span>
                      <span>Page {pageIndex + 1} of {reportPages.length}{page.group && page.groupPages > 1 ? ` (${page.group}: ${page.groupPage} of ${page.groupPages})` : ''}</span>
                    </footer>
                  </section>
                );
              })}
            </div>
            </FitPagePreview>
          </div>
        </div>
      )}

      <PrintLogoManager isOpen={showLogoManager} onClose={() => setShowLogoManager(false)} canEdit={currentRole === 'admin' || currentRole === 'super_admin'} />

      {/* ===================== SELECT COLUMNS TO PRINT MODAL ===================== */}
      {showPrintSelectModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fadeIn">
          <div className="relative bg-white rounded-3xl max-w-2xl w-full shadow-2xl border border-stone-200 overflow-hidden flex flex-col max-h-[90vh]">
            <button
              type="button"
              onClick={() => setShowPrintSelectModal(false)}
              aria-label={translateInterfaceText("Close")}
              title={translateInterfaceText("Close")}
              className="absolute right-4 top-4 z-10 inline-flex items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 transition focus:outline-hidden focus:ring-2 focus:ring-emerald-400/70"
            >
              <X className="w-5 h-5" />
            </button>
            <div className="p-5 bg-gradient-to-r from-emerald-900 to-teal-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Printer className="w-5 h-5 text-emerald-300" />
                <div>
                  <div className="flex items-center gap-1.5 min-w-0">
                    <h3 className="font-bold text-sm"><InterfaceText source="Select Columns to Print" /></h3>
                    <InfoHint className="text-emerald-200/80">Choose which fields appear on the printed official summary report</InfoHint>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowPrintSelectModal(false)}
                className="text-white/70 hover:text-white p-1.5 rounded-lg hover:bg-white/10 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {printValidationError && (
              <div className="mx-6 mt-4 p-3 rounded-2xl bg-red-50 border border-red-200 flex items-center gap-2 text-red-800 text-xs font-bold">
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                <span>{<LocalizedFeedback value={printValidationError} />}</span>
              </div>
            )}

            <div className="px-6 py-3 bg-stone-50 border-b border-stone-200 flex items-center justify-between text-xs">
              <span className="font-bold text-stone-700">
                Selected Columns:{' '}
                <span className="text-emerald-700 font-extrabold">
                  {printableFields.filter(f => printSelectedColumnIds[f.field.id]).length}{" "}<InterfaceText source="of" />{" "}{printableFields.length}
                </span>
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const all: Record<string, boolean> = {};
                    printableFields.forEach(f => {
                      all[f.field.id] = true;
                    });
                    setPrintSelectedColumnIds(all);
                    setPrintValidationError(null);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-white border border-stone-300 hover:bg-stone-100 text-stone-700 font-semibold cursor-pointer text-xs transition"
                ><InterfaceText source="Select All" /></button>
                <button
                  type="button"
                  onClick={() => setPrintSelectedColumnIds({})}
                  className="px-2.5 py-1 rounded-lg bg-white border border-stone-300 hover:bg-stone-100 text-stone-700 font-semibold cursor-pointer text-xs transition"
                >
                  Clear All
                </button>
              </div>
            </div>

            <div className="p-6 overflow-y-auto space-y-4 flex-1">
              {formSchema.sections
                .filter(sec => sec.isActive)
                .map(sec => {
                  const secFields = printableFields.filter(f => f.section.id === sec.id);
                  if (secFields.length === 0) return null;
                  return (
                    <div key={sec.id} className="space-y-2">
                      <div className="text-[11px] font-extrabold uppercase tracking-wider text-stone-500 flex items-center gap-1.5 pb-1 border-b border-stone-100">
                        <Layers className="w-3.5 h-3.5 text-emerald-700" />
                        <span>{sec.title}</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {secFields.map(item => {
                          const isChecked = !!printSelectedColumnIds[item.field.id];
                          return (
                            <label
                              key={item.field.id}
                              className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-xs cursor-pointer transition ${
                                isChecked
                                  ? 'bg-emerald-50/80 border-emerald-300 text-emerald-950 font-semibold'
                                  : 'bg-stone-50/50 border-stone-200 text-stone-600 hover:bg-stone-100'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={e => {
                                  setPrintSelectedColumnIds(prev => ({
                                    ...prev,
                                    [item.field.id]: e.target.checked,
                                  }));
                                  if (e.target.checked) setPrintValidationError(null);
                                }}
                                className="w-4 h-4 text-emerald-600 rounded border-stone-300 focus:ring-emerald-500"
                              />
                              <span className="flex-1 truncate">{registryFieldLabel(item.field)}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
            </div>

            <div className="p-4 bg-stone-50 border-t border-stone-200 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowPrintSelectModal(false)}
                className="px-4 py-2 rounded-xl border border-stone-300 hover:bg-stone-100 text-stone-700 text-xs font-bold cursor-pointer transition"
              ><InterfaceText source="Cancel" /></button>
              <button
                type="button"
                onClick={() => {
                  const selected = printableFields.filter(f => printSelectedColumnIds[f.field.id]);
                  if (selected.length === 0) {
                    setPrintValidationError('Please select at least one column to print.');
                    return;
                  }
                  setActivePrintColumns(selected);
                  setShowPrintSelectModal(false);
                  setShowPrintModal(true);
                }}
                className="px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer transition"
              >
                <Printer className="w-4 h-4" />
                <span>
                  Print Selected ({printableFields.filter(f => printSelectedColumnIds[f.field.id]).length})
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================== IMPORT MODAL ===================== */}
      <ImportSwineModal
        isOpen={showImportModal}
        onClose={() => setShowImportModal(false)}
        initialFileType={importFileType}
        onSuccess={count => {
          setImportSuccessMsg(`Successfully imported ${count} swine record${count > 1 ? 's' : ''}!`);
          onRefresh();
          setTimeout(() => setImportSuccessMsg(''), 5000);
        }}
        barangays={barangays}
        currentUser={currentUser}
        existingRecords={swineList}
      />
    </div>
  );
};
