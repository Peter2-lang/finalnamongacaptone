import {fetchReadBounded} from './readFetch';
import { normalizeRegistrySchema } from '../utils/registryFieldUtils';
import { requestJson } from './http.ts';
import { uploadLegalDocumentDirect } from './directUpload.ts';
import {
  INITIAL_ACCOUNTS,
  INITIAL_BARANGAYS,
  INITIAL_BIOSECURITY_AUDITS,
  INITIAL_BIOSECURITY_INCIDENTS,
  INITIAL_CERTIFICATE_CONFIG,
  INITIAL_DYNAMIC_FIELDS,
  INITIAL_ISSUED_CERTIFICATES,
  INITIAL_LANDING_CONFIG,
  INITIAL_MARKETING_ALERTS,
  INITIAL_MESSAGES,
  INITIAL_SWINE_RECORDS,
  INITIAL_TAKEOFF_RECORDS,
} from '../data/initialData';
import { ALL_ASF_REGULATIONS } from '../data/asfRegulationsData';
import { INITIAL_CERTIFICATE_TEMPLATES } from '../data/certificateTemplates';
import { DEFAULT_SIDEBAR_THEME, INITIAL_REGISTRY_FORM_SCHEMA } from '../data/initialFormSchema';
import {
  ASFRegulatoryDocument,
  Barangay,
  BarangayBiosecurityAudit,
  BiosecurityIncident,
  CertificateConfig,
  CertificateTemplate,
  DynamicFormField,
  IssuedCertificate,
  LegalSourceAttachment,
  LandingPageConfig,
  MarketingAlert,
  MessageItem,
  OfflineQueueItem,
  RegistryFormField,
  RegistryFormSchema,
  SidebarTheme,
  SwineRecord,
  SwineTakeoffRecord,
  TransmittalLetter,
  UserAccount,
} from '../types';
import { LegalImportHistoryRecord } from '../types/legalImport';
import { indexedDbService } from './indexedDbService';
import { getPhilippineLocalContactDigits, isValidPhilippinePhoneNumber, normalizePhilippinePhoneNumber } from '../utils/registryFieldUtils';
import {
  calculateSwineAge,
  classifyFarmScale,
  getBarangayASFZone,
  getEstimatedWeightRange,
  isValidPigIdTag,
  validateSwineRecordForSave,
} from '../utils/swineRegistryLogic';

const STORAGE_KEYS = {
  SWINE: 'da_hinunangan_swine_records_v1',
  BARANGAYS: 'da_hinunangan_barangays_v1',
  ACCOUNTS: 'da_hinunangan_accounts_v1',
  MESSAGES: 'da_hinunangan_messages_v1',
  CERT_CONFIG: 'da_hinunangan_cert_config_v1',
  CERT_ISSUED: 'da_hinunangan_cert_issued_v1',
  CERT_TEMPLATES: 'da_hinunangan_cert_templates_v2',
  TRANSMITTAL_LETTERS: 'da_hinunangan_transmittal_letters_v1',
  LANDING: 'da_hinunangan_landing_config_v1',
  DYNAMIC_FORM: 'da_hinunangan_dynamic_form_v1',
  OFFLINE_QUEUE: 'da_hinunangan_offline_queue_v1',
  CURRENT_USER: 'da_hinunangan_current_user_v1',
  SIMULATED_OFFLINE: 'da_hinunangan_simulated_offline_v1',
  BIOSECURITY_AUDITS: 'da_hinunangan_biosecurity_audits_v1',
  BIOSECURITY_INCIDENTS: 'da_hinunangan_biosecurity_incidents_v1',
  MARKETING_ALERTS: 'da_hinunangan_marketing_alerts_v1',
  TAKEOFF_RECORDS: 'da_hinunangan_takeoff_records_v1',
  ASF_REGULATIONS: 'da_hinunangan_asf_regulations_v1',
  LEGAL_IMPORT_HISTORY: 'da_hinunangan_legal_import_history_v1',
  SIDEBAR_THEME: 'da_hinunangan_sidebar_theme_v1',
  REGISTRY_FORM_SCHEMA: 'da_hinunangan_registry_form_schema_v1',
  REGISTRY_FORM_SCHEMA_DRAFT: 'da_hinunangan_registry_form_schema_draft_v1',
};

let currentAuthUser: UserAccount | null = null;
let currentAuthToken: string | null = null;

// Safe LocalStorage helpers
const SWINE_SNAPSHOT_KEY = 'swine_registry_snapshot_v2';
let swineMemory: { ownerKey: string; records: SwineRecord[]; signature: string } | null = null;
let swinePersistTimer: ReturnType<typeof setTimeout> | undefined;

function swineOwnerKey(owner: UserAccount | null): string | null {
  return owner ? JSON.stringify([owner.authUserId || owner.id, owner.role, owner.assignedBarangay || owner.barangay_id || '']) : null;
}

function recordSignature(record: SwineRecord): string {
  const r = record as SwineRecord & { updated_at?: string };
  return `${r.id}|${r.updatedAt || r.updated_at || ''}|${r.isSynced === false ? 0 : 1}|${r.isArchived ? 1 : 0}|${r.status || ''}|${r.readyToSell ? 1 : 0}|${r.farmerName || ''}|${r.barangay || ''}`;
}

/** Cheap fingerprint of a snapshot: catches added, removed, edited, archived and pending records. */
function swineSignature(records: SwineRecord[]): string {
  let hash = 2166136261;
  for (const record of records) {
    const text = recordSignature(record);
    for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
    hash = Math.imul(hash ^ 10, 16777619);
  }
  return `${records.length}:${(hash >>> 0).toString(36)}`;
}

function normalizeCachedContacts(stored: SwineRecord[]): SwineRecord[] {
  // Convert stored legacy 09-prefixed contacts to the current canonical +63 representation.
  return stored.map(record => {
    if (record.farmerContact && typeof record.farmerContact === 'string') {
      const digits = record.farmerContact.replace(/\D/g, '');
      if (digits.length === 11 && digits.startsWith('09') && /^9\d{9}$/.test(digits.slice(1))) {
        return { ...record, farmerContact: normalizePhilippinePhoneNumber(digits.slice(1)) };
      }
    }
    return record;
  });
}

/** Writes the snapshot to IndexedDB off the critical path (debounced) and drops the old localStorage copy. */
function persistSwineSnapshot(): void {
  try { localStorage.removeItem(STORAGE_KEYS.SWINE); localStorage.removeItem(`${STORAGE_KEYS.SWINE}:owner`); } catch { /* storage unavailable */ }
  if (typeof window === 'undefined' || !(window as any).indexedDB) return;
  clearTimeout(swinePersistTimer);
  swinePersistTimer = setTimeout(() => {
    const snapshot = swineMemory;
    if (!snapshot) return;
    indexedDbService.put('settings', { key: SWINE_SNAPSHOT_KEY, ownerKey: snapshot.ownerKey, records: snapshot.records }).catch(() => {});
  }, 1500);
}


function getItem<T>(key: string, defaultValue: T): T {
  try {
    const item = localStorage.getItem(key);
    if (!item) return defaultValue;
    return JSON.parse(item) as T;
  } catch (err) {
    console.warn(`Error reading localStorage key "${key}":`, err);
    return defaultValue;
  }
}

function setItem<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.error(`Error writing localStorage key "${key}":`, err);
  }
}

function getSessionAuthorizationHeader(): Record<string, string> {
  return currentAuthToken ? { Authorization: `Bearer ${currentAuthToken}` } : {};
}



