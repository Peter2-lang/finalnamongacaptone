import React, { useCallback, useEffect, useState } from 'react';
import { History, Download, Printer, RefreshCw, Search } from 'lucide-react';
import { fetchActivityLog, type ActivityLogEntry } from '../../services/activityLogApi';
import { downloadCsv } from '../../utils/exportEncoding';
import { printDocument } from '../../utils/printUtils';
import { InfoHint } from '../common/InfoHint';

const ACTION_LABELS: Record<string, string> = {
  create: 'Created', update: 'Updated', delete: 'Deleted', archive: 'Archived', mark_sold: 'Marked sold',
  import: 'Imported', bulk_delete: 'Bulk deleted', reset_password: 'Password reset', publish: 'Published',
  restore: 'Restored', upload: 'Uploaded', offline_sync: 'Offline sync', export: 'Exported', print: 'Printed',
  sign_in: 'Signed in', sign_in_failed: 'Sign-in failed', permanent_delete: 'Permanently deleted',
};
const MODULE_LABELS: Record<string, string> = {
  swine_records: 'Swine records', certificates: 'Certificates', users: 'User accounts', barangays: 'Barangays',
  legal_documents: 'Legal documents', messages: 'Messages', media: 'Media', registry_form: 'Registration form',
  system_configuration: 'System configuration', offline_sync: 'Offline sync', own_profile: 'Own profile', auth: 'Sign-in',
  'module:biosecurity_audits': 'Biosecurity audits', 'module:biosecurity_incidents': 'Biosecurity incidents',
  'module:takeoff_records': 'Take-off', 'module:marketing_alerts': 'Marketing alerts', 'module:certificate_templates': 'Certificate templates',
};
const label = (map: Record<string, string>, key: string) => map[key] || key.replace(/^module:/, '').replace(/[_-]+/g, ' ').replace(/^\w/, c => c.toUpperCase());
const formatTime = (iso: string) => new Date(iso).toLocaleString('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' });

