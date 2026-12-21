import React, { useState } from 'react';
import { Loader2, MapPin, X } from 'lucide-react';
import { requestJson } from '../../services/http';

interface AutoPinSummary {
  records: number;
  farms: number;
  alreadyLocated: number;
  byBarangay: Record<string, { records: number; farms: number }>;
  skippedCount: number;
  updated?: number;
}

/**
 * Admin tool: give every swine record without GPS an approximate pin inside its own barangay
 * (one pin per farm). Records that already have GPS are not changed.
 */
export const AutoPinControl: React.FC<{ missing: number; onDone?: () => void }> = ({ missing, onDone }) => {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<AutoPinSummary | null>(null);
  const [result, setResult] = useState<AutoPinSummary | null>(null);
  const [error, setError] = useState('');

  const call = async (apply: boolean) => {
    setBusy(true);
    setError('');
    try {
      const data = await requestJson<AutoPinSummary>('/api/admin/gis/auto-pin', { method: 'POST', body: JSON.stringify({ apply }) });
      if (apply) {
        setResult(data);
        window.dispatchEvent(new Event('da_registry_refresh_requested'));
        onDone?.();
      } else setPreview(data);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Unable to pin farms.');
    } finally {
      setBusy(false);
    }
  };

  if (missing <= 0 && !open) return null;
  const rows = Object.entries((result || preview)?.byBarangay || {}).sort((a, b) => b[1].records - a[1].records);

  return (
    <>
      <button
        type="button"
        onClick={() => { setOpen(true); setResult(null); setPreview(null); void call(false); }}
        className="absolute bottom-10 left-2 z-40 flex items-center gap-1.5 rounded-lg bg-emerald-700 px-2.5 py-1.5 text-[11px] font-bold text-white shadow-lg hover:bg-emerald-600"
      >
        <MapPin className="h-3.5 w-3.5" /> Pin {missing} swine without GPS
      </button>
      {open && (
        <div role="dialog" aria-modal="true" aria-label="Pin swine without GPS" className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/60 p-4"
          onClick={event => { if (event.target === event.currentTarget && !busy) setOpen(false); }}>
          <div className="w-full max-w-lg rounded-2xl bg-white p-5 text-sm text-stone-800 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <h3 className="text-base font-black text-emerald-950">Pin swine without GPS</h3>
              <button type="button" aria-label="Close" disabled={busy} onClick={() => setOpen(false)} className="rounded-lg p-1 hover:bg-stone-100"><X className="h-4 w-4" /></button>
            </div>
            <p className="mt-2 text-xs text-stone-600">
              Each farm without GPS gets one approximate pin inside its own barangay (all its swine share it). If the farm already has a located pig in that barangay, that spot is used. Swine that already have GPS are not changed. Pins show as <strong>approximate</strong> until the real GPS is recorded.
            </p>
            {busy && <p role="status" className="mt-4 flex items-center gap-2 text-xs"><Loader2 className="h-4 w-4 animate-spin" /> {preview ? 'Pinning…' : 'Checking records…'}</p>}
            {error && <p role="alert" className="mt-4 text-xs font-semibold text-red-700">{error}</p>}
            {(preview || result) && !busy && (
              <div className="mt-4 space-y-3">
                {result ? (
                  <p className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-900">
                    Done: {result.updated} swine in {result.farms} farms were pinned. {result.alreadyLocated} swine with GPS were left as they are.
                  </p>
                ) : (
                  <p className="rounded-xl border border-stone-200 bg-stone-50 p-3 text-xs">
                    <strong>{preview!.records}</strong> swine in <strong>{preview!.farms}</strong> farms across <strong>{rows.length}</strong> barangays will be pinned. <strong>{preview!.alreadyLocated}</strong> swine with GPS will not be touched.
                    {preview!.skippedCount > 0 && <> {preview!.skippedCount} record(s) have an unknown barangay and will be skipped.</>}
                  </p>
                )}
                <div className="max-h-48 overflow-y-auto rounded-xl border border-stone-200">
                  <table className="w-full text-xs">
                    <thead className="sticky top-0 bg-stone-100 text-left"><tr><th className="px-2 py-1">Barangay</th><th className="px-2 py-1 text-right">Farms</th><th className="px-2 py-1 text-right">Swine</th></tr></thead>
                    <tbody>{rows.map(([name, stats]) => (
                      <tr key={name} className="border-t border-stone-100"><td className="px-2 py-1">{name}</td><td className="px-2 py-1 text-right">{stats.farms}</td><td className="px-2 py-1 text-right">{stats.records}</td></tr>
                    ))}</tbody>
                  </table>
                </div>
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setOpen(false)} className="rounded-lg border border-stone-300 px-3 py-2 text-xs">{result ? 'Close' : 'Cancel'}</button>
                  {!result && preview!.records > 0 && (
                    <button type="button" onClick={() => void call(true)} className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-800">
                      Pin {preview!.records} swine
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
};