export const storageService = {
  // Empty all records utility while keeping all text, accounts, and barangays
  emptyAllRecordsExceptText(): void {
    this.saveSwineRecords([]);
    setItem(STORAGE_KEYS.CERT_ISSUED, []);
    setItem(STORAGE_KEYS.TAKEOFF_RECORDS, []);
    setItem(STORAGE_KEYS.BIOSECURITY_AUDITS, []);
    setItem(STORAGE_KEYS.BIOSECURITY_INCIDENTS, []);
    setItem(STORAGE_KEYS.MARKETING_ALERTS, []);
    const landing = this.getLandingConfig();
    landing.footerLogos = [];
    landing.officialLogos = [];
    landing.mediaItems = [];
    this.saveLandingConfig(landing);
  },

  // Simulated offline mode toggle for testing
  getSimulatedOffline(): boolean {
    return getItem<boolean>(STORAGE_KEYS.SIMULATED_OFFLINE, false);
  },

  setSimulatedOffline(status: boolean): void {
    setItem(STORAGE_KEYS.SIMULATED_OFFLINE, status);
    window.dispatchEvent(new CustomEvent('da_connectivity_change', { detail: { isSimulatedOffline: status } }));
  },

  isEffectiveOffline(): boolean {
    if (this.getSimulatedOffline()) return true;
    return typeof navigator !== 'undefined' && !navigator.onLine;
  },

  // Swine Records
  // The registry snapshot (6,000+ records, ~8 MB) is far over the ~5 MB localStorage limit and
  // serialising it blocked the page on every refresh. It lives in memory, persisted to IndexedDB.
  getSwineRecords(): SwineRecord[] {
    const ownerKey = swineOwnerKey(this.getCurrentUser());
    if (!ownerKey) return [];
    if (swineMemory) return swineMemory.ownerKey === ownerKey ? swineMemory.records.slice() : [];
    // One-time migration from the old localStorage cache.
    if (getItem<string | null>(`${STORAGE_KEYS.SWINE}:owner`, null) !== ownerKey) return [];
    const stored = getItem<SwineRecord[] | null>(STORAGE_KEYS.SWINE, null);
    if (!stored || stored.length === 0) return [];
    const normalized = normalizeCachedContacts(stored);
    swineMemory = { ownerKey, records: normalized, signature: swineSignature(normalized) };
    persistSwineSnapshot();
    return normalized.slice();
  },

  /** Loads the saved registry snapshot from IndexedDB (call before reading the cache at startup). */
  async hydrateSwineCache(): Promise<void> {
    const ownerKey = swineOwnerKey(this.getCurrentUser());
    if (!ownerKey || swineMemory?.ownerKey === ownerKey) return;
    if (typeof window === 'undefined' || !(window as any).indexedDB) return;
    try {
      const saved = await indexedDbService.get<{ key: string; ownerKey: string; records: SwineRecord[] }>('settings', SWINE_SNAPSHOT_KEY);
      if (saved?.ownerKey === ownerKey && Array.isArray(saved.records) && swineOwnerKey(this.getCurrentUser()) === ownerKey && swineMemory?.ownerKey !== ownerKey) {
        const records = normalizeCachedContacts(saved.records);
        swineMemory = { ownerKey, records, signature: swineSignature(records) };
      }
    } catch { /* the cloud refresh fills the cache */ }
  },

  /** True when these records differ from the cached snapshot (used to skip needless re-renders). */
  swineRecordsChanged(records: SwineRecord[]): boolean {
    const ownerKey = swineOwnerKey(this.getCurrentUser());
    return !swineMemory || swineMemory.ownerKey !== ownerKey || swineMemory.signature !== swineSignature(records);
  },

  async fetchSwineRecords(params?: { barangay?: string; search?: string; status?: string; readyToSell?: boolean; isArchived?: boolean; page?: number; perPage?: number }, publish = true): Promise<{ records: SwineRecord[]; total: number }> {
    if (this.isEffectiveOffline()) {
      await this.hydrateSwineCache();
      let records = this.getSwineRecords();

      if (params?.barangay && params.barangay !== 'all') {
        records = records.filter(r =>
          (r.barangay || '').toLowerCase() === params.barangay!.toLowerCase()
        );
      }

      if (params?.status && params.status !== 'all') {
        records = records.filter(r =>
          (r.status || '').toLowerCase() === params.status!.toLowerCase()
        );
      }

      if (params?.readyToSell !== undefined) {
        records = records.filter(
          r => Boolean(r.readyToSell || r.status === 'ready_to_sell') === params.readyToSell
        );
      }

      if (params?.isArchived !== undefined) {
        records = records.filter(
          r => Boolean(r.isArchived) === params.isArchived
        );
      }

      if (params?.search) {
        const q = params.search.toLowerCase();
        records = records.filter(r =>
          (r.pigIdTag || '').toLowerCase().includes(q) ||
          (r.farmerName || '').toLowerCase().includes(q) ||
          (r.barangay || '').toLowerCase().includes(q) ||
          (r.breed || '').toLowerCase().includes(q)
        );
      }

      return { records, total: records.length };
    }

    const requestOwner = JSON.stringify(this.getCurrentUser());
    try {
      const searchParams = new URLSearchParams();

      if (params?.barangay && params.barangay !== 'all') {
        searchParams.set('barangay', params.barangay);
      }

      if (params?.search) {
        searchParams.set('search', params.search);
      }

      if (params?.status && params.status !== 'all') {
        searchParams.set('status', params.status);
      }

      if (params?.readyToSell !== undefined) {
        searchParams.set('readyToSell', String(params.readyToSell));
      }

      if (params?.isArchived !== undefined) {
        searchParams.set('isArchived', String(params.isArchived));
      }

      if (params?.page) {
        searchParams.set('page', String(params.page));
      }

      if (params?.perPage) {
        searchParams.set('per_page', String(params.perPage));
      }

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        ...getSessionAuthorizationHeader(),
      };

      const user = this.getCurrentUser();

      const queryString = searchParams.toString();
      const endpoint = `/api/swine-records${queryString ? `?${queryString}` : ''}`;

      const res = await fetchReadBounded(endpoint, {
        signal:AbortSignal.timeout(25000),
        method: 'GET',
        headers,
      });

      if (!res.ok) {
        const errorText = await res.text().catch(() => '');
        throw new Error(
          `Cloud database request failed (HTTP ${res.status}): ${errorText || res.statusText}`
        );
      }

      const json = await res.json();

      if (!json || json.success !== true || !Array.isArray(json.data)) {
        throw new Error(
          'The cloud database returned an invalid swine-record response.'
        );
      }

      if (requestOwner !== JSON.stringify(this.getCurrentUser())) throw new Error('Registry session changed during retrieval.');
      const records: SwineRecord[] = json.data.map((record:SwineRecord)=>({...record,isSynced:true}));

      // Cache only records that were successfully retrieved from the cloud.
      const changed = publish && this.swineRecordsChanged(records);
      if (publish) this.saveSwineRecords(records);

      if (changed && typeof window !== 'undefined') {
        window.dispatchEvent(
          Object.assign(new CustomEvent('swine_records_updated', {
            detail: records,
          }), { registrySnapshot: true })
        );
      }

      return {
        records,
        total:
          typeof json.total === 'number'
            ? json.total
            : records.length,
      };
    } catch (error) {
      // IMPORTANT: Do not silently fall back to localStorage while online.
      // Supabase/Vercel must remain the authoritative source of truth.
      console.error('Cloud database fetch failed.');
      if (error instanceof Error) throw error;
      throw new Error('Cloud database fetch failed.');
    }
  },

  async fetchAllVisibleSwineRecords(params?: { barangay?: string; search?: string; status?: string; readyToSell?: boolean; page?: number; perPage?: number }): Promise<{ records: SwineRecord[]; total: number }> {
    if (this.isEffectiveOffline()) {
      return this.fetchSwineRecords(params);
    }
    if (this.getCurrentUser()?.role === 'agent') {
      return this.fetchSwineRecords(params);
    }

    const requestOwner = JSON.stringify(this.getCurrentUser());
    const [active, archived] = await Promise.all([
      this.fetchSwineRecords({ ...params, isArchived: false }, false),
      this.fetchSwineRecords({ ...params, isArchived: true }, false),
    ]);
    if (requestOwner !== JSON.stringify(this.getCurrentUser())) throw new Error('Registry session changed during retrieval.');
    const recordsById = new Map<string, SwineRecord>();
    for (const record of [...active.records, ...archived.records]) {
      recordsById.set(record.id, record);
    }
    // A cloud refresh must not overwrite pending local edits or resurrect queued deletes.
    const owner = this.getCurrentUser();
    const queue = await indexedDbService.getPendingSyncQueue();
    const local = new Map<string, SwineRecord>(this.getSwineRecords().map((record: SwineRecord) => [record.id, record]));
    for (const item of queue) {
      if (item.entity !== 'swine' || item.ownerUserId !== (owner?.authUserId || owner?.id)) continue;
      if (item.operation === 'delete') recordsById.delete(item.entityId);
      else {
        const draft = local.get(item.entityId);
        if (draft && (owner?.role !== 'focal' || draft.barangay?.toLowerCase() === owner.assignedBarangay?.toLowerCase()) && owner?.role !== 'agent') {
          recordsById.set(draft.id, {...draft, isSynced: false});
        }
      }
    }
    if (requestOwner !== JSON.stringify(this.getCurrentUser())) throw new Error('Registry session changed during retrieval.');
    const records = Array.from(recordsById.values());
    const changed = this.swineRecordsChanged(records);
    this.saveSwineRecords(records);
    if (changed && typeof window !== 'undefined') {
      window.dispatchEvent(Object.assign(new CustomEvent('swine_records_updated', { detail: records }), { registrySnapshot: true }));
    }
    return { records, total: active.total + archived.total };
  },

  saveSwineRecords(records: SwineRecord[]): void {
    const ownerKey = swineOwnerKey(this.getCurrentUser());
    if (!ownerKey) return;
    const signature = swineSignature(records);
    const previous = swineMemory?.ownerKey === ownerKey ? swineMemory.records : [];
    const unchanged = swineMemory?.ownerKey === ownerKey && swineMemory.signature === signature;
    swineMemory = { ownerKey, records: records.slice(), signature };
    if (unchanged) return;
    persistSwineSnapshot();
    if (typeof window !== 'undefined') {
      // Only records that changed go to the per-record offline store.
      const before = new Map(previous.map(record => [record.id, recordSignature(record)]));
      const changed = records.filter(record => before.get(record.id) !== recordSignature(record));
      if (changed.length) indexedDbService.putBatch('swineRecords', changed).catch(() => {});
    }
  },

  async setSwineArchived(id: string, isArchived: boolean): Promise<{ record: SwineRecord; pendingSync: boolean }> {
    const existing = this.getSwineRecords().find(record => record.id === id);
    if (!existing) throw new Error('Swine record is not available locally. Refresh the records list and try again.');

    const updated: SwineRecord = {
      ...existing,
      isArchived,
      updatedAt: new Date().toISOString(),
    };

    if (this.isEffectiveOffline()) {
      const user = this.getCurrentUser();
      if (!user) throw new Error('Sign in before creating offline archive changes.');
      updated.isSynced = false;
      updated.pendingArchiveSync = true;
      await indexedDbService.enqueueSyncItem(
        'archive',
        'swine',
        id,
        { isArchived },
        2,
        user.authUserId || user.id,
        { record: updated },
      );
      const records = this.getSwineRecords().map(record => record.id === id ? updated : record);
      this.saveSwineRecords(records);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('swine_records_updated', { detail: records }));
      }
      return { record: updated, pendingSync: true };
    }

    const response = await fetchReadBounded(`/api/swine-records/${encodeURIComponent(id)}/archive`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...getSessionAuthorizationHeader() },
      body: JSON.stringify({ isArchived }),
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result?.success) {
      throw new Error(result?.error || `Unable to ${isArchived ? 'archive' : 'restore'} the swine record (HTTP ${response.status}).`);
    }

    const saved: SwineRecord = { ...(result.data || result.record || updated), isSynced: true };
    const records = this.getSwineRecords();
    const index = records.findIndex(record => record.id === id);
    if (index === -1) records.unshift(saved);
    else records[index] = saved;
    this.saveSwineRecords(records);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('swine_records_updated', { detail: records }));
    }
    return { record: saved, pendingSync: false };
  },

  async permanentlyDeleteSwineRecord(id: string): Promise<void> {
    if (this.isEffectiveOffline()) {
      throw new Error('Permanent deletion requires a live connection and cannot be queued offline.');
    }
    const response = await fetchReadBounded(`/api/swine-records/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: getSessionAuthorizationHeader(),
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result?.success) {
      throw new Error(result?.error || `Unable to permanently delete the swine record (HTTP ${response.status}).`);
    }

    const records = this.getSwineRecords().filter(record => record.id !== id);
    this.saveSwineRecords(records);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('swine_records_updated', { detail: records }));
    }
  },

  async saveSwineRecordCloud(record: SwineRecord, isEdit: boolean = false): Promise<SwineRecord> {
    const contactDigits = getPhilippineLocalContactDigits(record.farmerContact);
    if (record.farmerContact && !isValidPhilippinePhoneNumber(record.farmerContact)) {
      throw new Error('Contact number must contain exactly 10 digits after +63 and start with 9 (e.g. +63 912 345 6789).');
    }

    const records = this.getSwineRecords();
    const pigIdTag = (record.pigIdTag || record.earTagNo || '').trim();
    const validation = validateSwineRecordForSave(
      {
        ...record,
        pigIdTag,
      },
      records,
      isEdit ? record.id : undefined
    );
    if (!validation.isValid) {
      throw new Error(validation.errorMessage || 'Invalid swine record data.');
    }

    const ageResult = calculateSwineAge(record.birthDate);
    const safeDays = ageResult.isValid ? ageResult.days : (record.ageDays || 0);
    const safeMonths = ageResult.isValid ? ageResult.months : (record.ageMonths || 0);
    const estimatedWeightKg = getEstimatedWeightRange(safeDays);
    const farmScale = record.farmScale || classifyFarmScale(record.penCapacity || (record.farmType === 'commercial' ? 50 : 5));
    const asfZone = record.asfZone || getBarangayASFZone(record.barangay);

    const fullRecord: SwineRecord = {
      ...record,
      pigIdTag,
      earTagNo: pigIdTag,
      ageDays: safeDays,
      ageMonths: safeMonths,
      estimatedWeightKg,
      actualWeightKg: record.actualWeightKg !== undefined ? record.actualWeightKg : (record.weightKg || null),
      weightKg: record.weightKg || (record.actualWeightKg ? Number(record.actualWeightKg) : 60),
      farmScale,
      asfZone,
      farmerContact: contactDigits ? normalizePhilippinePhoneNumber(contactDigits) : '',
      updatedAt: new Date().toISOString(),
    };

    const isOffline = this.isEffectiveOffline();

    if (!isOffline && typeof fetch !== 'undefined') {
      const user = this.getCurrentUser();
      const headers: Record<string, string> = { 'Content-Type': 'application/json', ...getSessionAuthorizationHeader() };

      const endpoint = isEdit ? `/api/swine/${encodeURIComponent(fullRecord.id)}` : '/api/swine';
      const method = isEdit ? 'PUT' : 'POST';

      const sendRecord = (farmerContact: string) => fetchReadBounded(endpoint, {
        method,
        headers,
        body: JSON.stringify({ ...fullRecord, farmerContact }),
      });

      let res = await sendRecord(fullRecord.farmerContact);
      if (!res.ok && contactDigits && fullRecord.farmerContact !== contactDigits) {
        const errorResponse = await res.clone().json().catch(() => null);
        if (errorResponse?.field === 'farmerContact') {
          res = await sendRecord(contactDigits);
        }
      }

      if (!res.ok) {
        let errMessage = `Cloud database error (HTTP ${res.status})`;
        try {
          const errJson = await res.json();
          if (errJson && errJson.error) {
            errMessage = errJson.error;
          }
        } catch {
          // ignore parsing error
        }
        throw new Error(errMessage);
      }

      const resData = await res.json();
      if (!resData || !resData.success) {
        throw new Error(resData?.error || 'Failed to save record to cloud database.');
      }

      const savedRecord: SwineRecord = resData.data || resData.record;
      if (!savedRecord || typeof savedRecord.id !== 'string') throw new Error('The database did not confirm the saved swine record. Refresh records before retrying.');
      savedRecord.isSynced = true;

      const currentRecords = this.getSwineRecords();
      if (isEdit) {
        const idx = currentRecords.findIndex(r => r.id === savedRecord.id);
        if (idx !== -1) {
          currentRecords[idx] = savedRecord;
        } else {
          currentRecords.unshift(savedRecord);
        }
      } else {
        const existingIdx = currentRecords.findIndex(r => r.id === savedRecord.id || (savedRecord.pigIdTag && r.pigIdTag === savedRecord.pigIdTag));
        if (existingIdx !== -1) {
          currentRecords[existingIdx] = savedRecord;
        } else {
          currentRecords.unshift(savedRecord);
        }
      }

      this.saveSwineRecords(currentRecords);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('swine_records_updated', { detail: currentRecords }));
      }

      return savedRecord;
    }

    // Use the existing durable queue and wait for its IndexedDB transaction.
    fullRecord.isSynced = false;
    const { offlineSyncEngine } = await import('./offlineSyncEngine');
    if (isEdit) await offlineSyncEngine.queueSwineUpdate(fullRecord);
    else await offlineSyncEngine.queueSwineCreate(fullRecord);

    return fullRecord;
  },

  async addSwineRecord(record: SwineRecord): Promise<SwineRecord> {
    return await this.saveSwineRecordCloud(record, false);
  },

  async updateSwineRecord(updated: SwineRecord): Promise<SwineRecord> {
    return await this.saveSwineRecordCloud(updated, true);
  },

  async deleteSwineRecordCloud(id: string): Promise<boolean> {
    await this.setSwineArchived(id, true);
    return true;
  },

  async deleteSwineRecord(id: string): Promise<boolean> {
    return this.deleteSwineRecordCloud(id);
  },

  async deleteSwineRecordsCloud(ids: string[]): Promise<boolean> {
    if (!ids || ids.length === 0) return true;
    await Promise.all(ids.map(id => this.setSwineArchived(id, true)));
    return true;
  },

  async deleteSwineRecords(ids: string[]): Promise<boolean> {
    return this.deleteSwineRecordsCloud(ids);
  },

  async deleteAllSwineRecords(): Promise<void> {
    const activeRecords = this.getSwineRecords().filter(record => !record.isArchived);
    await Promise.all(activeRecords.map(record => this.setSwineArchived(record.id, true)));
  },

  toggleSellStatus(id: string, readyToSell: boolean): void {
    const records = this.getSwineRecords();
    const item = records.find(r => r.id === id);
    if (item) {
      item.readyToSell = readyToSell;
      if (readyToSell && item.status !== 'ready_to_sell') {
        item.status = 'ready_to_sell';
      } else if (!readyToSell && item.status === 'ready_to_sell') {
        item.status = 'healthy';
      }
      this.updateSwineRecord(item);
    }
  },

  markAsSold(id: string): void {
    const records = this.getSwineRecords();
    const item = records.find(r => r.id === id);
    if (item) {
      item.status = 'sold';
      item.readyToSell = false;
      this.updateSwineRecord(item);
    }
  },

  async toggleArchiveStatus(id: string): Promise<void> {
    const records = this.getSwineRecords();
    const item = records.find(r => r.id === id);
    if (item) {
      await this.setSwineArchived(id, !item.isArchived);
    }
  },

  // Barangays
  getBarangays(): Barangay[] {
    const stored = getItem<Barangay[] | null>(STORAGE_KEYS.BARANGAYS, null);
    if (!stored || stored.length < 40) {
      setItem(STORAGE_KEYS.BARANGAYS, INITIAL_BARANGAYS);
      return INITIAL_BARANGAYS;
    }
    // Ensure accurate coordinates from INITIAL_BARANGAYS are preserved
    const updated = stored.map(b => {
      const official = INITIAL_BARANGAYS.find(ib => ib.name.toLowerCase() === b.name.toLowerCase());
      if (official && (b.latitude !== official.latitude || b.longitude !== official.longitude)) {
        return { ...b, latitude: official.latitude, longitude: official.longitude };
      }
      return b;
    });
    return updated;
  },

  saveBarangays(barangays: Barangay[]): void {
    setItem(STORAGE_KEYS.BARANGAYS, barangays);
  },

  // Accounts
  getAccounts(): UserAccount[] {
    const stored = getItem<UserAccount[] | null>(STORAGE_KEYS.ACCOUNTS, null);
    if (!stored || stored.length === 0) {
      setItem(STORAGE_KEYS.ACCOUNTS, INITIAL_ACCOUNTS);
      return INITIAL_ACCOUNTS;
    }
    let changed = false;
    INITIAL_ACCOUNTS.forEach(acc => {
      if (!stored.some(s => s.username === acc.username || s.id === acc.id)) {
        stored.push(acc);
        changed = true;
      }
    });
    if (changed) {
      setItem(STORAGE_KEYS.ACCOUNTS, stored);
    }
    return stored;
  },

  saveAccounts(accounts: UserAccount[]): void {
    setItem(STORAGE_KEYS.ACCOUNTS, accounts);
  },

  saveUserAccount(account: UserAccount): void {
    const list = this.getAccounts();
    const idx = list.findIndex(a => a.id === account.id);
    if (idx >= 0) {
      list[idx] = { ...list[idx], ...account };
    } else {
      list.push(account);
    }
    this.saveAccounts(list);
  },

  deleteUserAccount(id: string): void {
    const list = this.getAccounts().filter(a => a.id !== id);
    this.saveAccounts(list);
  },

  saveBarangay(barangay: Barangay): void {
    const list = this.getBarangays();
    const idx = list.findIndex(b => b.id === barangay.id);
    if (idx >= 0) {
      list[idx] = { ...list[idx], ...barangay };
    } else {
      list.push(barangay);
    }
    this.saveBarangays(list);
  },

  deleteBarangay(id: string): void {
    const list = this.getBarangays().filter(b => b.id !== id);
    this.saveBarangays(list);
  },

  sendMessage(msg: MessageItem): void {
    const item: MessageItem = {
      ...msg,
      targetBarangay: msg.targetBarangay || msg.recipientBarangay || 'all',
      recipientBarangay: msg.recipientBarangay || msg.targetBarangay || 'all',
      isRead: false,
    };
    this.addMessage(item);
  },

  markMessageAsRead(id: string, userId?: string): void {
    const list = this.getMessages();
    const item = list.find(m => m.id === id);
    if (item) {
      item.isRead = true;
      if (userId) {
        if (!item.readBy) item.readBy = [];
        if (!item.readBy.includes(userId)) {
          item.readBy.push(userId);
        }
      }
      this.saveMessages(list);
    }
  },

  exportFullBackup(): any {
    return {
      version: '1.0',
      exportedAt: new Date().toISOString(),
      swine: this.getSwineRecords(),
      barangays: this.getBarangays(),
      accounts: this.getAccounts(),
      messages: this.getMessages(),
      certConfig: this.getCertificateConfig(),
      issuedCertificates: this.getIssuedCertificates(),
      landingConfig: this.getLandingConfig(),
      dynamicFields: this.getDynamicFields(),
      biosecurityAudits: this.getBiosecurityAudits(),
      biosecurityIncidents: this.getBiosecurityIncidents(),
      marketingAlerts: this.getMarketingAlerts(),
      takeoffRecords: this.getTakeoffRecords(),
    };
  },

  restoreFullBackup(data: any): boolean {
    try {
      if (typeof data === 'string') {
        data = JSON.parse(data);
      }
      if (Array.isArray(data.swine)) this.saveSwineRecords(data.swine);
      if (data.barangays) setItem(STORAGE_KEYS.BARANGAYS, data.barangays);
      if (data.accounts) setItem(STORAGE_KEYS.ACCOUNTS, data.accounts);
      if (data.messages) setItem(STORAGE_KEYS.MESSAGES, data.messages);
      if (data.certConfig) setItem(STORAGE_KEYS.CERT_CONFIG, data.certConfig);
      if (data.issuedCertificates) setItem(STORAGE_KEYS.CERT_ISSUED, data.issuedCertificates);
      if (data.landingConfig) setItem(STORAGE_KEYS.LANDING, data.landingConfig);
      if (data.dynamicFields) setItem(STORAGE_KEYS.DYNAMIC_FORM, data.dynamicFields);
      if (data.biosecurityAudits) setItem(STORAGE_KEYS.BIOSECURITY_AUDITS, data.biosecurityAudits);
      if (data.biosecurityIncidents) setItem(STORAGE_KEYS.BIOSECURITY_INCIDENTS, data.biosecurityIncidents);
      if (data.marketingAlerts) setItem(STORAGE_KEYS.MARKETING_ALERTS, data.marketingAlerts);
      if (data.takeoffRecords) setItem(STORAGE_KEYS.TAKEOFF_RECORDS, data.takeoffRecords);
      return true;
    } catch (err) {
      console.error('Failed to restore backup:', err);
      return false;
    }
  },

  getCurrentUser(): UserAccount | null {
    return currentAuthUser;
  },

  setCurrentUser(user: UserAccount | null, preserveSessionToken = false): void {
    const previousUser = this.getCurrentUser();
    if (user && previousUser?.id !== user.id && !preserveSessionToken) {
      currentAuthToken = null;
    }
    currentAuthUser = user;
    if (!user) currentAuthToken = null;
    // Resume device-local queue sync after the application profile and token
    // have both been established. Never sync solely because /api/health works.
    if (user && currentAuthToken && typeof window !== 'undefined') {
      window.dispatchEvent(new Event('da_auth_profile_changed'));
    }
  },

  getSessionToken(): string | null {
    return currentAuthToken;
  },

  setSessionToken(token: string | null): void {
    currentAuthToken = token;
  },

  // Messages
  getMessages(): MessageItem[] {
    const stored = getItem<MessageItem[] | null>(STORAGE_KEYS.MESSAGES, null);
    const raw = stored || [];
    return raw.map(m => ({
      ...m,
      subject: m.subject || m.title || 'Official Advisory',
      title: m.title || m.subject || 'Official Advisory',
      body: m.body || m.content || '',
      content: m.content || m.body || '',
      recipientBarangay: m.recipientBarangay || m.targetBarangay || 'all',
      targetBarangay: m.targetBarangay || m.recipientBarangay || 'all',
      timestamp: m.timestamp || m.createdAt || new Date().toISOString(),
      createdAt: m.createdAt || m.timestamp || new Date().toISOString(),
      priority: m.priority || 'normal',
      senderName: m.senderName || 'Municipal Agriculture Office',
      readBy: m.readBy || [],
      isRead: m.isRead ?? false,
    }));
  },

  saveMessages(messages: MessageItem[]): void {
    setItem(STORAGE_KEYS.MESSAGES, messages);
  },

  addMessage(msg: MessageItem): void {
    const messages = this.getMessages();
    messages.unshift(msg);
    this.saveMessages(messages);

    if (this.isEffectiveOffline()) {
      this.enqueueOfflineAction({
        id: 'queue-' + Date.now(),
        action: 'create',
        entity: 'message',
        data: msg,
        timestamp: new Date().toISOString(),
      });
    }
  },

  // Certificate Templates System (Dynamic & Multi-Barangay)
  getCertificateTemplates(): CertificateTemplate[] {
    const stored = getItem<CertificateTemplate[] | null>(STORAGE_KEYS.CERT_TEMPLATES, null);
    if (!stored || stored.length === 0) {
      setItem(STORAGE_KEYS.CERT_TEMPLATES, INITIAL_CERTIFICATE_TEMPLATES);
      return INITIAL_CERTIFICATE_TEMPLATES;
    }
    return stored;
  },

  saveCertificateTemplates(templates: CertificateTemplate[]): void {
    setItem(STORAGE_KEYS.CERT_TEMPLATES, templates);
  },

  getCertificateTemplateById(id: string): CertificateTemplate | undefined {
    const templates = this.getCertificateTemplates();
    return templates.find(t => t.id === id);
  },

  getCertificateTemplateForBarangay(barangayName: string, docType?: string): CertificateTemplate {
    const templates = this.getCertificateTemplates();
    const cleanBrgy = (barangayName || '').trim().toLowerCase();

    // 1. Exact match for barangay and docType
    if (docType) {
      const match = templates.find(
        t => t.barangay.toLowerCase() === cleanBrgy && t.documentType.toLowerCase() === docType.toLowerCase() && t.isActive
      );
      if (match) return match;
    }

    // 2. Exact match for barangay
    const brgyMatch = templates.find(
      t => t.barangay.toLowerCase() === cleanBrgy && t.isActive
    );
    if (brgyMatch) return brgyMatch;

    // 3. Fallback matching name pattern
    if (cleanBrgy.includes('nava')) {
      const nava = templates.find(t => t.id.includes('nava') || t.barangay.toLowerCase().includes('nava'));
      if (nava) return nava;
    }
    if (cleanBrgy.includes('nueva esperanza')) {
      const ne = templates.find(t => t.id.includes('nueva-esperanza') || t.barangay.toLowerCase().includes('nueva esperanza'));
      if (ne) return ne;
    }
    if (cleanBrgy.includes('tuburan')) {
      const tub = templates.find(t => t.id.includes('tuburan') || t.barangay.toLowerCase().includes('tuburan'));
      if (tub) return tub;
    }

    // 4. Default to first active template or Nava
    return templates.find(t => t.isActive) || INITIAL_CERTIFICATE_TEMPLATES[0];
  },

  saveCertificateTemplate(template: CertificateTemplate): void {
    const templates = this.getCertificateTemplates();
    const idx = templates.findIndex(t => t.id === template.id);
    const updatedTemplate = {
      ...template,
      updatedAt: new Date().toISOString(),
    };

    if (idx >= 0) {
      templates[idx] = updatedTemplate;
    } else {
      templates.push(updatedTemplate);
    }
    this.saveCertificateTemplates(templates);
  },

  deleteCertificateTemplate(id: string): void {
    const templates = this.getCertificateTemplates().filter(t => t.id !== id);
    this.saveCertificateTemplates(templates);
  },

  resetCertificateTemplatesToDefault(): void {
    setItem(STORAGE_KEYS.CERT_TEMPLATES, INITIAL_CERTIFICATE_TEMPLATES);
  },

  // Certificate Config & Issued
  getCertificateConfig(): CertificateConfig {
    return getItem<CertificateConfig>(STORAGE_KEYS.CERT_CONFIG, INITIAL_CERTIFICATE_CONFIG);
  },

  saveCertificateConfig(config: CertificateConfig): void {
    setItem(STORAGE_KEYS.CERT_CONFIG, config);
  },

  getAllIssuedCertificatesUnfiltered(): IssuedCertificate[] {
    const list = getItem<IssuedCertificate[]>(STORAGE_KEYS.CERT_ISSUED, []);
    return list || [];
  },

  getIssuedCertificates(user?: UserAccount | null): IssuedCertificate[] {
    const list = this.getAllIssuedCertificatesUnfiltered();
    if (!user || user.role === 'admin') {
      return list;
    }

    const userBarangayId =
      user.barangay_id ||
      (user.assignedBarangay ? `brgy-${user.assignedBarangay.toLowerCase().replace(/\s+/g, '-')}` : '');
    const userBarangayName = (user.assignedBarangay || '').trim().toLowerCase();

    return list.filter(c => {
      const matchId = Boolean(c.barangay_id && userBarangayId && c.barangay_id === userBarangayId);
      const matchFarmer = Boolean(
        c.farmerBarangay && userBarangayName && c.farmerBarangay.trim().toLowerCase() === userBarangayName
      );
      const matchIssuer = Boolean(
        c.issuingBarangay && userBarangayName && c.issuingBarangay.trim().toLowerCase() === userBarangayName
      );
      return matchId || matchFarmer || matchIssuer;
    });
  },

  checkCertificateAccess(
    certNo: string,
    user?: UserAccount | null
  ): { authorized: boolean; certificate?: IssuedCertificate; error?: string } {
    const list = this.getAllIssuedCertificatesUnfiltered();
    const cert = list.find(c => c.certificateNo === certNo);
    if (!cert) {
      return { authorized: false, error: 'Certificate record was not found in the official registry.' };
    }
    if (!user || user.role === 'admin') {
      return { authorized: true, certificate: cert };
    }

    const userBarangayId =
      user.barangay_id ||
      (user.assignedBarangay ? `brgy-${user.assignedBarangay.toLowerCase().replace(/\s+/g, '-')}` : '');
    const userBarangayName = (user.assignedBarangay || '').trim().toLowerCase();

    const matchId = Boolean(cert.barangay_id && userBarangayId && cert.barangay_id === userBarangayId);
    const matchFarmer = Boolean(
      cert.farmerBarangay && userBarangayName && cert.farmerBarangay.trim().toLowerCase() === userBarangayName
    );
    const matchIssuer = Boolean(
      cert.issuingBarangay && userBarangayName && cert.issuingBarangay.trim().toLowerCase() === userBarangayName
    );

    if (matchId || matchFarmer || matchIssuer) {
      return { authorized: true, certificate: cert };
    }

    const certBarangay = cert.farmerBarangay || cert.issuingBarangay || 'another barangay';
    return {
      authorized: false,
      error: `Access Denied: You are not authorized to view this certificate. It belongs to Barangay ${certBarangay}. Your account is assigned strictly to Barangay ${user.assignedBarangay || user.barangay_id}.`,
    };
  },

  saveIssuedCertificates(list: IssuedCertificate[]): void {
    setItem(STORAGE_KEYS.CERT_ISSUED, list);
  },

  deleteIssuedCertificate(certNo: string, user?: UserAccount | null): void {
    const list = this.getAllIssuedCertificatesUnfiltered().filter(c => c.certificateNo !== certNo);
    this.saveIssuedCertificates(list);

    // Sync deletion with Express backend
    try {
      fetchReadBounded(`/api/certificates/${encodeURIComponent(certNo)}`, {
        method: 'DELETE',
        headers: {
          ...getSessionAuthorizationHeader(),
        },
      }).catch(err => console.warn('Backend API certificate delete sync warning:', err));
    } catch {
      // offline fallback
    }
  },

  updateIssuedCertificate(cert: IssuedCertificate): void {
    const list = this.getAllIssuedCertificatesUnfiltered();
    const idx = list.findIndex(c => c.certificateNo === cert.certificateNo);
    if (idx !== -1) {
      list[idx] = cert;
      this.saveIssuedCertificates(list);
    }
  },

  issueCertificate(cert: IssuedCertificate, user?: UserAccount | null): void {
    const list = this.getAllIssuedCertificatesUnfiltered();
    list.unshift(cert);
    setItem(STORAGE_KEYS.CERT_ISSUED, list);

    // Sync issuance with Express backend
    try {
      fetchReadBounded('/api/certificates', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getSessionAuthorizationHeader(),
        },
        body: JSON.stringify(cert),
      }).catch(err => console.warn('Backend API certificate issue sync warning:', err));
    } catch {
      // offline fallback
    }

    if (this.isEffectiveOffline()) {
      this.enqueueOfflineAction({
        id: 'queue-' + Date.now(),
        action: 'create',
        entity: 'certificate',
        data: cert,
        timestamp: new Date().toISOString(),
      });
    }
  },

  async fetchIssuedCertificatesFromApi(user?: UserAccount | null): Promise<IssuedCertificate[]> {
    try {
      const headers: Record<string, string> = {
        ...getSessionAuthorizationHeader(),
      };

      const res = await fetchReadBounded('/api/certificates', { headers });
      if (res.ok) {
        const json = await res.json();
        if (json?.success && Array.isArray(json.data)) {
          this.saveIssuedCertificates(json.data);
          return json.data;
        }
      }
    } catch (err) {
      console.warn('API certificate fetch warning, using local cache:', err);
    }
    return this.getIssuedCertificates(user);
  },

  async fetchOfficialReportFromApi(
    params: { barangay?: string; type?: string; startDate?: string; endDate?: string },
    user?: UserAccount | null
  ): Promise<IssuedCertificate[]> {
    try {
      const query = new URLSearchParams();
      if (params.barangay) query.set('barangay', params.barangay);
      if (params.type) query.set('type', params.type);
      if (params.startDate) query.set('startDate', params.startDate);
      if (params.endDate) query.set('endDate', params.endDate);

      const headers: Record<string, string> = {
        ...getSessionAuthorizationHeader(),
      };

      const res = await fetchReadBounded(`/api/reports/official?${query.toString()}`, { headers });
      if (res.ok) {
        const json = await res.json();
        if (json?.success && Array.isArray(json.data)) {
          return json.data;
        }
      }
    } catch (err) {
      console.warn('API report fetch warning, using local filtering:', err);
    }
    return this.getIssuedCertificates(user);
  },

  // Transmittal Letters Management
  getTransmittalLetters(): TransmittalLetter[] {
    const defaultLetters: TransmittalLetter[] = [
      {
        id: 'transmittal-2026-001',
        refNo: 'TM-OMAS-2026-042',
        date: new Date().toISOString().split('T')[0],
        from: 'Engr. Arnel M. Vasquez',
        fromTitle: 'Municipal Agriculturist',
        to: 'Provincial Veterinary Office (PVO)\nProvince of Southern Leyte\nCapitol Site, Asuncion, Maasin City',
        toTitle: 'Provincial Veterinarian',
        subject: 'TRANSMITTAL OF SWINE BIOSECURITY & MASTERLIST REGISTRY FOR CY 2026',
        barangay: 'All 40 Barangays of Hinunangan',
        municipality: 'Hinunangan',
        province: 'Southern Leyte',
        documentCount: 40,
        documentList: [
          'Official Masterlist of Registered Swine Raisers (CY 2026)',
          'Barangay Biosecurity Assessment Compliance Audits (40 Barangays)',
          'ASF Movement Clearances and Veterinary Inspection Certificates',
          'Municipal ASF Executive Order & Zoning Compliance Report',
        ],
        preparedBy: 'HON. VICENTE T. MADRONERO JR.',
        preparedByTitle: 'LGU Hinunangan Swine Registry Coordinator',
        verifiedBy: 'RANDY N. BURLAZA',
        verifiedByTitle: 'Barangay Biosecurity Officer (BBO)',
        approvedBy: 'ENGR. ARNEL M. VASQUEZ',
        approvedByTitle: 'Municipal Agriculturist',
        contentTemplate: `Respectfully transmitting herewith the attached official documents from the Department of Agriculture - Office of the Municipal Agriculturist (DA-OMAS), Municipality of Hinunangan, Southern Leyte:

1. {{document_list}}

These documents certify that the swine raisers within the {{barangay}}, Municipality of {{municipality}}, Province of {{province}} have been duly audited and verified under the National African Swine Fever Prevention and Control Program (BABay ASF).

For your information, verification, and official record.`,
        status: 'submitted',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      {
        id: 'transmittal-2026-002',
        refNo: 'TM-OMAS-2026-088',
        date: new Date().toISOString().split('T')[0],
        from: 'Engr. Arnel M. Vasquez',
        fromTitle: 'Municipal Agriculturist',
        to: 'Bureau of Animal Industry (BAI) - Region VIII\nDepartment of Agriculture Regional Field Office 8\nKanhuraw Hill, Tacloban City',
        toTitle: 'Regional Executive Director',
        subject: 'MUNICIPAL SWINE DISPATCH & BARANGAY CLEARANCES TRANSMITTAL',
        barangay: 'Barangays Nava, Nueva Esperanza, and Tuburan',
        municipality: 'Hinunangan',
        province: 'Southern Leyte',
        documentCount: 18,
        documentList: [
          'Barangay Livestock Transit & Slaughter Clearances',
          'Veterinary Health Certificates (VHC) Batch Dispatches',
          'Swine Ear Tag Geo-Verification Records',
        ],
        preparedBy: 'HON. VICENTE T. MADRONERO JR.',
        preparedByTitle: 'Punong Barangay & Agriculture Committee Chair',
        verifiedBy: 'RANDY N. BURLAZA',
        verifiedByTitle: 'Municipal Livestock Inspector',
        approvedBy: 'ENGR. ARNEL M. VASQUEZ',
        approvedByTitle: 'Municipal Agriculturist',
        contentTemplate: `Respectfully submitting to your good office the consolidated livestock certifications and biosecurity clearances for the Municipality of {{municipality}}, {{province}}:

{{document_list}}

Total Documents Transmitted: {{document_count}} set(s).
Prepared for regional trade accreditation and ASF Green Zone maintenance.`,
        status: 'approved',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ];

    const stored = getItem<TransmittalLetter[] | null>(STORAGE_KEYS.TRANSMITTAL_LETTERS, null);
    if (!stored || stored.length === 0) {
      setItem(STORAGE_KEYS.TRANSMITTAL_LETTERS, defaultLetters);
      return defaultLetters;
    }
    return stored;
  },

  saveTransmittalLetters(letters: TransmittalLetter[]): void {
    setItem(STORAGE_KEYS.TRANSMITTAL_LETTERS, letters);
  },

  getTransmittalLetterById(id: string): TransmittalLetter | undefined {
    return this.getTransmittalLetters().find(l => l.id === id);
  },

  saveTransmittalLetter(letter: TransmittalLetter): void {
    const list = this.getTransmittalLetters();
    const idx = list.findIndex(l => l.id === letter.id);
    const updated = {
      ...letter,
      updatedAt: new Date().toISOString(),
    };
    if (idx >= 0) {
      list[idx] = updated;
    } else {
      list.unshift(updated);
    }
    this.saveTransmittalLetters(list);
  },

  deleteTransmittalLetter(id: string): void {
    const list = this.getTransmittalLetters().filter(l => l.id !== id);
    this.saveTransmittalLetters(list);
  },

  // Landing Page Customization
  getLandingConfig(): LandingPageConfig {
    return getItem<LandingPageConfig>(STORAGE_KEYS.LANDING, INITIAL_LANDING_CONFIG);
  },

  saveLandingConfig(config: LandingPageConfig, user?: UserAccount | null): void {
    setItem(STORAGE_KEYS.LANDING, config);

    // Sync with backend Express API
    try {
      fetchReadBounded('/api/landing/settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(config),
      }).catch(err => console.warn('Landing config backend sync warning:', err));
    } catch {
      // offline fallback
    }
  },

  async fetchLandingConfigFromApi(): Promise<LandingPageConfig> {
    try {
      const res = await fetchReadBounded('/api/landing/settings');
      if (res.ok) {
        const json = await res.json();
        if (json?.success && json.data) {
          setItem(STORAGE_KEYS.LANDING, json.data);
          return json.data;
        }
      }
    } catch (err) {
      console.warn('API landing config fetch warning, using local cache:', err);
    }
    return this.getLandingConfig();
  },

  // Dynamic Form Config
  getDynamicFields(): DynamicFormField[] {
    const stored = getItem<DynamicFormField[] | null>(STORAGE_KEYS.DYNAMIC_FORM, null);
    if (!stored || stored.length === 0) {
      setItem(STORAGE_KEYS.DYNAMIC_FORM, INITIAL_DYNAMIC_FIELDS);
      return INITIAL_DYNAMIC_FIELDS;
    }
    return stored;
  },

  saveDynamicFields(fields: DynamicFormField[]): void {
    setItem(STORAGE_KEYS.DYNAMIC_FORM, fields);
  },

  async saveDynamicField(field: DynamicFormField): Promise<void> {
    const list = this.getDynamicFields();
    const idx = list.findIndex(f => f.id === field.id);
    if (idx >= 0) {
      list[idx] = field;
    } else {
      list.push(field);
    }
    const schema = this.getRegistryFormSchema();
    const targetSecId = field.section === 'farmer' ? 'sec_farmer' : field.section === 'swine' ? 'sec_swine' : 'sec_biosecurity';
    const section = schema.sections.find(item => item.id === targetSecId) || schema.sections[0];
    if (!section) throw new Error('Registry form has no section for this field.');
    const regField: RegistryFormField = {
      id: field.id,
      fieldKey: field.id.replace(/^dyn-/, '').toLowerCase(),
      label: field.label,
      type: field.type === 'select' ? 'dropdown' : field.type === 'checkbox' ? 'checkbox' : field.type === 'number' ? 'number' : 'text',
      placeholder: field.placeholder,
      required: field.required,
      visible: field.enabled !== false,
      options: field.options,
    };
    const fieldIndex = section.fields.findIndex(item => item.id === field.id);
    if (fieldIndex >= 0) {
      section.fields[fieldIndex] = regField;
    } else {
      section.fields.push(regField);
    }
    await this.saveRegistryFormSchema(schema);
    this.saveDynamicFields(list);
  },

  async deleteDynamicField(id: string): Promise<void> {
    const list = this.getDynamicFields().filter(f => f.id !== id);
    const schema = this.getRegistryFormSchema();
    let changed = false;
    schema.sections.forEach(section => {
      const initialLength = section.fields.length;
      section.fields = section.fields.filter(field => field.id !== id);
      if (section.fields.length !== initialLength) changed = true;
    });
    if (changed) {
      await this.saveRegistryFormSchema(schema);
    }
    this.saveDynamicFields(list);
  },

  // Offline Queue
  getOfflineQueue(): OfflineQueueItem[] {
    return getItem<OfflineQueueItem[]>(STORAGE_KEYS.OFFLINE_QUEUE, []);
  },

  enqueueOfflineAction(item: OfflineQueueItem): void {
    const queue = this.getOfflineQueue();
    queue.push(item);
    setItem(STORAGE_KEYS.OFFLINE_QUEUE, queue);
    window.dispatchEvent(new CustomEvent('da_offline_queue_update', { detail: { count: queue.length } }));

    if (typeof window !== 'undefined') {
      const dataObj = item.data as Record<string, any> | undefined;
      indexedDbService.enqueueSyncItem(
        item.action as any,
        item.entity as any,
        dataObj?.id || item.id,
        item.data,
        2,
        this.getCurrentUser()?.authUserId || this.getCurrentUser()?.id
      ).catch(() => {});
    }
  },

  clearOfflineQueue(): void {
    setItem(STORAGE_KEYS.OFFLINE_QUEUE, []);
    window.dispatchEvent(new CustomEvent('da_offline_queue_update', { detail: { count: 0 } }));
  },

  // Sync Offline Queue
  syncOfflineQueue(): { success: boolean; syncedCount: number } {
    const queue = this.getOfflineQueue();
    if (queue.length === 0) return { success: true, syncedCount: 0 };

    // A local queue is never proof of a committed server operation.
    // Keep every draft and operation for the authenticated sync engine.
    return { success: false, syncedCount: 0 };

  },

  // Barangay Biosecurity Audits
  getBiosecurityAudits(): BarangayBiosecurityAudit[] {
    const stored = getItem<BarangayBiosecurityAudit[] | null>(STORAGE_KEYS.BIOSECURITY_AUDITS, null);
    return stored || [];
  },

  saveBiosecurityAudits(audits: BarangayBiosecurityAudit[]): void {
    setItem(STORAGE_KEYS.BIOSECURITY_AUDITS, audits);
  },

  saveBiosecurityAudit(audit: BarangayBiosecurityAudit): void {
    const list = this.getBiosecurityAudits();
    const idx = list.findIndex(a => a.id === audit.id || a.barangay.toLowerCase() === audit.barangay.toLowerCase());
    if (idx >= 0) {
      list[idx] = { ...list[idx], ...audit, updatedAt: new Date().toISOString() };
    } else {
      list.unshift({ ...audit, updatedAt: new Date().toISOString() });
    }
    this.saveBiosecurityAudits(list);
  },

  deleteBiosecurityAudit(id: string): void {
    const list = this.getBiosecurityAudits().filter(a => a.id !== id);
    this.saveBiosecurityAudits(list);
  },

  // Biosecurity Incidents
  getBiosecurityIncidents(): BiosecurityIncident[] {
    const stored = getItem<BiosecurityIncident[] | null>(STORAGE_KEYS.BIOSECURITY_INCIDENTS, null);
    return stored || [];
  },

  saveBiosecurityIncidents(incidents: BiosecurityIncident[]): void {
    setItem(STORAGE_KEYS.BIOSECURITY_INCIDENTS, incidents);
  },

  addBiosecurityIncident(incident: BiosecurityIncident): void {
    const list = this.getBiosecurityIncidents();
    list.unshift({ ...incident, updatedAt: new Date().toISOString() });
    this.saveBiosecurityIncidents(list);
  },

  updateBiosecurityIncident(updated: BiosecurityIncident): void {
    const list = this.getBiosecurityIncidents();
    const idx = list.findIndex(i => i.id === updated.id);
    if (idx >= 0) {
      list[idx] = { ...updated, updatedAt: new Date().toISOString() };
      this.saveBiosecurityIncidents(list);
    }
  },

  // Swine Marketing Alerts
  getMarketingAlerts(): MarketingAlert[] {
    const stored = getItem<MarketingAlert[] | null>(STORAGE_KEYS.MARKETING_ALERTS, null);
    return stored || [];
  },

  saveMarketingAlerts(alerts: MarketingAlert[]): void {
    setItem(STORAGE_KEYS.MARKETING_ALERTS, alerts);
  },

  addMarketingAlert(alert: MarketingAlert): void {
    const list = this.getMarketingAlerts();
    list.unshift(alert);
    this.saveMarketingAlerts(list);
  },

  updateMarketingAlert(alert: MarketingAlert): void {
    const list = this.getMarketingAlerts();
    const idx = list.findIndex(a => a.id === alert.id);
    if (idx >= 0) {
      list[idx] = alert;
      this.saveMarketingAlerts(list);
    }
  },

  toggleMarketingAlertStatus(id: string): void {
    const list = this.getMarketingAlerts();
    const item = list.find(a => a.id === id);
    if (item) {
      item.isActive = !item.isActive;
      this.saveMarketingAlerts(list);
    }
  },

  deleteMarketingAlert(id: string): void {
    const list = this.getMarketingAlerts().filter(a => a.id !== id);
    this.saveMarketingAlerts(list);
  },

  // Swine Take-Off Records
  getTakeoffRecords(): SwineTakeoffRecord[] {
    const stored = getItem<SwineTakeoffRecord[] | null>(STORAGE_KEYS.TAKEOFF_RECORDS, null);
    return stored || [];
  },

  saveTakeoffRecords(records: SwineTakeoffRecord[]): void {
    setItem(STORAGE_KEYS.TAKEOFF_RECORDS, records);
  },

  addTakeoffRecord(record: SwineTakeoffRecord): void {
    const list = this.getTakeoffRecords();
    list.unshift(record);
    this.saveTakeoffRecords(list);
  },

  updateTakeoffRecord(record: SwineTakeoffRecord): void {
    const list = this.getTakeoffRecords();
    const idx = list.findIndex(r => r.id === record.id);
    if (idx >= 0) {
      list[idx] = { ...record, updatedAt: new Date().toISOString() };
      this.saveTakeoffRecords(list);
    }
  },

  deleteTakeoffRecord(id: string): void {
    const list = this.getTakeoffRecords().filter(r => r.id !== id);
    this.saveTakeoffRecords(list);
  },

  // African Swine Fever (ASF) Regulations & Executive Orders / Legal Decrees
  getAsfRegulations(): ASFRegulatoryDocument[] {
    const stored = getItem<ASFRegulatoryDocument[] | null>(STORAGE_KEYS.ASF_REGULATIONS, null);
    if (!stored) return (typeof navigator !== 'undefined' && (!navigator.onLine || this.getSimulatedOffline())) ? ALL_ASF_REGULATIONS : [];
    // Deduplicate by ID to guarantee unique keys across all components and storage
    const seenIds = new Set<string>();
    const deduplicated: ASFRegulatoryDocument[] = [];
    for (const doc of stored) {
      if (doc && doc.id && !seenIds.has(doc.id)) {
        seenIds.add(doc.id);
        deduplicated.push(doc);
      }
    }
    if (deduplicated.length !== stored.length) {
      setItem(STORAGE_KEYS.ASF_REGULATIONS, deduplicated);
    }
    return deduplicated;
  },

  saveAsfRegulations(docs: ASFRegulatoryDocument[]): void {
    const seenIds = new Set<string>();
    const deduplicated = docs.filter(d => {
      if (!d || !d.id || seenIds.has(d.id)) return false;
      seenIds.add(d.id);
      return true;
    });
    setItem(STORAGE_KEYS.ASF_REGULATIONS, deduplicated);
  },

  async updateAsfRegulation(doc: ASFRegulatoryDocument, _performedBy?: string, _changeSummary?: string): Promise<void> {
    let savedDocument = doc;
    if (navigator.onLine && !this.getSimulatedOffline()) {
      const result = await requestJson<{ data: ASFRegulatoryDocument }>(
        `/api/legal-documents/${encodeURIComponent(doc.id)}`,
        { method: 'PUT', body: JSON.stringify(doc) },
      );
      savedDocument = result.data;
    }
    const list = this.getAsfRegulations();
    this.saveAsfRegulations([...list.filter(item => item.id !== savedDocument.id), savedDocument]);
  },

  async addAsfRegulation(doc: ASFRegulatoryDocument, _performedBy?: string): Promise<void> {
    let document = { ...doc, id: doc.id || crypto.randomUUID() };
    if (navigator.onLine && !this.getSimulatedOffline()) {
      const result = await requestJson<{ data: ASFRegulatoryDocument }>('/api/legal-documents', {
        method: 'POST',
        body: JSON.stringify(document),
      });
      document = result.data;
    }
    this.saveAsfRegulations([document, ...this.getAsfRegulations().filter(item => item.id !== document.id)]);
  },

  async archiveAsfRegulation(id: string, performedBy?: string): Promise<void> {
    const document = this.getAsfRegulations().find(item => item.id === id);
    if (!document) throw new Error('Legal document not found.');
    await this.updateAsfRegulation({ ...document, status: 'archived', isArchived: true }, performedBy);
  },

  async restoreAsfRegulation(id: string, performedBy?: string): Promise<void> {
    const document = this.getAsfRegulations().find(item => item.id === id);
    if (!document) throw new Error('Legal document not found.');
    await this.updateAsfRegulation({ ...document, status: 'for_verification', isArchived: false }, performedBy);
  },

  async deleteAsfRegulation(id: string, _performedBy?: string): Promise<void> {
    if (navigator.onLine && !this.getSimulatedOffline()) {
      await requestJson(`/api/legal-documents/${encodeURIComponent(id)}`, { method: 'DELETE' });
    }
    this.saveAsfRegulations(this.getAsfRegulations().filter(document => document.id !== id));
  },

  async fetchAsfRegulationsFromApi(): Promise<ASFRegulatoryDocument[]> {
    if (!navigator.onLine || this.getSimulatedOffline()) return this.getAsfRegulations();
    const result = await requestJson<{ data: ASFRegulatoryDocument[] }>('/api/legal-documents', {}, false);
    setItem(STORAGE_KEYS.ASF_REGULATIONS, result.data);
    return result.data;
  },

  async uploadLegalDocumentAttachment(documentId: string, file: File): Promise<LegalSourceAttachment> {
    if (!navigator.onLine || this.getSimulatedOffline()) {
      throw new Error('Legal document uploads require an online connection.');
    }
    const filePath = await uploadLegalDocumentDirect(file, documentId);
    const result = await requestJson<{
      data: { document: ASFRegulatoryDocument; attachment: LegalSourceAttachment };
    }>(`/api/legal-documents/${encodeURIComponent(documentId)}/attachments`, {
      method: 'POST',
      body: JSON.stringify({ filePath, fileName: file.name, mimeType: ({ pdf: 'application/pdf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', tif: 'image/tiff', tiff: 'image/tiff', webp: 'image/webp', txt: 'text/plain', csv: 'text/csv', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' } as Record<string, string>)[file.name.split('.').pop()?.toLowerCase() || ''] || file.type }),
    });
    const document = result.data.document;
    this.saveAsfRegulations([
      document,
      ...this.getAsfRegulations().filter(item => item.id !== document.id),
    ]);
    return result.data.attachment;
  },

  async getLegalDocumentAttachmentUrl(documentId: string, attachmentId: string): Promise<string> {
    const result = await requestJson<{ data: { url: string } }>(
      `/api/legal-documents/${encodeURIComponent(documentId)}/attachments/${encodeURIComponent(attachmentId)}/url`,
    );
    return result.data.url;
  },

  async resetAsfRegulations(): Promise<ASFRegulatoryDocument[]> {
    if (navigator.onLine && !this.getSimulatedOffline()) {
      const current = await this.fetchAsfRegulationsFromApi();
      const seedIds = new Set(ALL_ASF_REGULATIONS.map(document => document.id));
      for (const document of ALL_ASF_REGULATIONS) {
        const exists = current.some(item => item.id === document.id);
        await requestJson(exists ? `/api/legal-documents/${encodeURIComponent(document.id)}` : '/api/legal-documents', {
          method: exists ? 'PUT' : 'POST', body: JSON.stringify(document),
        });
      }
      for (const document of current) if (!seedIds.has(document.id)) await requestJson(`/api/legal-documents/${encodeURIComponent(document.id)}`, { method: 'DELETE' });
    }
    setItem(STORAGE_KEYS.ASF_REGULATIONS, ALL_ASF_REGULATIONS);
    return ALL_ASF_REGULATIONS;
  },

  // Legal Document Import History
  getLegalImportHistory(): LegalImportHistoryRecord[] {
    const defaultHistory: LegalImportHistoryRecord[] = [
      {
        id: 'hist-init-1',
        fileName: 'Ordinance_No_2025_59_Hinunangan.pdf',
        fileType: 'PDF',
        fileSize: '1.8 MB',
        documentTitle: 'AN ORDINANCE REGULATING THE OPERATIONS OF COMMERCIAL AND BACKYARD PIGGERY, POULTRY, AND OTHER LIVESTOCK OR ANIMAL FARMS IN HINUNANGAN, SOUTHERN LEYTE',
        documentNumber: '2025-59',
        documentType: 'Municipal Ordinance',
        category: 'ordinance',
        jurisdiction: 'Municipality of Hinunangan, Southern Leyte',
        importedAt: new Date(Date.now() - 3600000 * 24 * 2).toISOString(),
        importedBy: 'Admin (Hon. Gezar S. Ngoho Sponsor)',
        status: 'Successful',
        sectionsDetected: 25,
        articlesDetected: 10,
        documentId: 'mo-hinunangan-2025-59',
        notes: 'Full legal structure with 10 Articles and 25 Sections recognized.',
      },
      {
        id: 'hist-init-2',
        fileName: 'Resolution_No_376_Series_2026.pdf',
        fileType: 'PDF',
        fileSize: '840 KB',
        documentTitle: 'RESOLUTION MANDATING SYSTEMATIC REGISTRATION AND GEOREFERENCING OF LOCAL BREEDERS',
        documentNumber: '376',
        documentType: 'Resolution',
        category: 'resolution',
        jurisdiction: 'Municipality of Hinunangan, Southern Leyte',
        importedAt: new Date(Date.now() - 3600000 * 24 * 4).toISOString(),
        importedBy: 'Admin (Hon. Aida T. Bulingit Author)',
        status: 'Successful',
        sectionsDetected: 4,
        articlesDetected: 1,
        documentId: 'res-hinunangan-2026-376',
        notes: 'Resolution on swine census and georeferencing imported.',
      },
    ];

    const stored = getItem<LegalImportHistoryRecord[] | null>(STORAGE_KEYS.LEGAL_IMPORT_HISTORY, null);
    if (!stored || stored.length === 0) {
      setItem(STORAGE_KEYS.LEGAL_IMPORT_HISTORY, defaultHistory);
      return defaultHistory;
    }
    return stored;
  },

  saveLegalImportHistory(history: LegalImportHistoryRecord[]): void {
    setItem(STORAGE_KEYS.LEGAL_IMPORT_HISTORY, history);
  },

  addLegalImportHistory(record: LegalImportHistoryRecord): void {
    const list = this.getLegalImportHistory();
    list.unshift(record);
    this.saveLegalImportHistory(list);
  },

  deleteLegalImportHistory(id: string): void {
    const list = this.getLegalImportHistory().filter(h => h.id !== id);
    this.saveLegalImportHistory(list);
  },

  // Deep search across all legal documents, articles, sections, and provisions
  searchLegalDocumentsDeep(query: string): {
    document: ASFRegulatoryDocument;
    matches: {
      type: 'title' | 'number' | 'tag' | 'author' | 'article' | 'section';
      label: string;
      snippet: string;
      articleId?: string;
      sectionId?: string;
    }[];
  }[] {
    if (!query.trim()) return [];
    const q = query.toLowerCase().trim();
    const docs = this.getAsfRegulations();
    const results: {
      document: ASFRegulatoryDocument;
      matches: {
        type: 'title' | 'number' | 'tag' | 'author' | 'article' | 'section';
        label: string;
        snippet: string;
        articleId?: string;
        sectionId?: string;
      }[];
    }[] = [];

    docs.forEach(doc => {
      const docMatches: {
        type: 'title' | 'number' | 'tag' | 'author' | 'article' | 'section';
        label: string;
        snippet: string;
        articleId?: string;
        sectionId?: string;
      }[] = [];

      if (doc.title.toLowerCase().includes(q)) {
        docMatches.push({
          type: 'title',
          label: 'Official Title Match',
          snippet: doc.title,
        });
      }
      if (doc.officialNumber.toLowerCase().includes(q)) {
        docMatches.push({
          type: 'number',
          label: 'Document Number Match',
          snippet: `${doc.type} No. ${doc.officialNumber}`,
        });
      }
      if (doc.author && doc.author.toLowerCase().includes(q)) {
        docMatches.push({
          type: 'author',
          label: 'Author / Sponsor Match',
          snippet: `Author: ${doc.author}`,
        });
      }
      if (doc.tags && doc.tags.some(t => t.toLowerCase().includes(q))) {
        const matchedTags = doc.tags.filter(t => t.toLowerCase().includes(q));
        docMatches.push({
          type: 'tag',
          label: 'Tag Match',
          snippet: matchedTags.join(', '),
        });
      }

      // Search inside Articles & Sections
      (doc.articles || []).forEach(art => {
        if (art.articleTitle.toLowerCase().includes(q) || art.articleNumber.toLowerCase().includes(q)) {
          docMatches.push({
            type: 'article',
            label: `${art.articleNumber} Header`,
            snippet: `${art.articleNumber} - ${art.articleTitle}`,
            articleId: art.id,
          });
        }

        art.sections.forEach(sec => {
          const secTitleMatch = sec.sectionTitle.toLowerCase().includes(q) || sec.sectionNumber.toLowerCase().includes(q);
          const secContentMatch = sec.content.toLowerCase().includes(q);

          if (secTitleMatch || secContentMatch) {
            let snippet = sec.content;
            const idx = sec.content.toLowerCase().indexOf(q);
            if (idx >= 0) {
              const start = Math.max(0, idx - 60);
              const end = Math.min(sec.content.length, idx + q.length + 80);
              snippet = (start > 0 ? '...' : '') + sec.content.slice(start, end) + (end < sec.content.length ? '...' : '');
            } else {
              snippet = sec.content.slice(0, 120) + (sec.content.length > 120 ? '...' : '');
            }

            docMatches.push({
              type: 'section',
              label: `${sec.sectionNumber} (${sec.sectionTitle})`,
              snippet,
              articleId: art.id,
              sectionId: sec.id,
            });
          }
        });
      });

      if (docMatches.length > 0) {
        results.push({
          document: doc,
          matches: docMatches,
        });
      }
    });

    return results;
  },

  // Sidebar Theme Customization
  getSidebarTheme(): SidebarTheme {
    return getItem<SidebarTheme>(STORAGE_KEYS.SIDEBAR_THEME, DEFAULT_SIDEBAR_THEME);
  },

  saveSidebarTheme(theme: SidebarTheme): void {
    setItem(STORAGE_KEYS.SIDEBAR_THEME, theme);
    window.dispatchEvent(new CustomEvent('da_sidebar_theme_change', { detail: theme }));
  },

  resetSidebarTheme(): SidebarTheme {
    setItem(STORAGE_KEYS.SIDEBAR_THEME, DEFAULT_SIDEBAR_THEME);
    window.dispatchEvent(new CustomEvent('da_sidebar_theme_change', { detail: DEFAULT_SIDEBAR_THEME }));
    return DEFAULT_SIDEBAR_THEME;
  },

  // Registry Form Customization Schema
  getRegistryFormSchema(): RegistryFormSchema {
    const stored = getItem<RegistryFormSchema | null>(STORAGE_KEYS.REGISTRY_FORM_SCHEMA, null);
    if (!stored || !stored.sections || stored.sections.length === 0) {
      setItem(STORAGE_KEYS.REGISTRY_FORM_SCHEMA, INITIAL_REGISTRY_FORM_SCHEMA);
      return INITIAL_REGISTRY_FORM_SCHEMA;
    }
    const hasOrdinanceField = stored.sections.some(s => s.fields?.some(f => f.id === 'fld_governing_ordinance'));
    if (!hasOrdinanceField) {
      const docSec = stored.sections.find(s => s.id === 'sec_documents') || stored.sections[stored.sections.length - 1];
      if (docSec) {
        docSec.fields.unshift({
          id: 'fld_governing_ordinance',
          label: 'Applicable Municipal Ordinance / Legal Decree',
          type: 'dropdown',
          placeholder: 'Select Applicable Ordinance or Resolution',
          helpText: 'Official legal mandate and environmental buffer standards enforced for this farm',
          required: true,
          visible: true,
          options: [
            'Municipal Ordinance No. 2025-59 (Piggery & Poultry Regulation Ordinance - Baboyang Walang Amoy & Setbacks)',
            'Resolution No. 376 Series of 2026 (Local Breeders & Backyard Raisers Registration with OMAS)',
            'Provincial Ordinance No. 2023-144 (Southern Leyte Provincial Bantay ASF Ordinance)',
            'Municipal Executive Order No. 12-2023 (Hinunangan ASF Border Disinfection & Biosecurity Protocols)',
            'Provincial Ordinance No. 2021-018 (Swine Biosecurity & Inter-Barangay Movement Permitting)',
          ],
          defaultValue: 'Municipal Ordinance No. 2025-59 (Piggery & Poultry Regulation Ordinance - Baboyang Walang Amoy & Setbacks)',
        });
      }
    }
    return normalizeRegistrySchema(stored);
  },

  async saveRegistryFormSchema(schema: RegistryFormSchema): Promise<RegistryFormSchema> {
    if (this.isEffectiveOffline()) {
      throw new Error('Connect to the registry database before publishing form fields.');
    }
    const published = {
      ...schema,
      isPublished: true,
      lastUpdated: new Date().toISOString(),
    };
    const response = await fetchReadBounded('/api/registry-schema', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getSessionAuthorizationHeader() },
      body: JSON.stringify(published),
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result?.success || !result.schema) {
      throw new Error(result?.error || `Unable to publish registry form (HTTP ${response.status}).`);
    }
    const savedSchema = result.schema as RegistryFormSchema;
    setItem(STORAGE_KEYS.REGISTRY_FORM_SCHEMA, savedSchema);
    setItem(STORAGE_KEYS.REGISTRY_FORM_SCHEMA_DRAFT, savedSchema);
    window.dispatchEvent(new CustomEvent('da_registry_schema_change', { detail: savedSchema }));
    return savedSchema;
  },

  cacheRegistryFormSchema(schema: RegistryFormSchema): void {
    setItem(STORAGE_KEYS.REGISTRY_FORM_SCHEMA, schema);
    setItem(STORAGE_KEYS.REGISTRY_FORM_SCHEMA_DRAFT, schema);
    window.dispatchEvent(new CustomEvent('da_registry_schema_change', {detail:schema}));
  },

  async refreshRegistryFormSchemaFromCloud(): Promise<RegistryFormSchema> {
    const response = await fetchReadBounded('/api/registry-schema', {
      headers: getSessionAuthorizationHeader(),
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result?.success || !result.schema) {
      throw new Error(result?.error || `Unable to load registry form from database (HTTP ${response.status}).`);
    }
    const schema = result.schema as RegistryFormSchema;
    setItem(STORAGE_KEYS.REGISTRY_FORM_SCHEMA, schema);
    setItem(STORAGE_KEYS.REGISTRY_FORM_SCHEMA_DRAFT, schema);
    window.dispatchEvent(new CustomEvent('da_registry_schema_change', { detail: schema }));
    return schema;
  },

  getRegistryFormDraft(): RegistryFormSchema {
    const draft = getItem<RegistryFormSchema | null>(STORAGE_KEYS.REGISTRY_FORM_SCHEMA_DRAFT, null);
    if (draft && draft.sections && draft.sections.length > 0) {
      return draft;
    }
    return this.getRegistryFormSchema();
  },

  saveRegistryFormDraft(schema: RegistryFormSchema): void {
    const updated = {
      ...schema,
      lastUpdated: new Date().toISOString(),
    };
    setItem(STORAGE_KEYS.REGISTRY_FORM_SCHEMA_DRAFT, updated);
  },

  async resetRegistryFormSchema(): Promise<RegistryFormSchema> {
    return this.saveRegistryFormSchema(INITIAL_REGISTRY_FORM_SCHEMA);
  },

  // Backup and Restore
  exportAllData(): string {
    const fullBackup = {
      version: '1.0',
      exportedAt: new Date().toISOString(),
      swine: this.getSwineRecords(),
      barangays: this.getBarangays(),
      accounts: this.getAccounts(),
      messages: this.getMessages(),
      certConfig: this.getCertificateConfig(),
      issuedCertificates: this.getIssuedCertificates(),
      landingConfig: this.getLandingConfig(),
      dynamicFields: this.getDynamicFields(),
    };
    return JSON.stringify(fullBackup, null, 2);
  },

  importAllData(jsonString: string): boolean {
    try {
      const data = JSON.parse(jsonString);
      if (Array.isArray(data.swine)) this.saveSwineRecords(data.swine);
      if (data.barangays) setItem(STORAGE_KEYS.BARANGAYS, data.barangays);
      if (data.accounts) setItem(STORAGE_KEYS.ACCOUNTS, data.accounts);
      if (data.messages) setItem(STORAGE_KEYS.MESSAGES, data.messages);
      if (data.certConfig) setItem(STORAGE_KEYS.CERT_CONFIG, data.certConfig);
      if (data.issuedCertificates) setItem(STORAGE_KEYS.CERT_ISSUED, data.issuedCertificates);
      if (data.landingConfig) setItem(STORAGE_KEYS.LANDING, data.landingConfig);
      if (data.dynamicFields) setItem(STORAGE_KEYS.DYNAMIC_FORM, data.dynamicFields);
      return true;
    } catch (e) {
      console.error('Import failed:', e);
      return false;
    }
  },

  /**
   * Removes cached farmer, account and message data from this device at logout.
   * Shared barangay tablets must not keep another user's registry data in plain storage.
   * Unsynced queue items are kept (they are owner-checked before upload); the IndexedDB
   * record caches are cleared only when nothing is waiting to sync.
   */
  async clearSensitiveLocalData(): Promise<void> {
    const personalKeys = [
      STORAGE_KEYS.SWINE,
      STORAGE_KEYS.ACCOUNTS,
      STORAGE_KEYS.MESSAGES,
      STORAGE_KEYS.CERT_ISSUED,
      STORAGE_KEYS.TRANSMITTAL_LETTERS,
      STORAGE_KEYS.BIOSECURITY_AUDITS,
      STORAGE_KEYS.BIOSECURITY_INCIDENTS,
      STORAGE_KEYS.MARKETING_ALERTS,
      STORAGE_KEYS.TAKEOFF_RECORDS,
      STORAGE_KEYS.LEGAL_IMPORT_HISTORY,
      STORAGE_KEYS.CURRENT_USER,
    ];
    for (const key of personalKeys) {
      try { localStorage.removeItem(key); } catch { /* storage unavailable */ }
    }
    swineMemory = null;
    try { await indexedDbService.delete('settings', SWINE_SNAPSHOT_KEY); } catch { /* nothing cached */ }
    try {
      const pending = await indexedDbService.getPendingSyncQueue();
      if (pending.length === 0) {
        for (const store of ['swineRecords', 'farmers', 'users', 'messages', 'certificates']) {
          await indexedDbService.clear(store);
        }
      }
    } catch (err) {
      console.warn('Could not clear offline record cache at logout:', err);
    }
  },

  resetToDefaults(): void {
    localStorage.clear();
    window.location.reload();
  },
};
