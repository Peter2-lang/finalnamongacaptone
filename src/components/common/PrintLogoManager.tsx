import React, { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ImagePlus, Loader2, RefreshCw, Save, Trash2, X } from 'lucide-react';
import { savePrintLogos, usePrintLogos } from '../../hooks/usePrintLogos';
import { MAX_PRINT_LOGOS, orderedEnabledLogos, type PrintLogo, type PrintLogoPosition } from '../../utils/printLogos';
import { InfoHint } from './InfoHint';
import { ImageLinkInput, type ResolvedImageLink } from './ImageLinkInput';

const MAX_SIDE = 360;

/** Reads an image file and shrinks it to at most 360 px, keeping transparency (PNG). */
function fileToLogoDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!/^image\/(png|jpe?g|webp|gif|svg\+xml)$/.test(file.type)) return reject(new Error('Choose a PNG, JPG, WEBP, GIF or SVG image.'));
    if (file.size > 8 * 1024 * 1024) return reject(new Error('The image is larger than 8 MB.'));
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const w = img.naturalWidth || MAX_SIDE, h = img.naturalHeight || MAX_SIDE;
      const scale = Math.min(1, MAX_SIDE / Math.max(w, h));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(w * scale)); canvas.height = Math.max(1, Math.round(h * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) { URL.revokeObjectURL(url); return reject(new Error('This browser cannot process images.')); }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('The image could not be read.')); };
    img.src = url;
  });
}

const POSITION_LABEL: Record<PrintLogoPosition, string> = { left: 'Left of the header', center: 'Center (between)', right: 'Right of the header' };