/** Read-only view of who created, changed, exported or signed in, for administrators. */
export const ActivityLog: React.FC = () => {
  const [rows, setRows] = useState<ActivityLogEntry[]>([]);
  const [nextBefore, setNextBefore] = useState<string | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');
  const [loadingMore, setLoadingMore] = useState(false);
  const [filters, setFilters] = useState({ q: '', action: '', module: '', from: '', to: '' });
  const [applied, setApplied] = useState(filters);

  const load = useCallback(async (append: boolean, before: string | null) => {
    if (append) setLoadingMore(true); else setState('loading');
    setError('');
    try {
      const result = await fetchActivityLog({ ...applied, before, limit: 50 });
      setRows(previous => (append ? [...previous, ...result.data] : result.data));
      setNextBefore(result.nextBefore);
      setState('ready');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The activity log could not be loaded.');
      if (!append) setState('error');
    } finally {
      setLoadingMore(false);
    }
  }, [applied]);

  useEffect(() => { void load(false, null); }, [load]);

  const exportHeaders = ['Date and time (PH)', 'User', 'Role', 'Barangay', 'Action', 'Module', 'Record', 'Result', 'Details', 'IP address'];
  const exportRows = () => rows.map(r => [formatTime(r.at), r.actor, r.role, r.barangay, label(ACTION_LABELS, r.action), label(MODULE_LABELS, r.module), r.recordId || '', r.outcome, r.details, r.ip]);
  const input = 'rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs focus:outline-hidden focus:ring-2 focus:ring-emerald-600';

  return (
    <div className="mx-auto max-w-7xl space-y-5 px-4 py-6">
      <div className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <History className="h-5 w-5 text-emerald-700" />
            <div className="flex items-center gap-1.5 min-w-0">
              <h2 className="text-xl font-bold text-stone-900">Activity Log</h2>
              <InfoHint className="text-stone-500">Who created, changed, archived, exported or printed registry data, and every sign-in attempt. Entries cannot be edited or deleted.
            Times are Philippine time.</InfoHint>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void load(false, null)} className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50">
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
          <button type="button" disabled={!rows.length} onClick={() => downloadCsv('activity-log', exportHeaders, exportRows())} className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50 disabled:opacity-50">
            <Download className="h-3.5 w-3.5" /> Export CSV
          </button>
          <button type="button" disabled={!rows.length} onClick={() => { try { printDocument('activity-log', 'A4 landscape'); } catch (e) { setError(e instanceof Error ? e.message : 'Printing is not available.'); } }} className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50 disabled:opacity-50">
            <Printer className="h-3.5 w-3.5" /> Print
          </button>
        </div>
      </div>

      <form
        onSubmit={e => { e.preventDefault(); setApplied({ ...filters }); }}
        className="grid grid-cols-1 gap-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:grid-cols-2 lg:grid-cols-6"
      >
        <label className="lg:col-span-2 text-xs font-semibold text-stone-700">
          User or record
          <span className="relative mt-1 block">
            <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-stone-400" />
            <input value={filters.q} onChange={e => setFilters({ ...filters, q: e.target.value })} placeholder="Name, username or record ID" className={`${input} w-full pl-8`} />
          </span>
        </label>
        <label className="text-xs font-semibold text-stone-700">
          Action
          <select value={filters.action} onChange={e => setFilters({ ...filters, action: e.target.value })} className={`${input} mt-1 block w-full`}>
            <option value="">All actions</option>
            {Object.entries(ACTION_LABELS).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
          </select>
        </label>
        <label className="text-xs font-semibold text-stone-700">
          Module
          <select value={filters.module} onChange={e => setFilters({ ...filters, module: e.target.value })} className={`${input} mt-1 block w-full`}>
            <option value="">All modules</option>
            {Object.entries(MODULE_LABELS).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
          </select>
        </label>
        <label className="text-xs font-semibold text-stone-700">
          From
          <input type="date" value={filters.from} max={filters.to || undefined} onChange={e => setFilters({ ...filters, from: e.target.value })} className={`${input} mt-1 block w-full`} />
        </label>
        <label className="text-xs font-semibold text-stone-700">
          To
          <input type="date" value={filters.to} min={filters.from || undefined} onChange={e => setFilters({ ...filters, to: e.target.value })} className={`${input} mt-1 block w-full`} />
        </label>
        <div className="flex gap-2 sm:col-span-2 lg:col-span-6">
          <button type="submit" className="rounded-lg bg-emerald-700 px-4 py-1.5 text-xs font-bold text-white hover:bg-emerald-600">Apply filters</button>
          <button type="button" onClick={() => { const empty = { q: '', action: '', module: '', from: '', to: '' }; setFilters(empty); setApplied(empty); }} className="rounded-lg border border-stone-300 px-4 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50">Clear</button>
        </div>
      </form>

      {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}

      <div className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xs">
        {state === 'loading' ? (
          <p role="status" className="px-4 py-8 text-center text-sm text-stone-500">Loading activity…</p>
        ) : state === 'ready' && rows.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-stone-500">No activity matches these filters.</p>
        ) : state === 'ready' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-stone-200 bg-stone-100/80 text-[11px] uppercase tracking-wider text-stone-700">
                <tr>{['When', 'User', 'Action', 'Module', 'Record', 'Result', 'Details'].map(h => <th key={h} scope="col" className="px-4 py-3 font-semibold">{h}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-stone-200">
                {rows.map(r => (
                  <tr key={r.id} className="hover:bg-stone-50">
                    <td className="whitespace-nowrap px-4 py-2.5 text-stone-700">{formatTime(r.at)}</td>
                    <td className="px-4 py-2.5"><span className="font-semibold text-stone-900">{r.actor}</span><span className="block text-[11px] text-stone-500">{[r.role, r.barangay].filter(Boolean).join(' · ')}</span></td>
                    <td className="px-4 py-2.5 text-stone-800">{label(ACTION_LABELS, r.action)}</td>
                    <td className="px-4 py-2.5 text-stone-700">{label(MODULE_LABELS, r.module)}</td>
                    <td className="max-w-[14rem] truncate px-4 py-2.5 font-mono text-[11px] text-stone-600" title={r.recordId || ''}>{r.recordId || '—'}</td>
                    <td className="px-4 py-2.5"><span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${r.outcome === 'success' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}>{r.outcome === 'success' ? 'Success' : 'Failed'}</span></td>
                    <td className="px-4 py-2.5 text-stone-600">{r.details || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        {nextBefore && state === 'ready' && (
          <div className="border-t border-stone-100 p-3 text-center">
            <button type="button" disabled={loadingMore} onClick={() => void load(true, nextBefore)} className="rounded-lg border border-stone-300 px-4 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50 disabled:opacity-50">
              {loadingMore ? 'Loading…' : 'Load older entries'}
            </button>
          </div>
        )}
      </div>

      {/* Print-only version (hidden on screen) */}
      <div data-print-document="activity-log" className="hidden print:block printable-report-sheet text-black">
        <h1 className="text-lg font-bold">DA Hinunangan Swine Registry — Activity Log</h1>
        <p className="mb-3 text-xs">Printed {formatTime(new Date().toISOString())} • {rows.length} entries shown</p>
        <table className="w-full border-collapse text-[10px]">
          <thead><tr>{exportHeaders.map(h => <th key={h} className="border border-stone-500 bg-stone-100 px-1.5 py-1 text-left">{h}</th>)}</tr></thead>
          <tbody>{exportRows().map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j} className="border border-stone-400 px-1.5 py-1">{String(cell)}</td>)}</tr>)}</tbody>
        </table>
      </div>
    </div>
  );
};

export default ActivityLog;
