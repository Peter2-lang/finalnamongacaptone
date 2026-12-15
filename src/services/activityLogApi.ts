import { requestJson } from './http.ts';

export interface ActivityLogEntry {
  id: string;
  at: string;
  action: string;
  module: string;
  recordId: string | null;
  actor: string;
  role: string;
  barangay: string;
  outcome: 'success' | 'failed' | string;
  details: string;
  ip: string;
}

export interface ActivityLogQuery {
  before?: string | null;
  from?: string;
  to?: string;
  action?: string;
  module?: string;
  q?: string;
  limit?: number;
}

export async function fetchActivityLog(query: ActivityLogQuery): Promise<{ data: ActivityLogEntry[]; nextBefore: string | null }> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) if (value !== undefined && value !== null && value !== '') params.set(key, String(value));
  return requestJson<{ data: ActivityLogEntry[]; nextBefore: string | null }>(`/api/activity-log?${params}`);
}

const slug = (value: string) => value.toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/[^a-z_:-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'document';

/**
 * Records that the signed-in user printed or exported data. Exports happen in the browser, so the
 * server only knows about them through this call. Never blocks or fails the export itself.
 */
export function logExportEvent(module: string, format: 'csv' | 'pdf' | 'print' | 'xlsx' | 'doc', rowCount?: number): void {
  if (typeof window === 'undefined') return;
  void requestJson('/api/activity-log/export', {
    method: 'POST',
    body: JSON.stringify({ module: slug(module), format, ...(Number.isSafeInteger(rowCount) ? { rowCount } : {}) }),
  }).catch(() => { /* not signed in, or offline: the export still works */ });
}
