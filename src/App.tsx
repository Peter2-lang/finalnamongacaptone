import { swineApi } from './services/swineApi';
import { createCoalescedRefresh } from './services/coalescedRefresh';
import { InterfaceText } from './i18n/interfaceText';
import { clearConversations } from './services/assistantConversation';
import { safeReturnPath, tabForPath, normalizePath, routeTabs, canAccessTab, isSuperAdminPath, isLegacySuperAdminPath, superAdminRouteRedirect } from './utils/appRoutes';
import { useLanguage } from './context/LanguageContext';
import React, { useState, useEffect, Suspense, lazy, useRef, useCallback, useMemo } from 'react';
import { Header } from './components/common/Header';
import { Sidebar } from './components/common/Sidebar';
import { OfflineBanner } from './components/common/OfflineBanner';
import { ToastHost } from './components/common/ToastHost';
import { observeLabelLinking } from './utils/labelLinking';
import { BackupModal } from './components/common/BackupModal';
import { AuthModal } from './components/auth/AuthModal';
import { SuperAdminAuth } from './components/auth/SuperAdminAuth';
import { AccessDenied403 } from './components/admin/media/AccessDenied403';
import { hasPermission, isSuperAdminOnlyTab } from './utils/rbacPermissions';
import { storageService } from './services/storageService';
import { accountsApi, authApi, barangaysApi } from './services/api';
import { landingCmsService } from './services/landingCmsService';
import { BackgroundPhotoConfig } from './types/landingCms';
import { Barangay, FarmerSelection, LandingPageConfig, SwineRecord, UserAccount, UserRole } from './types';
import { INITIAL_LANDING_CONFIG } from './data/initialData';
import { useRoleTheme } from './hooks/useRoleTheme';
import { supabase } from './lib/supabase';
import { boundedModule, prefetchModules } from './utils/moduleLoading';
import { ModuleBoundary, ModuleLoader } from './components/common/ModuleBoundary';

// A new lazy registry on retry avoids React.lazy's cached rejected promise.
const createPageModules = () => ({
  LandingPage: lazy(() => boundedModule(() => import('./components/landing/LandingPage').then(m => ({ default: m.LandingPage })))),
  Dashboard: lazy(() => boundedModule(() => import('./components/dashboard/Dashboard').then(m => ({ default: m.Dashboard })))),
  GisMap: lazy(() => boundedModule(() => import('./components/gis/GisMap').then(m => ({ default: m.GisMap })))),
  SwineForm: lazy(() => boundedModule(() => import('./components/registry/SwineForm').then(m => ({ default: m.SwineForm })))),
  BatchImportModal: lazy(() => boundedModule(() => import('./components/registry/BatchImportModal').then(m => ({ default: m.BatchImportModal })))),
  PigsRecords: lazy(() => boundedModule(() => import('./components/records/PigsRecords').then(m => ({ default: m.PigsRecords })))),
  CertificateManager: lazy(() => boundedModule(() => import('./components/certificate/CertificateManager').then(m => ({ default: m.CertificateManager })))),
  MessagingCenter: lazy(() => boundedModule(() => import('./components/messaging/MessagingCenter').then(m => ({ default: m.MessagingCenter })))),
  ManageBarangays: lazy(() => boundedModule(() => import('./components/admin/ManageBarangays').then(m => ({ default: m.ManageBarangays })))),
  ActivityLog: lazy(() => boundedModule(() => import('./components/admin/ActivityLog').then(m => ({ default: m.ActivityLog })))),
  ManageAccounts: lazy(() => boundedModule(() => import('./components/admin/ManageAccounts').then(m => ({ default: m.ManageAccounts })))),
  ManageLandingPage: lazy(() => boundedModule(() => import('./components/admin/ManageLandingPage').then(m => ({ default: m.ManageLandingPage })))),
  ManageRegistryForms: lazy(() => boundedModule(() => import('./components/admin/ManageRegistryForms').then(m => ({ default: m.ManageRegistryForms })))),
  BarangayBiosecurity: lazy(() => boundedModule(() => import('./components/admin/BarangayBiosecurity').then(m => ({ default: m.BarangayBiosecurity })))),
  PhotoMediaSettings: lazy(() => boundedModule(() => import('./components/admin/media/PhotoMediaSettings').then(m => ({ default: m.PhotoMediaSettings })))),
  LogoConfiguration: lazy(() => boundedModule(() => import('./components/admin/media/LogoConfiguration').then(m => ({ default: m.LogoConfiguration })))),
  InterfaceBackgroundConfig: lazy(() => boundedModule(() => import('./components/admin/media/InterfaceBackgroundConfig').then(m => ({ default: m.InterfaceBackgroundConfig })))),
  SidebarColorConfig: lazy(() => boundedModule(() => import('./components/admin/SidebarColorConfig').then(m => ({ default: m.SidebarColorConfig })))),
  RegistryFormCustomizer: lazy(() => boundedModule(() => import('./components/admin/RegistryFormCustomizer').then(m => ({ default: m.RegistryFormCustomizer })))),
  SwineMarketingAlerts: lazy(() => boundedModule(() => import('./components/marketing/SwineMarketingAlerts').then(m => ({ default: m.SwineMarketingAlerts })))),
  SwineTakeoffManager: lazy(() => boundedModule(() => import('./components/takeoff/SwineTakeoffManager').then(m => ({ default: m.SwineTakeoffManager })))),
  AgentCatalog: lazy(() => boundedModule(() => import('./components/agent/AgentCatalog').then(m => ({ default: m.AgentCatalog })))),
  AgentAccountView: lazy(() => boundedModule(() => import('./components/agent/AgentAccountView').then(m => ({ default: m.AgentAccountView })))),
  UserAccountView: lazy(() => boundedModule(() => import('./components/account/UserAccountView').then(m => ({ default: m.UserAccountView })))),
  ApiConfiguration: lazy(() => boundedModule(() => import('./components/admin/ApiConfiguration').then(m => ({ default: m.ApiConfiguration })))),
  DatabaseConfiguration: lazy(() => boundedModule(() => import('./components/admin/DatabaseConfiguration').then(m => ({ default: m.DatabaseConfiguration })))),
  ASFOrdinanceModule: lazy(() => boundedModule(() => import('./components/asf/ASFOrdinanceModule').then(m => ({ default: m.ASFOrdinanceModule })))),
  BiosecurityAssistant: lazy(() => boundedModule(() => import('./components/assistant/BiosecurityAssistant').then(m => ({ default: m.BiosecurityAssistant })))),
  MasterConfigHub: lazy(() => boundedModule(() => import('./components/admin/MasterConfigHub').then(m => ({ default: m.MasterConfigHub })))),
});

const normalizeAccountRecord = (row: Partial<UserAccount> & Record<string, any>): UserAccount | null => {
  if (!row) return null;
  const permissions = Array.isArray(row.permissions)
    ? row.permissions
    : typeof row.permissions === 'string'
      ? (() => { try { return JSON.parse(row.permissions); } catch { return []; } })()
      : [];
  const active = row.active ?? row.isActive ?? row.is_active ?? true;
  const userId = typeof row.id === 'string' && row.id ? row.id : (typeof row.uid === 'string' ? row.uid : undefined);
  if (!userId && !row.email && !row.username) return null;
  return {
    ...row,
    id: String(userId || row.email || row.username),
    username: String(row.username || row.uid || (typeof row.email === 'string' ? row.email.split('@')[0] : 'user')),
    name: String(row.name || row.full_name || row.fullName || 'User'),
    fullName: row.fullName || row.full_name || row.name || undefined,
    email: String(row.email || ''),
    role: (row.role || 'focal') as UserRole,
    phone: String(row.phone || row.contactNo || row.phone_number || ''),
    contactNo: String(row.contactNo || row.phone || row.phone_number || ''),
    assignedBarangay: row.assignedBarangay || row.assigned_barangay || undefined,
    barangay_id: row.barangay_id || row.assigned_barangay_id || undefined,
    authUserId: row.authUserId || row.auth_user_id || undefined,
    active: Boolean(active),
    isActive: row.isActive ?? row.is_active ?? Boolean(active),
    status: row.status || (active === false ? 'inactive' : 'active'),
    permissions: Array.isArray(permissions) ? permissions : [],
    avatarUrl: row.avatarUrl || row.avatar_url || undefined,
    createdAt: row.createdAt || row.created_at || new Date().toISOString(),
    hasProfile: row.hasProfile ?? true,
  };
};