export const PrintLogoManager: React.FC<{ isOpen: boolean; onClose: () => void; canEdit: boolean }> = ({ isOpen, onClose, canEdit }) => {
  const saved = usePrintLogos();
  const [draft, setDraft] = useState<PrintLogo[]>(saved);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const addInput = useRef<HTMLInputElement>(null);
  const replaceInput = useRef<HTMLInputElement>(null);
  const replaceTarget = useRef<string | null>(null);

  useEffect(() => { if (isOpen) { setDraft(saved); setMessage(null); } }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape' && !busy) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, busy, onClose]);
  if (!isOpen) return null;

  const update = (id: string, patch: Partial<PrintLogo>) => setDraft(list => list.map(logo => (logo.id === id ? { ...logo, ...patch } : logo)));
  const move = (index: number, delta: number) => setDraft(list => {
    const next = [...list]; const target = index + delta;
    if (target < 0 || target >= next.length) return list;
    [next[index], next[target]] = [next[target], next[index]];
    return next;
  });
  // An image link is copied into the document when the site allows it; otherwise the https link is kept.
  const linkImageUrl = async (image: ResolvedImageLink) => image.file ? fileToLogoDataUrl(image.file) : image.url;
  const onAddLink = async (image: ResolvedImageLink) => {
    if (draft.length >= MAX_PRINT_LOGOS) throw new Error(`At most ${MAX_PRINT_LOGOS} logos.`);
    const imageUrl = await linkImageUrl(image);
    const used = new Set(draft.filter(l => l.enabled).map(l => l.position));
    const position: PrintLogoPosition = !used.has('left') ? 'left' : !used.has('right') ? 'right' : 'center';
    const name = (image.url.split('/').pop() || 'Logo').split(/[?#]/)[0].replace(/\.[^.]+$/, '').slice(0, 60) || 'Logo';
    setDraft(list => [...list, { id: `logo-${Date.now().toString(36)}`, name, imageUrl, position, enabled: true }]);
    setMessage(null);
  };
  const onAdd = async (file?: File) => {
    if (!file) return;
    try {
      const imageUrl = await fileToLogoDataUrl(file);
      const used = new Set(draft.filter(l => l.enabled).map(l => l.position));
      const position: PrintLogoPosition = !used.has('left') ? 'left' : !used.has('right') ? 'right' : 'center';
      setDraft(list => [...list, { id: `logo-${Date.now().toString(36)}`, name: file.name.replace(/\.[^.]+$/, '').slice(0, 60) || 'Logo', imageUrl, position, enabled: true }]);
      setMessage(null);
    } catch (error) { setMessage({ kind: 'error', text: error instanceof Error ? error.message : 'Unable to add the logo.' }); }
  };
  const onReplace = async (file?: File) => {
    const id = replaceTarget.current; replaceTarget.current = null;
    if (!file || !id) return;
    try { update(id, { imageUrl: await fileToLogoDataUrl(file) }); setMessage(null); }
    catch (error) { setMessage({ kind: 'error', text: error instanceof Error ? error.message : 'Unable to replace the logo.' }); }
  };
  const onSave = async () => {
    setBusy(true); setMessage(null);
    try { await savePrintLogos(draft); setMessage({ kind: 'ok', text: 'Saved. These logos now appear on every printed report and document.' }); }
    catch (error) { setMessage({ kind: 'error', text: error instanceof Error ? error.message : 'Unable to save the logos.' }); }
    finally { setBusy(false); }
  };
  const preview = orderedEnabledLogos(draft);
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);

  return (
    <div className="no-print fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-3 backdrop-blur-xs" role="dialog" aria-modal="true" aria-labelledby="print-logo-title">
      <div className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-stone-200 bg-stone-900 px-5 py-4 text-white">
          <div>
            <div className="flex items-center gap-1.5 min-w-0">
              <h2 id="print-logo-title" className="text-sm font-black">Logos on printed documents</h2>
              <InfoHint className="text-stone-300">The logos set here print on all official reports, masterlists, transmittals, gate passes, and record printouts.</InfoHint>
            </div>
          </div>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Close" className="rounded-lg p-1.5 text-stone-300 hover:bg-white/10 hover:text-white"><X className="h-5 w-5" /></button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
          <div className="rounded-xl border border-stone-200 bg-stone-50 p-4">
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-stone-500">Print header preview</p>
            <div className="flex items-center justify-between gap-3 rounded-lg border border-stone-200 bg-white px-4 py-3">
              <div className="flex min-w-[64px] gap-2">{draft.filter(l => l.enabled && l.position === 'left').map(l => <img key={l.id} src={l.imageUrl} alt={l.name} className="h-14 w-14 object-contain" />)}</div>
              <div className="flex flex-col items-center text-center">
                <div className="mb-1 flex gap-2">{draft.filter(l => l.enabled && l.position === 'center').map(l => <img key={l.id} src={l.imageUrl} alt={l.name} className="h-10 w-10 object-contain" />)}</div>
                <p className="text-[10px] uppercase tracking-wider text-stone-500">Republic of the Philippines • Province of Southern Leyte</p>
                <p className="text-sm font-black text-stone-900">MUNICIPALITY OF HINUNANGAN</p>
                <p className="text-[11px] font-bold text-emerald-800">OFFICE OF THE MUNICIPAL AGRICULTURIST</p>
              </div>
              <div className="flex min-w-[64px] justify-end gap-2">{draft.filter(l => l.enabled && l.position === 'right').map(l => <img key={l.id} src={l.imageUrl} alt={l.name} className="h-14 w-14 object-contain" />)}</div>
            </div>
            {!preview.length && <p className="mt-2 text-[11px] text-stone-500">No logos set: documents print their built-in official seals.</p>}
          </div>

          <ul className="space-y-2">
            {draft.map((logo, index) => (
              <li key={logo.id} className={`flex flex-wrap items-center gap-3 rounded-xl border p-3 ${logo.enabled ? 'border-stone-200' : 'border-dashed border-stone-300 opacity-70'}`}>
                <img src={logo.imageUrl} alt="" className="h-14 w-14 shrink-0 rounded-lg border border-stone-200 bg-[repeating-conic-gradient(#f4f4f5_0_25%,#fff_0_50%)] bg-[length:12px_12px] object-contain p-1" />
                <div className="grid min-w-[200px] flex-1 gap-2 sm:grid-cols-2">
                  <label className="text-[11px] font-semibold text-stone-600">Name
                    <input value={logo.name} disabled={!canEdit} onChange={e => update(logo.id, { name: e.target.value })} className="mt-0.5 block w-full rounded-lg border border-stone-300 px-2 py-1.5 text-xs text-stone-900" />
                  </label>
                  <label className="text-[11px] font-semibold text-stone-600">Position
                    <select value={logo.position} disabled={!canEdit} onChange={e => update(logo.id, { position: e.target.value as PrintLogoPosition })} className="mt-0.5 block w-full rounded-lg border border-stone-300 px-2 py-1.5 text-xs text-stone-900">
                      {(Object.keys(POSITION_LABEL) as PrintLogoPosition[]).map(p => <option key={p} value={p}>{POSITION_LABEL[p]}</option>)}
                    </select>
                  </label>
                </div>
                {canEdit && (
                  <div className="flex items-center gap-1">
                    <label className="mr-1 inline-flex items-center gap-1.5 text-[11px] font-semibold text-stone-700"><input type="checkbox" checked={logo.enabled} onChange={e => update(logo.id, { enabled: e.target.checked })} /> Print</label>
                    <button type="button" title="Move up" aria-label={`Move ${logo.name} up`} onClick={() => move(index, -1)} disabled={index === 0} className="rounded-lg p-1.5 text-stone-600 hover:bg-stone-100 disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button>
                    <button type="button" title="Move down" aria-label={`Move ${logo.name} down`} onClick={() => move(index, 1)} disabled={index === draft.length - 1} className="rounded-lg p-1.5 text-stone-600 hover:bg-stone-100 disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button>
                    <button type="button" title="Replace image (upload)" aria-label={`Replace ${logo.name} image`} onClick={() => { replaceTarget.current = logo.id; replaceInput.current?.click(); }} className="rounded-lg p-1.5 text-stone-600 hover:bg-stone-100"><RefreshCw className="h-4 w-4" /></button>
                    <button type="button" title="Delete" aria-label={`Delete ${logo.name}`} onClick={() => { if (window.confirm(`Delete the logo "${logo.name}"?`)) setDraft(list => list.filter(l => l.id !== logo.id)); }} className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50"><Trash2 className="h-4 w-4" /></button>
                  </div>
                )}
                {canEdit && (
                  <div className="w-full">
                    <ImageLinkInput compact label="Replace with an image link" disabled={busy}
                      onResolved={async image => { update(logo.id, { imageUrl: await linkImageUrl(image) }); setMessage(null); }} />
                  </div>
                )}
              </li>
            ))}
          </ul>
          {!draft.length && <p className="rounded-xl border border-dashed border-stone-300 p-4 text-center text-xs text-stone-500">No logos yet. Add the DA, municipal, or other official logos to print them on documents.</p>}
          {!canEdit && <p className="text-[11px] text-stone-500">Only administrators can change the logos.</p>}
          {message && <p role={message.kind === 'error' ? 'alert' : 'status'} className={`rounded-lg px-3 py-2 text-xs font-semibold ${message.kind === 'error' ? 'bg-rose-50 text-rose-800' : 'bg-emerald-50 text-emerald-800'}`}>{message.text}</p>}
        </div>

        {canEdit && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-200 bg-stone-50 px-5 py-3">
            <button type="button" onClick={() => addInput.current?.click()} disabled={draft.length >= MAX_PRINT_LOGOS || busy} className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-bold text-stone-800 hover:bg-stone-100 disabled:opacity-50">
              <ImagePlus className="h-4 w-4" /> Add logo {draft.length >= MAX_PRINT_LOGOS ? `(max ${MAX_PRINT_LOGOS})` : ''}
            </button>
            <div className="min-w-[240px] flex-1">
              <ImageLinkInput compact label="Or add a logo from an image link" disabled={busy || draft.length >= MAX_PRINT_LOGOS} onResolved={onAddLink} />
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={onClose} disabled={busy} className="rounded-xl px-3 py-2 text-xs font-bold text-stone-600 hover:bg-stone-200">Close</button>
              <button type="button" onClick={() => void onSave()} disabled={busy || !dirty} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-600 disabled:opacity-50">
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save logos
              </button>
            </div>
          </div>
        )}
        <input ref={addInput} type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml" className="hidden" onChange={e => { void onAdd(e.target.files?.[0]); e.target.value = ''; }} />
        <input ref={replaceInput} type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml" className="hidden" onChange={e => { void onReplace(e.target.files?.[0]); e.target.value = ''; }} />
      </div>
    </div>
  );
};