const applyAccountRealtimeChange = (
  accounts: UserAccount[],
  payload: { eventType: string; new?: Record<string, any>; old?: Record<string, any> }
): UserAccount[] => {
  if (payload.eventType === 'DELETE') {
    const deletedId = payload.old?.id;
    if (deletedId === undefined || deletedId === null) return accounts;
    return accounts.filter(account => account.id !== String(deletedId));
  }

  const nextAccount = normalizeAccountRecord(payload.new || {});
  if (!nextAccount) return accounts;
  const existingIndex = accounts.findIndex(account => account.id === nextAccount.id);
  if (existingIndex < 0) return [nextAccount, ...accounts];
  return accounts.map(account => account.id === nextAccount.id ? { ...account, ...nextAccount } : account);
};

export default function App() {
  const [moduleAttempt,setModuleAttempt]=useState(0);
  const {LandingPage,Dashboard,GisMap,SwineForm,BatchImportModal,PigsRecords,CertificateManager,MessagingCenter,ManageBarangays,ActivityLog,ManageAccounts,ManageLandingPage,ManageRegistryForms,BarangayBiosecurity,PhotoMediaSettings,LogoConfiguration,InterfaceBackgroundConfig,SidebarColorConfig,RegistryFormCustomizer,SwineMarketingAlerts,SwineTakeoffManager,AgentCatalog,AgentAccountView,UserAccountView,ApiConfiguration,DatabaseConfiguration,ASFOrdinanceModule,BiosecurityAssistant,MasterConfigHub}=useMemo(createPageModules,[moduleAttempt]);
  const retryModule=()=>setModuleAttempt(attempt=>attempt+1);
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);
  // After sign-in, download the most used pages in the background so opening them is instant.
  const signedInRole = currentUser?.role;
  useEffect(() => {
    if (!signedInRole) return;
    const pages: Array<() => Promise<unknown>> = [
      () => import('./components/dashboard/Dashboard'),
      () => import('./components/gis/GisMap'),
      () => import('./components/records/PigsRecords'),
      () => import('./components/registry/SwineForm'),
      () => import('./components/messaging/MessagingCenter'),
    ];
    if (signedInRole !== 'agent') pages.push(() => import('./components/certificate/CertificateManager'));
    return prefetchModules(pages);
  }, [signedInRole]);
  // A missing file of an older build is handled where a page is actually opened (boundedModule);
  // a failed background prefetch must never reload the page under someone filling in a form.
  const [currentRole, setCurrentRole] = useState<UserRole | 'landing'>('landing');
  const [sessionRestoreComplete, setSessionRestoreComplete] = useState(false);
  const [sessionRestoreError, setSessionRestoreError] = useState(false);
  const [sessionAttempt, setSessionAttempt] = useState(0);
  const sessionEpochRef = useRef(0);
  const isSuperAdmin = currentUser?.role === 'super_admin' || currentRole === 'super_admin';
  const isAdmin = currentUser?.role === 'admin' || currentRole === 'admin' || isSuperAdmin;

  const [activeTab, setActiveTab] = useState<string>(() => tabForPath(window.location.pathname));
  const { language, t } = useLanguage();

  // Path-based routing state for strict URL enforcement (/kamirani, /dashboard, etc.)
  const [currentPath, setCurrentPath] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      return normalizePath(window.location.pathname);
    }
    return '/';
  });

  // Public presentation never signs out an already authenticated staff member.
  const isPublicView = currentPath==='/' || isLegacySuperAdminPath(currentPath) ||
    (isSuperAdminPath(currentPath) && currentUser?.role!=='super_admin');
  const displayRole: UserRole | 'landing' = isPublicView ? 'landing' : currentRole;
  const { fontStyle, colors, roleConfig } = useRoleTheme(displayRole);

  const returnPathRef = useRef(routeTabs[normalizePath(window.location.pathname)] ? safeReturnPath(window.location) : null);

  const navigateTo = (path: string) => {
    if (typeof window !== 'undefined') {
      if (window.location.pathname !== path) {
        window.history.pushState({}, '', path);
      }
      setCurrentPath(normalizePath(path.split(/[?#]/)[0]));
    }
  };

  const [swineList, setSwineList] = useState<SwineRecord[]>(() => storageService.getSwineRecords());
  const [gisSyncStatus, setGisSyncStatus] = useState('SYNCING');
  const [barangays, setBarangays] = useState<Barangay[]>([]);
  const [landingConfig, setLandingConfig] = useState<LandingPageConfig>(() => ({ ...INITIAL_LANDING_CONFIG }));
  const [landingConfigReady, setLandingConfigReady] = useState(false);
  const [accounts, setAccounts] = useState<UserAccount[]>([]);
  const [accountsLoading, setAccountsLoading] = useState(false);
  const [accountsError, setAccountsError] = useState<string | null>(null);
  const accountsRefreshRequestRef = useRef(0);
  const accountsInitialLoadPendingRef = useRef(false);
  const accountsRealtimeChangesRef = useRef<Array<{ eventType: string; new?: Record<string, any>; old?: Record<string, any> }>>([]);
  const [interfaceBg, setInterfaceBg] = useState<BackgroundPhotoConfig | null>(() => {
    try {
      return landingCmsService.getDraftConfig().interfaceBackground || null;
    } catch {
      return null;
    }
  });

  // Modals & Navigation helpers
  const [isBatchModalOpen, setIsBatchModalOpen] = useState(false);
  const [isBackupModalOpen, setIsBackupModalOpen] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  // Entering the registry from the public website always asks for credentials,
  // even if this browser still holds a session (shared/office computers).
  const [credentialPromptRequired, setCredentialPromptRequired] = useState(false);
  const [authModalRole, setAuthModalRole] = useState<UserRole>('admin');
  const [editingSwine, setEditingSwine] = useState<SwineRecord | null>(null);
  const [selectedFarmerForSwine, setSelectedFarmerForSwine] = useState<FarmerSelection | null>(null);
  const [pendingGisCoordinates, setPendingGisCoordinates] = useState<{ latitude: number; longitude: number; barangay?: string } | null>(null);
  const [certificateSwine, setCertificateSwine] = useState<SwineRecord | null>(null);
  const [preselectedTakeoffSwine, setPreselectedTakeoffSwine] = useState<SwineRecord | null>(null);
  const [gisSelectedBarangay, setGisSelectedBarangay] = useState<string | undefined>(undefined);
  const [gisInitialCenter, setGisInitialCenter] = useState<[number, number] | undefined>(undefined);
  const [gisTargetSwineId, setGisTargetSwineId] = useState<string | null>(null);
  const [recordsViewingRecordId, setRecordsViewingRecordId] = useState<string | null>(null);

  const handleViewSwineOnMap = (swine: SwineRecord) => {
    setGisTargetSwineId(swine.id || swine.pigIdTag);
    const matchedBg = barangays.find(
      b => (swine.barangay_id && b.id === swine.barangay_id) ||
           b.name.toLowerCase() === (swine.barangay || '').toLowerCase()
    );
    if (matchedBg) {
      setGisSelectedBarangay(matchedBg.name);
    } else {
      setGisSelectedBarangay(swine.barangay);
    }

    if (swine.latitude && swine.longitude) {
      setGisInitialCenter([swine.latitude, swine.longitude]);
    } else if (matchedBg) {
      setGisInitialCenter([matchedBg.latitude, matchedBg.longitude]);
    }
    handleTabSelect('gis');
  };

  const handleViewSwineRecord = (swine: SwineRecord) => {
    setRecordsViewingRecordId(swine.id || swine.pigIdTag);
    handleTabSelect('records');
  };

  // Counters for Header badges
  const [readyTakeoffCount, setReadyTakeoffCount] = useState<number>(0);
  const [activeAlertsCount, setActiveAlertsCount] = useState<number>(0);

  // Google Maps Platform Quota Defense listener
  const [quotaExceeded, setQuotaExceeded] = useState(false);
  // Accessibility: connect form labels to their fields across every page and pop-up.
  useEffect(() => observeLabelLinking(document.body), []);

  useEffect(() => {
    const handler = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handler);
    return () => window.removeEventListener('gmp-quota-exceeded', handler);
  }, []);

  // Sidebar visibility state: open by default on desktop (>=1024px), closed on mobile/tablet
  const [isSidebarOpen, setIsSidebarOpen] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return window.innerWidth >= 1024;
    }
    return true;
  });

  // Close sidebar on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isSidebarOpen) {
        setIsSidebarOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isSidebarOpen]);

  // Unread messages count
  const [unreadCount, setUnreadCount] = useState<number>(0);

  useEffect(() => {
    let active = true;
    const sessionEpoch = sessionEpochRef.current;
    setSessionRestoreComplete(false);
    setSessionRestoreError(false);
    let verificationTimer:ReturnType<typeof setTimeout>;
    const verification = Promise.race([
      authApi.restoreSession(),
      new Promise<null>((_resolve,reject)=>{verificationTimer=setTimeout(()=>reject(Object.assign(new Error('Session verification timed out.'),{retryable:true})),30000);}),
    ]);
    verification.then(user => {
      if (!active || sessionEpoch !== sessionEpochRef.current) return;
      if (!user || !storageService.getSessionToken()) { storageService.setCurrentUser(null); setSessionRestoreComplete(true); return; }
      storageService.setCurrentUser(user, true);
      setCurrentUser(user);
      setCurrentRole(user.role);
      setSessionRestoreComplete(true);
    }).catch(error => {
      console.error('Unable to restore Supabase Auth profile:', error);
      if (!active || sessionEpoch !== sessionEpochRef.current) return;
      if (error?.retryable) setSessionRestoreError(true);
      else if (!storageService.getSessionToken()) setSessionRestoreComplete(true);
      else setSessionRestoreError(true);
    }).finally(()=>clearTimeout(verificationTimer));
    return () => { active = false; clearTimeout(verificationTimer); };
  }, [sessionAttempt]);

  useEffect(() => {
    if (!sessionRestoreComplete) return;
    const destination=superAdminRouteRedirect(currentPath,currentUser?.role);
    if (!destination) return;
    window.history.replaceState({},'',destination);
    returnPathRef.current=null;
    setIsAuthModalOpen(false);
    setCurrentPath(destination);
    setActiveTab(tabForPath(destination));
  }, [sessionRestoreComplete,currentUser,currentPath]);

  useEffect(() => {
    if (!sessionRestoreComplete || currentUser || currentPath === '/' || currentPath === '/login' || isSuperAdminPath(currentPath)) return;
    if (routeTabs[normalizePath(currentPath)]) {
      returnPathRef.current = safeReturnPath(window.location);
      navigateTo('/login');
      setIsAuthModalOpen(true);
    }
  }, [sessionRestoreComplete,currentUser,currentPath]);

  useEffect(() => {
    if (!supabase) return;
    const {data:{subscription}} = supabase.auth.onAuthStateChange((event,session) => {
      if (event !== 'SIGNED_OUT') return;
      sessionEpochRef.current++;
      setSessionRestoreComplete(true);
      clearConversations();
      storageService.setCurrentUser(null);
      setCurrentUser(null);
      setCurrentRole('landing');
    });
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!sessionRestoreComplete || !currentUser || currentPath !== '/login') return;
    setIsAuthModalOpen(false);
    const destination = returnPathRef.current || (currentUser.role === 'super_admin' ? '/kamirani' : currentUser.role === 'agent' ? '/ready_to_sell' : '/dashboard');
    returnPathRef.current = null;
    navigateTo(destination);
    setActiveTab(tabForPath(destination));
  }, [sessionRestoreComplete,currentUser,currentPath]);

  const refreshAccounts = useCallback(async () => {
    const isUserAdmin = currentUser?.role === 'super_admin' || currentUser?.role === 'admin';
    if (!isUserAdmin) {
      accountsRefreshRequestRef.current += 1;
      accountsInitialLoadPendingRef.current = false;
      accountsRealtimeChangesRef.current = [];
      setAccounts([]);
      setAccountsLoading(false);
      setAccountsError(null);
      return;
    }

    const requestId = ++accountsRefreshRequestRef.current;
    if (!accountsInitialLoadPendingRef.current) accountsRealtimeChangesRef.current = [];
    accountsInitialLoadPendingRef.current = true;
    setAccountsLoading(true);
    try {
      const recordList = await accountsApi.getAll();
      if (requestId !== accountsRefreshRequestRef.current) return;
      const loadedAccounts = recordList.map(record => normalizeAccountRecord(record)).filter((record): record is UserAccount => Boolean(record));
      const pendingChanges = accountsRealtimeChangesRef.current;
      setAccounts(pendingChanges.reduce(applyAccountRealtimeChange, loadedAccounts));
      accountsRealtimeChangesRef.current = [];
      setAccountsError(null);
    } catch (error) {
      console.error('Unable to refresh user accounts from database:', error);
      if (requestId !== accountsRefreshRequestRef.current) return;
      setAccountsError('Unable to load accounts.');
    } finally {
      if (requestId === accountsRefreshRequestRef.current) {
        accountsInitialLoadPendingRef.current = false;
        accountsRealtimeChangesRef.current = [];
        setAccountsLoading(false);
      }
    }
  }, [currentUser?.role]);

  const refreshAllData = async () => {
    setLandingConfig({
      ...INITIAL_LANDING_CONFIG,
      ...storageService.getLandingConfig(),
      socialPosts: storageService.getLandingConfig().socialPosts || INITIAL_LANDING_CONFIG.socialPosts,
    });
    // Anonymous landing pages must not request protected registry endpoints.
    if (!currentUser) {
      setSwineList([]);
      setBarangays([]);
      setUnreadCount(0);
      setReadyTakeoffCount(0);
      return;
    }

    if (currentUser && storageService.getSessionToken()) {
      try {
        await storageService.refreshRegistryFormSchemaFromCloud();
      } catch (error) {
        console.error('Unable to refresh registry form from database:', error);
      }
    }

    // Ask the registry sync loop to re-read swine records now (imports and edits must not wait
    // for the 30-second poll when Supabase Realtime is unavailable).
    window.dispatchEvent(new Event('da_registry_refresh_requested'));

    try {
      setBarangays(await barangaysApi.getAll());
    } catch (error) {
      console.error('Unable to refresh barangays from database:', error);
      setBarangays([]);
    }


    const msgs = storageService.getMessages();
    const currUser = storageService.getCurrentUser();
    const unread = msgs.filter(m => {
      const isRead = m.isRead || (currUser?.id && m.readBy?.includes(currUser.id));
      if (isRead) return false;
      if (currUser?.role === 'admin') return true;
      const targetBg = (m.recipientBarangay || m.targetBarangay || 'all').toLowerCase();
      const userBg = (currUser?.assignedBarangay || '').toLowerCase();
      if (currUser?.role === 'focal' && userBg) {
        return targetBg === 'all' || targetBg === userBg;
      }
      return false;
    }).length;
    setUnreadCount(unread);

    // Badges for Takeoff & Marketing Alerts
    const readyPigs = storageService.getSwineRecords().filter(s => {
      if (s.isArchived || !s.readyToSell) return false;
      if (currUser?.role === 'focal' && currUser.assignedBarangay) {
        return (s.barangay || '').toLowerCase() === currUser.assignedBarangay.toLowerCase();
      }
      return true;
    });
    setReadyTakeoffCount(readyPigs.length);

    const alerts = storageService.getMarketingAlerts().filter(a => a.isActive);
    setActiveAlertsCount(alerts.length);
  };

  useEffect(() => {
    let active = true;
    const syncLandingConfig = async () => {
      try {
        const next = await landingCmsService.loadPublishedConfig();
        const nextConfig = next as any;
        if (active) {
          setLandingConfig({
            ...INITIAL_LANDING_CONFIG,
            ...nextConfig,
            socialPosts: Array.isArray(nextConfig.socialPosts) ? nextConfig.socialPosts : INITIAL_LANDING_CONFIG.socialPosts,
            headerTitle: nextConfig.headerTitle || INITIAL_LANDING_CONFIG.headerTitle,
            headerSubtitle: nextConfig.headerSubtitle || INITIAL_LANDING_CONFIG.headerSubtitle,
            welcomeMessage: nextConfig.welcomeMessage || INITIAL_LANDING_CONFIG.welcomeMessage,
            heroBannerUrl: nextConfig.heroBannerUrl || INITIAL_LANDING_CONFIG.heroBannerUrl,
          });
        }
      } catch (error) {
        console.warn('Using the current published landing config while the latest CMS payload loads.', error);
      } finally {
        if (active) {
          setLandingConfigReady(true);
        }
      }
    };

    void syncLandingConfig();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    refreshAllData();
  }, [currentRole, currentUser]);

  useEffect(() => {
    if (!currentUser || !storageService.getSessionToken()) return;
    storageService.refreshRegistryFormSchemaFromCloud().catch(error => {
      console.error('Unable to refresh registry schema from database:', error);
    });
  }, [currentUser]);

  useEffect(() => {
    const handleSwineUpdate = (e: Event) => {
      const customEvt = e as CustomEvent<SwineRecord[]>;
      if (customEvt?.detail) {
        setSwineList(customEvt.detail);
      }
    };
    window.addEventListener('swine_records_updated', handleSwineUpdate);
    return () => window.removeEventListener('swine_records_updated', handleSwineUpdate);
  }, []);

  useEffect(() => {
    setReadyTakeoffCount(swineList.filter(record => !record.isArchived &&
      (record.readyToSell || record.status === 'ready_to_sell') &&
      !['sold', 'deceased'].includes(String(record.status).toLowerCase()) &&
      (currentUser?.role !== 'focal' || record.barangay?.toLowerCase() === currentUser.assignedBarangay?.toLowerCase())).length);
  }, [swineList, currentUser?.role, currentUser?.assignedBarangay]);

  useEffect(() => {
    if (!currentUser) return;
    let active = true;
    setSwineList(storageService.getSwineRecords());
    void storageService.hydrateSwineCache().then(() => {
      if (!active) return;
      const cached = storageService.getSwineRecords();
      if (cached.length) setSwineList(previous => previous.length ? previous : cached);
    });
    let realtime = false;
    let debounce: ReturnType<typeof setTimeout> | undefined;
    const refreshQueue = createCoalescedRefresh(async () => {
      if (!active) return;
      if (storageService.isEffectiveOffline()) {
        setSwineList(storageService.getSwineRecords());
        setGisSyncStatus('OFFLINE/CACHED');
        return;
      }
      setGisSyncStatus('SYNCING');
      try {
        const { records } = await storageService.fetchAllVisibleSwineRecords();
        if (active) setGisSyncStatus(records.some(record => record.isSynced === false) ? 'SYNCING / PENDING CHANGES' : realtime ? 'LIVE' : 'ONLINE / POLLING');
      } catch {
        if (active) setGisSyncStatus('CACHED / RETRYING');
      }
    });
    const refresh = () => refreshQueue.request();
    const schedule = () => {
      clearTimeout(debounce);
      // Bursts of realtime events (imports, bulk edits) become one refresh.
      debounce = setTimeout(() => void refresh(), 1200);
    };
    const visibility = () => { if (document.visibilityState === 'visible') schedule(); };
    const localChange = (event: Event) => {
      if (!(event as Event & {registrySnapshot?: boolean}).registrySnapshot) schedule();
    };
    const offline = () => setGisSyncStatus('OFFLINE/CACHED');
    const syncStatus = (event: Event) => {
      const status = (event as CustomEvent).detail;
      if (status?.state === 'SYNCING') setGisSyncStatus('SYNCING');
      if (status?.state === 'SYNCED') schedule();
      if (status?.state === 'OFFLINE') offline();
    };
    let swineChannel: ReturnType<NonNullable<typeof supabase>['channel']> | null = null;
    let checkingCapability = false;
    const ensureRealtime = async () => {
      if (!supabase || !active || checkingCapability || storageService.isEffectiveOffline()) return;
      checkingCapability = true;
      try {
        const supported = await swineApi.getRealtimeCapability();
        if (!active) return;
        if (!supported) {
          realtime = false;
          if (swineChannel) { void supabase.removeChannel(swineChannel); swineChannel = null; }
          return;
        }
        if (swineChannel) return;
        // Only invalidate: the backend reauthorizes every snapshot.
        swineChannel = supabase.channel(`swine-records-realtime-${currentUser.id}`)
          .on('postgres_changes', { event: '*', schema: 'public', table: 'swine_records' }, schedule)
          .subscribe(status => {
            if (!active) return;
            realtime = status === 'SUBSCRIBED';
            if (realtime || ['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'].includes(status)) schedule();
          });
      } finally { checkingCapability = false; }
    };
    void ensureRealtime();
    // Poll even with Realtime: deletes, policy changes and missed events need reconciliation.
    // With Realtime connected a slow reconciliation is enough; without it, poll every 30 s.
    let lastPoll = Date.now();
    const poll = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      if (realtime && Date.now() - lastPoll < 120000) return;
      lastPoll = Date.now();
      void ensureRealtime(); void refresh();
    }, 30000);
    window.addEventListener('swine_records_updated', localChange);
    window.addEventListener('da_registry_refresh_requested', schedule);
    window.addEventListener('online', schedule);
    window.addEventListener('offline', offline);
    window.addEventListener('da_connectivity_change', schedule);
    window.addEventListener('da_sync_status_updated', syncStatus);
    document.addEventListener('visibilitychange', visibility);
    void refresh();
    return () => {
      active = false;
      refreshQueue.cancel();
      clearTimeout(debounce);
      clearInterval(poll);
      window.removeEventListener('swine_records_updated', localChange);
      window.removeEventListener('da_registry_refresh_requested', schedule);
      window.removeEventListener('online', schedule);
      window.removeEventListener('offline', offline);
      window.removeEventListener('da_connectivity_change', schedule);
      window.removeEventListener('da_sync_status_updated', syncStatus);
      document.removeEventListener('visibilitychange', visibility);
      if (swineChannel) void supabase?.removeChannel(swineChannel);
    };
  }, [currentUser?.id, currentUser?.role, currentUser?.assignedBarangay]);

  const accountsPageOpen = activeTab === 'accounts' && (currentUser?.role === 'admin' || currentUser?.role === 'super_admin');
  useEffect(() => {
    if (!accountsPageOpen) {
      accountsRefreshRequestRef.current += 1;
      accountsInitialLoadPendingRef.current = false;
      accountsRealtimeChangesRef.current = [];
      setAccounts([]);
      setAccountsLoading(false);
      setAccountsError(null);
      return;
    }
    if (!supabase) {
      setAccounts([]);
      setAccountsError('Supabase Realtime is unavailable.');
      setAccountsLoading(false);
      return;
    }

    let active = true;
    let lastStatus: string | null = null;
    setAccountsLoading(true);
    setAccountsError(null);
    accountsRealtimeChangesRef.current = [];
    const usersChannel = supabase.channel('user-accounts-realtime');
    usersChannel
      .on('postgres_changes', { event: '*', schema: 'public', table: 'users' }, (payload: any) => {
        if (!isSuperAdmin && payload.new?.role === 'super_admin') {
          const protectedId = String(payload.new.id || '');
          setAccounts(current => current.filter(account => account.id !== protectedId));
          return;
        }
        if (accountsInitialLoadPendingRef.current) accountsRealtimeChangesRef.current.push(payload);
        setAccounts(current => applyAccountRealtimeChange(current, payload));
      })
      .subscribe(status => {
        if (!active) return;
        if (status === 'SUBSCRIBED' && lastStatus !== 'SUBSCRIBED') {
          setAccountsError(null);
          void refreshAccounts();
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setAccountsError(`Unable to subscribe to account changes (${status}).`);
          setAccountsLoading(false);
        }
        lastStatus = status;
      });

    return () => {
      active = false;
      accountsRefreshRequestRef.current += 1;
      accountsInitialLoadPendingRef.current = false;
      accountsRealtimeChangesRef.current = [];
      void supabase.removeChannel(usersChannel);
    };
  }, [accountsPageOpen, currentUser?.id, isSuperAdmin, refreshAccounts]);

  const handleAccountUpsert = useCallback((account: UserAccount) => {
    if (currentUser?.role !== 'super_admin' && account.role === 'super_admin') return;
    const change = { eventType: 'UPDATE', new: account as unknown as Record<string, any> };
    if (accountsInitialLoadPendingRef.current) accountsRealtimeChangesRef.current.push(change);
    setAccounts(current => applyAccountRealtimeChange(current, change));
  }, [currentUser?.role]);

  const handleAccountDelete = useCallback((accountId: string) => {
    const change = { eventType: 'DELETE', old: { id: accountId } };
    if (accountsInitialLoadPendingRef.current) accountsRealtimeChangesRef.current.push(change);
    setAccounts(current => current.filter(account => account.id !== accountId));
  }, []);

  useEffect(() => {
    const handleCmsUpdate = (e: Event) => {
      const customEvt = e as CustomEvent;
      const config = customEvt?.detail || landingCmsService.getDraftConfig();
      if (config?.interfaceBackground) {
        setInterfaceBg(config.interfaceBackground);
      }
    };
    window.addEventListener('da_landing_cms_updated', handleCmsUpdate);
    window.addEventListener('da_landing_draft_updated', handleCmsUpdate);
    return () => {
      window.removeEventListener('da_landing_cms_updated', handleCmsUpdate);
      window.removeEventListener('da_landing_draft_updated', handleCmsUpdate);
    };
  }, []);

  // Synchronize browser URL paths with active application state & tab navigation
  useEffect(() => {
    const syncRouteWithState = () => {
      const rawPath = typeof window !== 'undefined' ? window.location.pathname : '/';
      const path = rawPath.toLowerCase().replace(/\/$/, '') || '/';
      setCurrentPath(path);

      if (path === '/kamirani') {
        setActiveTab('dashboard');
        return;
      }

      if (path === '/login') {
        if (!storageService.getCurrentUser()) {
          setIsAuthModalOpen(true);
        }
        return;
      }

      setActiveTab(tabForPath(path));
    };

    syncRouteWithState();
    window.addEventListener('popstate', syncRouteWithState);
    return () => window.removeEventListener('popstate', syncRouteWithState);
  }, []);

  const handleSelectRole = (role: UserRole | 'landing', _specificUser?: UserAccount) => {
    if (role === 'landing') {
      setCurrentRole('landing');
      setCurrentUser(null);
      storageService.setCurrentUser(null as any);
      navigateTo('/');
      return;
    }
    const token = storageService.getSessionToken();
    if (!token || !currentUser || isPublicView) {
      handleOpenLogin(role);
      return;
    }
    setCurrentRole(currentUser.role);
    if (currentUser.role === 'super_admin') {
      navigateTo('/kamirani');
      setActiveTab('dashboard');
    } else {
      navigateTo(currentUser.role === 'agent' ? '/ready_to_sell' : '/dashboard');
      setActiveTab(currentUser.role === 'agent' ? 'ready_to_sell' : 'dashboard');
    }
  };

  const handleLogout = () => {
    clearConversations();
    void authApi.logout();
    setCurrentRole('landing');
    setCurrentUser(null);
    storageService.setCurrentUser(null as any);
    void storageService.clearSensitiveLocalData();
    navigateTo('/');
  };

  const handleOpenLogin = (role: UserRole = 'admin') => {
    // Inside the workspace a verified session may switch views; from the public
    // website (landing page) the registry is never opened without signing in.
    if (currentUser && storageService.getSessionToken() && !isPublicView) { handleSelectRole(currentUser.role); return; }
    setAuthModalRole(role);
    setIsAuthModalOpen(true);
    if (currentUser) {
      setCredentialPromptRequired(true);
      return; // stay on the public page; /login would render the workspace behind the dialog
    }
    if (currentPath === '/' || currentPath === '') {
      navigateTo('/login');
    }
  };

  const handleLoginSuccess = (user: UserAccount) => {
    if (currentUser && currentUser.id !== user.id) {
      clearConversations();
      void storageService.clearSensitiveLocalData();
    }
    setCredentialPromptRequired(false);
    setCurrentUser(user);
    setCurrentRole(user.role);
    storageService.setCurrentUser(user, true);
    setIsAuthModalOpen(false);
    if (returnPathRef.current) {
      const destination = returnPathRef.current;
      returnPathRef.current = null;
      navigateTo(destination);
      setActiveTab(tabForPath(destination));
      return;
    }
    if (user.role === 'super_admin') {
      navigateTo('/kamirani');
      setActiveTab('dashboard');
    } else {
      navigateTo(user.role === 'agent' ? '/ready_to_sell' : '/dashboard');
      setActiveTab(user.role === 'agent' ? 'ready_to_sell' : 'dashboard');
    }
  };

  const handleTabSelect = (tab: string) => {
    if (tab === 'add_swine' && activeTab !== 'add_swine') {
      setEditingSwine(null);
    }
    setActiveTab(tab);

    if (isSuperAdmin) {
      if (tab === 'landing_manager') navigateTo('/kamirani/landing-page-cms');
      else if (tab === 'sidebar_color') navigateTo('/kamirani/sidebar-configuration');
      else if (tab === 'api_config') navigateTo('/kamirani/api-configuration');
      else if (tab === 'database_config') navigateTo('/kamirani/database-configuration');
      else if (tab === 'accounts') navigateTo('/kamirani/user-accounts');
      else if (tab === 'form_customizer') navigateTo('/admin/registry-form-customization');
      else if (tab === 'system_appearance') navigateTo('/kamirani/system-appearance');
      else if (tab === 'role_page_config') navigateTo('/kamirani/role-page-configuration');
      else if (tab === 'feature_config') navigateTo('/kamirani/feature-configuration');
      else if (tab === 'component_config') navigateTo('/kamirani/component-configuration');
      else if (tab === 'chatbot_config') navigateTo('/kamirani/chatbot-configuration');
      else if (tab === 'typography_config') navigateTo('/kamirani/typography');
      else if (tab === 'branding_config') navigateTo('/kamirani/branding');
      else if (tab === 'layout_config') navigateTo('/kamirani/layout');
      else if (tab === 'version_history') navigateTo('/kamirani/version-history');
      else if (tab === 'audit_logs') navigateTo('/kamirani/audit-logs');
      else if (tab === 'dashboard') navigateTo('/kamirani');
      else navigateTo(`/${tab}`);
    } else if (isAdmin) {
      if (tab === 'landing_manager') navigateTo('/admin/landing-page-cms');
      else if (tab === 'form_customizer') navigateTo('/admin/registry-form-customization');
      else if (tab === 'accounts') navigateTo('/admin/user-accounts');
      else if (tab === 'dashboard') navigateTo('/dashboard');
      else navigateTo(`/${tab}`);
    } else {
      navigateTo(`/${tab}`);
    }
  };

  // Navigations from records
  const handleEditSwine = (swine: SwineRecord) => {
    // Tab navigation clears a new-registration draft; install the edit record afterward.
    handleTabSelect('add_swine');
    setEditingSwine(swine);
  };

  const handleIssueCertificateForSwine = (swine: SwineRecord) => {
    // A fresh object each time, so choosing the same swine again reopens the certificate form.
    setCertificateSwine({ ...swine });
    handleTabSelect('certificate');
  };
  // The request is used once: returning to Print Official Reports later must not reopen the form.
  useEffect(() => {
    if (activeTab !== 'certificate' && certificateSwine) setCertificateSwine(null);
  }, [activeTab, certificateSwine]);

  if (!sessionRestoreComplete) {
    return (
      <div className="min-h-screen bg-stone-950 flex items-center justify-center text-stone-200 text-sm" role="status">
        {sessionRestoreError ? <div>{t('session_unavailable','Session verification is temporarily unavailable. Please retry.')} <button type="button" onClick={()=>setSessionAttempt(attempt=>attempt+1)} className="underline">{t('ui.Retry','Retry')}</button></div> : t('session_restoring', 'Restoring secure session...')}
      </div>
    );
  }

  // Only the entry route offers sign-in; the session gate above prevents dashboard flashes.
  if (currentPath === '/kamirani' && !currentUser) {
    return <SuperAdminAuth onSuccess={handleLoginSuccess} onReturnToNormalPortal={() => {
      returnPathRef.current = null;
      navigateTo('/');
    }} />;
  }

  // Do not paint the public page between an expired protected session and /login.
  if (!currentUser && currentPath!=='/' && currentPath!=='/login' && !isSuperAdminPath(currentPath) && routeTabs[currentPath]) {
    return <div role="status" className="min-h-screen flex items-center justify-center text-sm text-stone-600">Opening sign-in for your requested page...</div>;
  }

  if (displayRole === 'landing' && !landingConfigReady) {
    return (
      <div className="min-h-screen bg-stone-100 text-stone-900">
        <div className="mx-auto max-w-7xl px-4 py-8 md:px-8">
          <div className="animate-pulse rounded-3xl border border-stone-200 bg-white/80 shadow-sm">
            <div className="h-20 w-full rounded-t-3xl bg-stone-200" />
            <div className="grid gap-6 p-6 md:grid-cols-[1.2fr_0.8fr] md:p-10">
              <div className="space-y-4">
                <div className="h-5 w-32 rounded-full bg-stone-200" />
                <div className="h-14 w-3/4 rounded-xl bg-stone-200" />
                <div className="h-4 w-full rounded bg-stone-200" />
                <div className="h-4 w-5/6 rounded bg-stone-200" />
                <div className="flex gap-3 pt-4">
                  <div className="h-12 w-36 rounded-lg bg-stone-200" />
                  <div className="h-12 w-28 rounded-lg bg-stone-200" />
                </div>
              </div>
              <div className="h-80 rounded-2xl bg-stone-200" />
            </div>
          </div>
        </div>
      </div>
    );
  }


  return (
    <div
      style={fontStyle}
      lang={language}
      className={`${displayRole === 'landing' ? 'min-h-dvh' : 'h-dvh max-h-dvh overflow-hidden'} app-shell ${displayRole === 'landing' ? 'public-shell' : 'workspace-shell'} bg-slate-100 text-stone-900 flex flex-col font-sans antialiased selection:bg-emerald-200 relative`}
    >
      {/* Connected Interface Background Layer - Exclusively for Public Landing View */}
      {interfaceBg?.imageUrl && interfaceBg.enabled !== false && displayRole === 'landing' && (
        <div
          className={`fixed inset-0 pointer-events-none z-0 ${interfaceBg.fixed !== false ? 'attachment-fixed' : ''}`}
          style={{
            backgroundImage: `url(${interfaceBg.imageUrl})`,
            backgroundPosition: interfaceBg.position || 'center',
            backgroundSize: interfaceBg.fit || 'cover',
            backgroundRepeat: interfaceBg.repeat || 'no-repeat',
            filter: `brightness(${(interfaceBg.brightness ?? 100) / 100}) blur(${interfaceBg.blur ?? 0}px)`,
          }}
        >
          <div
            className="absolute inset-0"
            style={{
              backgroundColor: interfaceBg.overlayColor || '#064e3b',
              opacity: Math.min(0.94, ((interfaceBg.overlayOpacity ?? 35) / 100) + 0.35),
            }}
          />
        </div>
      )}

      {/* Offline Status & Sync Alert */}
      <OfflineBanner onSyncComplete={refreshAllData} />
      <ToastHost />

      {/* Google Maps Platform Quota Exceeded Sticky Notice */}
      {quotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {/* Main Responsive Header */}
      <Header
        currentUser={isPublicView ? null : currentUser}
        currentRole={displayRole}
        onSelectRole={handleSelectRole}
        activeTab={displayRole === 'agent' && ['dashboard','takeoff'].includes(activeTab) ? 'ready_to_sell' : activeTab}
        onSelectTab={handleTabSelect}
        unreadCount={unreadCount}
        onOpenMessages={() => handleTabSelect('messages')}
        onLogout={handleLogout}
        onOpenBackupModal={() => setIsBackupModalOpen(true)}
        onOpenLogin={() => handleOpenLogin('admin')}
        readyTakeoffCount={readyTakeoffCount}
        activeAlertsCount={activeAlertsCount}
        isSidebarOpen={isSidebarOpen}
        onToggleSidebar={() => setIsSidebarOpen(prev => !prev)}
      />

      <a className="skip-navigation" href="#main-content">Skip to main content</a>

      {/* Main Layout Container with Desktop Locked-In Docked Sidebar & Mobile Drawer */}
      <div className="flex-1 min-h-0 flex overflow-hidden relative">
        {/* Desktop Sidebar (Toggleable via left hamburger menu button) */}
        {displayRole !== 'landing' && isSidebarOpen && (
          <aside className="hidden lg:flex flex-col w-64 xl:w-72 shrink-0 border-r border-transparent bg-transparent z-20 h-full overflow-hidden transition-all duration-200">
            <Sidebar
              currentUser={currentUser}
              currentRole={displayRole}
              activeTab={displayRole === 'agent' && ['dashboard','takeoff'].includes(activeTab) ? 'ready_to_sell' : activeTab}
              onSelectTab={handleTabSelect}
              onSelectRole={handleSelectRole}
              unreadCount={unreadCount}
              readyTakeoffCount={readyTakeoffCount}
              onLogout={handleLogout}
              onClose={() => {}}
              onOpenLogin={() => handleOpenLogin('admin')}
            />
          </aside>
        )}

        {/* Mobile Slide-in Drawer (Only on mobile/tablet <lg when opened via menu toggle) */}
        {isSidebarOpen && displayRole !== 'landing' && (
          <div className="lg:hidden fixed inset-0 z-50 flex pointer-events-auto">
            {/* Clickable Backdrop - closes drawer cleanly */}
            <div
              className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs transition-opacity cursor-pointer"
              onClick={() => setIsSidebarOpen(false)}
              aria-label="Close navigation menu"
            />
            <div className="relative w-72 sm:w-80 max-w-[85vw] h-full bg-transparent shadow-2xl z-10 flex flex-col overflow-hidden animate-in slide-in-from-left duration-200">
              <Sidebar
                currentUser={currentUser}
                currentRole={displayRole}
                activeTab={displayRole === 'agent' && ['dashboard','takeoff'].includes(activeTab) ? 'ready_to_sell' : activeTab}
                onSelectTab={tab => {
                  handleTabSelect(tab);
                  setIsSidebarOpen(false);
                }}
                onSelectRole={role => {
                  handleSelectRole(role);
                  setIsSidebarOpen(false);
                }}
                unreadCount={unreadCount}
                readyTakeoffCount={readyTakeoffCount}
                onLogout={() => {
                  handleLogout();
                  setIsSidebarOpen(false);
                }}
                onClose={() => setIsSidebarOpen(false)}
                onOpenLogin={() => {
                  handleOpenLogin('admin');
                  setIsSidebarOpen(false);
                }}
              />
            </div>
          </div>
        )}

        {/* Main Dashboard Viewport - ALWAYS fully visible, bright, solid administrative canvas */}
        <main
          id="main-content"
          data-page={activeTab}
          tabIndex={-1}
          style={{
            backgroundColor: displayRole !== 'landing' && colors?.backgroundColor ? colors.backgroundColor : undefined,
          }}
          className="flex-1 min-h-0 w-full min-w-0 overflow-y-auto text-stone-900 relative"
        >
          <ModuleBoundary key={`${currentPath}:${moduleAttempt}`} retry={retryModule}><Suspense fallback={<ModuleLoader retry={retryModule}/>}>
            {displayRole === 'landing' ? (
          <LandingPage
            swineList={swineList}
            barangays={barangays}
            config={landingConfig}
            accounts={accounts}
            onSelectRole={handleSelectRole}
            onNavigateTab={handleTabSelect}
            onOpenLogin={() => handleOpenLogin('admin')}
          />
        ) : !canAccessTab(displayRole,activeTab) ? <AccessDenied403 moduleName={activeTab.replaceAll('_',' ')} onBackToDashboard={()=>handleTabSelect('dashboard')} /> : displayRole === 'agent' ? (
          activeTab === 'gis' ? (
            <div className="p-4 sm:p-6 w-full">
              <GisMap syncStatus={gisSyncStatus} swineList={swineList} barangays={barangays} currentUser={currentUser} currentRole="agent" onViewSwineRecord={handleViewSwineRecord} />
            </div>
          ) : activeTab === 'messages' ? (
            <MessagingCenter
              barangays={barangays}
              currentUser={currentUser}
              onRefreshBadge={refreshAllData}
            />
          ) : activeTab === 'account' ? (
            <AgentAccountView
              currentUser={currentUser}
              onLogout={handleLogout}
            />
          ) : (
            <AgentCatalog
              swineList={swineList}
              barangays={barangays}
            />
          )
        ) : (
          /* Admin or Focal Person Tabs */
          <>
            {activeTab === 'dashboard' && (
              <Dashboard
                swineList={swineList}
                barangays={barangays}
                currentUser={currentUser}
                currentRole={displayRole}
                onNavigateTab={handleTabSelect}
                onAddSwine={() => {
                  setEditingSwine(null);
                  handleTabSelect('add_swine');
                }}
                onOpenBatchModal={() => setIsBatchModalOpen(true)}
              />
            )}

            {activeTab === 'takeoff' && (
              <SwineTakeoffManager
                swineList={swineList}
                barangays={barangays}
                currentUser={currentUser}
                initialSelectedSwine={preselectedTakeoffSwine}
                onRefresh={refreshAllData}
                onNavigateBack={() => handleTabSelect('records')}
              />
            )}

            {activeTab === 'biosecurity' && (
              <BarangayBiosecurity
                barangays={barangays}
                swineList={swineList}
                currentUser={currentUser}
                currentRole={displayRole}
                onRefresh={refreshAllData}
              />
            )}

            {activeTab === 'marketing_alerts' && (
              <SwineMarketingAlerts
                swineList={swineList}
                barangays={barangays}
                currentUser={currentUser}
                onScheduleTakeoff={(swine) => {
                  setPreselectedTakeoffSwine(swine);
                  handleTabSelect('takeoff');
                }}
                onRefresh={refreshAllData}
              />
            )}

            {activeTab === 'gis' && (
              <div className="p-4 sm:p-6 w-full space-y-4">
                <div className="bg-white p-6 rounded-2xl border border-stone-200 shadow-xs space-y-4">
                  <div>
                    <h2 className="text-xl font-extrabold text-stone-900 tracking-tight">
                      Hinunangan Municipal GIS Biosurveillance & Swine Map
                    </h2>
                    <p className="text-xs text-stone-500 mt-1">
                      Satellite & topographical mapping of 40 Hinunangan barangays, ASF risk zones, pig farm density heatmap, and live GPS tracking.
                    </p>
                  </div>
                  <div>
                    <button type="button"
                      onClick={() => {
                        setEditingSwine(null);
                        handleTabSelect('add_swine');
                      }}
                      className="bg-emerald-700 hover:bg-emerald-600 text-white font-bold text-xs px-4 py-2 rounded-xl transition cursor-pointer shadow-sm flex items-center gap-1.5"
                    >
                      + Register Swine with GPS
                    </button>
                  </div>
                </div>

                <GisMap
                  syncStatus={gisSyncStatus}
                  swineList={
                    displayRole === 'focal' && currentUser?.assignedBarangay
                      ? swineList.filter(s => (s.barangay || '').toLowerCase() === (currentUser.assignedBarangay || '').toLowerCase())
                      : swineList
                  }
                  barangays={barangays}
                  selectedBarangay={gisSelectedBarangay || (displayRole === 'focal' ? currentUser?.assignedBarangay : undefined)}
                  initialCenter={gisInitialCenter}
                  currentUser={currentUser}
                  currentRole={displayRole}
                  targetSwineId={gisTargetSwineId}
                  onViewSwineRecord={handleViewSwineRecord}
                  onPickLocation={(lat, lng, containingBarangay) => {
                    if (!containingBarangay) return;
                    // Keep standalone GIS in place; Registration uses these exact coordinates when opened explicitly.
                    setPendingGisCoordinates({ latitude: lat, longitude: lng, barangay: containingBarangay });
                  }}
                />
              </div>
            )}

            {activeTab === 'asf_ordinance' && displayRole !== 'focal' && (
              <ASFOrdinanceModule
                barangays={barangays}
                currentUser={currentUser}
                onNavigateTab={handleTabSelect}
              />
            )}

            {activeTab === 'add_swine' && (
              <SwineForm
                barangays={barangays}
                currentUser={currentUser}
                initialData={editingSwine}
                initialFarmer={selectedFarmerForSwine}
                initialCoordinates={pendingGisCoordinates}
                onSuccess={() => {
                  setEditingSwine(null);
                  setSelectedFarmerForSwine(null);
                  setPendingGisCoordinates(null);
                  refreshAllData();
                  handleTabSelect('records');
                }}
                onCancel={() => {
                  setEditingSwine(null);
                  setSelectedFarmerForSwine(null);
                  setPendingGisCoordinates(null);
                  handleTabSelect('records');
                }}
                onOpenBatchModal={() => setIsBatchModalOpen(true)}
                onViewOrdinance={() => handleTabSelect('asf_ordinance')}
              />
            )}

            {activeTab === 'records' && (
              <PigsRecords
                swineList={swineList}
                barangays={barangays}
                currentUser={currentUser}
                currentRole={displayRole}
                onEditSwine={handleEditSwine}
                onIssueCertificate={handleIssueCertificateForSwine}
                onViewOnMap={handleViewSwineOnMap}
                initialViewingRecordId={recordsViewingRecordId}
                onAddSwine={farmer => {
                  setEditingSwine(null);
                  setSelectedFarmerForSwine(farmer || null);
                  handleTabSelect('add_swine');
                }}
                onRefresh={refreshAllData}
              />
            )}

            {activeTab === 'certificate' && (
              <CertificateManager
                swineList={swineList}
                barangays={barangays}
                currentUser={currentUser}
                selectedSwineInitial={certificateSwine}
              />
            )}

            {activeTab === 'messages' && (
              <MessagingCenter
                barangays={barangays}
                currentUser={currentUser}
                onRefreshBadge={refreshAllData}
              />
            )}

            {activeTab === 'barangays' && (
              isAdmin ? (
                <ManageBarangays barangays={barangays} onRefresh={refreshAllData} />
              ) : (
                <AccessDenied403
                  onBackToDashboard={() => handleTabSelect('dashboard')}
                  moduleName="Manage Barangays"
                />
              )
            )}

            {activeTab === 'activity_log' && (
              isAdmin ? (
                <ActivityLog />
              ) : (
                <AccessDenied403
                  onBackToDashboard={() => handleTabSelect('dashboard')}
                  moduleName="Activity Log"
                />
              )
            )}

            {activeTab === 'accounts' && (
              (isSuperAdmin || isAdmin) ? (
                <ManageAccounts
                  users={accounts}
                  barangays={barangays}
                  currentUser={currentUser}
                  isLoading={accountsLoading}
                  loadError={accountsError}
                  onAccountUpsert={handleAccountUpsert}
                  onAccountDelete={handleAccountDelete}
                />
              ) : (
                <AccessDenied403
                  onBackToDashboard={() => handleTabSelect('dashboard')}
                  moduleName="User Accounts"
                />
              )
            )}

            {/* Unified Landing Page Settings Hub (Consolidates all landing page settings, background, media library, logos, and social) */}
            {(activeTab === 'landing_manager' ||
              activeTab === 'landing_settings' ||
              activeTab === 'admin_photo_media' ||
              activeTab === 'photo_media' ||
              activeTab === 'admin_logos' ||
              activeTab === 'admin_background' ||
              activeTab === 'admin_social') && (
              canAccessTab(displayRole, activeTab) ? (
                <ManageLandingPage
                  initialTab={
                    activeTab === 'admin_photo_media' || activeTab === 'photo_media'
                      ? 'media_library'
                      : activeTab === 'admin_logos'
                      ? 'logos_branding'
                      : activeTab === 'admin_background'
                      ? 'background'
                      : activeTab === 'admin_social'
                      ? 'social_media'
                      : undefined
                  }
                  onRefresh={refreshAllData}
                />
              ) : (
                <AccessDenied403
                  onBackToDashboard={() => handleTabSelect('dashboard')}
                  moduleName="Landing Page CMS"
                />
              )
            )}

            {/* Theme & Appearance */}
            {activeTab === 'admin_theme' && (
              isSuperAdmin ? (
                <ManageLandingPage onRefresh={refreshAllData} />
              ) : (
                <AccessDenied403
                  onBackToDashboard={() => handleTabSelect('dashboard')}
                  moduleName="Theme & Appearance Settings"
                />
              )
            )}

            {/* Sidebar Color Configuration (SUPER ADMIN ONLY) */}
            {activeTab === 'sidebar_color' && (
              isSuperAdmin ? (
                <SidebarColorConfig
                  onSaved={refreshAllData}
                  onNavigateTab={handleTabSelect}
                />
              ) : (
                <AccessDenied403
                  onBackToDashboard={() => handleTabSelect('dashboard')}
                  moduleName="Sidebar Configuration"
                />
              )
            )}

            {/* My Account (Focal Person & Admin) */}
            {activeTab === 'account' && (
              <UserAccountView
                currentUser={currentUser}
                onLogout={handleLogout}
                onUpdateUser={(updated) => {
                  setCurrentUser(updated);
                  refreshAllData();
                }}
                swineList={swineList}
                barangays={barangays}
              />
            )}

            {/* Registry Form Customization (ADMIN & SUPER ADMIN) */}
            {(activeTab === 'form_customizer' || activeTab === 'form_manager') && (
              isAdmin ? (
                <RegistryFormCustomizer
                  barangays={barangays}
                  onRefresh={refreshAllData}
                  onNavigateTab={handleTabSelect}
                />
              ) : (
                <AccessDenied403
                  onBackToDashboard={() => handleTabSelect('dashboard')}
                  moduleName="Registry Form Customization"
                />
              )
            )}

            {/* API Configuration (SUPER ADMIN ONLY) */}
            {activeTab === 'api_config' && (
              isSuperAdmin ? (
                <ApiConfiguration />
              ) : (
                <AccessDenied403
                  onBackToDashboard={() => handleTabSelect('dashboard')}
                  moduleName="API Configuration"
                />
              )
            )}

            {/* Database Configuration (SUPER ADMIN ONLY) */}
            {activeTab === 'database_config' && (
              isSuperAdmin ? (
                <DatabaseConfiguration />
              ) : (
                <AccessDenied403
                  onBackToDashboard={() => handleTabSelect('dashboard')}
                  moduleName="Database Configuration"
                />
              )
            )}

            {/* Master Configuration Hub (SUPER ADMIN ONLY) */}
            {(activeTab === 'system_appearance' ||
              activeTab === 'role_page_config' ||
              activeTab === 'feature_config' ||
              activeTab === 'component_config' ||
              activeTab === 'chatbot_config' ||
              activeTab === 'nav_config' ||
              activeTab === 'notification_config' ||
              activeTab === 'popup_config' ||
              activeTab === 'button_config' ||
              activeTab === 'typography_config' ||
              activeTab === 'branding_config' ||
              activeTab === 'layout_config' ||
              activeTab === 'version_history' ||
              activeTab === 'audit_logs') && (
              isSuperAdmin ? (
                <div className="p-4 sm:p-6 w-full">
                  <MasterConfigHub
                    initialTab={activeTab}
                    onRefresh={refreshAllData}
                    onNavigateTab={handleTabSelect}
                  />
                </div>
              ) : (
                <AccessDenied403
                  onBackToDashboard={() => handleTabSelect('dashboard')}
                  moduleName="Master System Configuration"
                />
              )
            )}
          </>
        )}
          </Suspense></ModuleBoundary>
      </main>
    </div>

      {/* Batch Import Modal */}
      {isBatchModalOpen && <Suspense fallback={null}>
        <BatchImportModal
          isOpen={isBatchModalOpen}
          onClose={() => setIsBatchModalOpen(false)}
          barangays={barangays}
          currentUser={currentUser}
          onImportComplete={() => {
            refreshAllData();
            handleTabSelect('records');
          }}
        />
      </Suspense>}

      {/* Database Backup & Restore Modal */}
      <BackupModal
        isOpen={isBackupModalOpen}
        onClose={() => setIsBackupModalOpen(false)}
        onDataRestored={refreshAllData}
      />

      {/* Login Authentication Modal */}
      <AuthModal
        isOpen={isAuthModalOpen && (!currentUser || credentialPromptRequired)}
        onClose={() => {
          setIsAuthModalOpen(false);
          setCredentialPromptRequired(false);
          if (currentPath === '/login') {
            navigateTo('/');
          }
        }}
        onLoginSuccess={handleLoginSuccess}
        initialRole={authModalRole}
        sessionExpired={Boolean(returnPathRef.current)}
      />

      {/* Floating DA Hinunangan Biosecurity Assistant */}
      <Suspense fallback={null}>
        <BiosecurityAssistant
          key={`${currentUser?.id || 'public'}:${displayRole}:${currentUser?.assignedBarangay || ''}`}
          currentUser={isPublicView ? null : currentUser}
          currentRole={displayRole}
          onNavigateTab={handleTabSelect}
          swineList={swineList}
          barangays={barangays}
          onRefresh={refreshAllData}
          onOpenLogin={() => setIsAuthModalOpen(true)}
        />
      </Suspense>
    </div>
  );
}
