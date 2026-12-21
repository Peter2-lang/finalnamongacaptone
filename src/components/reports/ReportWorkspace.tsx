import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Columns as ColumnsIcon, Download, FileSpreadsheet, FileText, Pencil, Plus, Printer, RotateCcw, Trash2, X } from 'lucide-react';
import { ReportSheet } from './ReportSheet';
import { ReportTable } from './ReportTable';
import {
  DEFAULT_REPORT_SETTINGS, DENSITY_LABELS, MARGIN_LABELS, PAPER_INCHES, PAPER_LABELS, REPORT_DENSITIES, REPORT_MARGIN_OPTIONS,
  REPORT_PAPERS, normalizeReportSettings, pageGeometry, type ReportPageSettings,
} from '../../utils/reportLayout';
import {
  EMPTY_DRAFT, applyReportDraft, draftWithAdd, draftWithDelete, draftWithEdit, isDraftEmpty, reportTotals, sanitizeDraft,
  type ReportColumnDef, type ReportDraft, type ReportRow,
} from '../../utils/reportDraft';
import { exportReportExcel, exportReportWord, reportMatrix, saveBlob, type ReportExportSpec } from '../../utils/reportExport';
import { printDocument } from '../../utils/printUtils';
import { downloadElementAsPdf } from '../../utils/pdfUtils';
import { logExportEvent } from '../../services/activityLogApi';
import { InfoHint } from '../common/InfoHint';

function useStoredState<T>(key: string, initial: T, sanitize: (value: unknown) => T): [T, React.Dispatch<React.SetStateAction<T>>] {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw ? sanitize(JSON.parse(raw)) : initial;
    } catch { return initial; }
  });
  const loadedKey = useRef(key);
  useEffect(() => {
    if (loadedKey.current === key) return;
    loadedKey.current = key;
    try {
      const raw = localStorage.getItem(key);
      setValue(raw ? sanitize(JSON.parse(raw)) : initial);
    } catch { setValue(initial); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(() => {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage full or unavailable */ }
  }, [key, value]);
  return [value, setValue];
}

export interface ReportDocumentContext {
  rows: ReportRow[];
  columns: ReportColumnDef[];
  settings: ReportPageSettings;
}

export interface ReportWorkspaceProps {
  /** Print target and storage id, e.g. "official-report". */
  reportId: string;
  /** Separates saved settings/edits per signed-in user. */
  storageScope: string;
  title: string;
  subtitle?: string;
  /** Office lines for Word/Excel (the printed header is renderHeader). */
  headerLines: string[];
  columns: ReportColumnDef[];
  rows: ReportRow[];
  defaultSettings?: Partial<ReportPageSettings>;
  numbered?: boolean;
  showTotals?: boolean;
  fileName: string;
  canEdit?: boolean;
  /** Printed header (logos, office, title). */
  renderHeader: (context: ReportDocumentContext) => React.ReactNode;
  /** Summary shown above the table, printed and exported. */
  summary?: (rows: ReportRow[]) => Array<{ label: string; value: string }>;
  note?: string;
  signatories?: Array<{ role: string; name: string; title: string }>;
  logos?: ReportExportSpec['logos'];
  /** Extra controls (filters) shown above the settings. */
  filters?: React.ReactNode;
  onNotice?: (message: string) => void;
  emptyText?: string;
}

const selectClass = 'w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500';
const labelClass = 'space-y-1 text-[10px] font-black uppercase tracking-wide text-stone-500';

export function ReportWorkspace(props: ReportWorkspaceProps) {
  const {
    reportId, storageScope, title, subtitle, headerLines, columns, rows: generatedRows, numbered = true, showTotals = true,
    fileName, canEdit = true, renderHeader, summary, note, signatories, logos, filters, onNotice, emptyText,
  } = props;
  const base = `da_report_${reportId}_${storageScope}`;
  const defaults = useMemo(() => normalizeReportSettings({ ...DEFAULT_REPORT_SETTINGS, ...props.defaultSettings }), [props.defaultSettings]);
  const [settings, setSettings] = useStoredState<ReportPageSettings>(`${base}_settings`, defaults, value => normalizeReportSettings(value as Partial<ReportPageSettings>, defaults));
  const defaultHidden = useMemo(() => columns.filter(column => column.defaultHidden).map(column => column.key), [columns]);
  const [hiddenKeys, setHiddenKeys] = useStoredState<string[]>(`${base}_hidden`, defaultHidden, value => Array.isArray(value) ? value.filter(item => typeof item === 'string') : defaultHidden);
  const [draft, setDraft] = useStoredState<ReportDraft>(`${base}_draft`, EMPTY_DRAFT, sanitizeDraft);
  const [isColumnPickerOpen, setIsColumnPickerOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editorRow, setEditorRow] = useState<ReportRow | 'new' | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [capturing, setCapturing] = useState(false);
  const documentRef = useRef<HTMLDivElement | null>(null);

  const visibleColumns = useMemo(() => columns.filter(column => !hiddenKeys.includes(column.key)), [columns, hiddenKeys]);
  const rows = useMemo(() => applyReportDraft(generatedRows, draft), [generatedRows, draft]);
  const totals = useMemo(() => showTotals ? reportTotals(rows, visibleColumns) : undefined, [rows, visibleColumns, showTotals]);
  const summaryItems = useMemo(() => summary?.(rows) || [], [summary, rows]);
  const geometry = pageGeometry(settings);
  const edited = !isDraftEmpty(draft);
  const notify = (message: string) => onNotice?.(message);

  const toggleColumn = (key: string) => {
    setHiddenKeys(previous => {
      if (previous.includes(key)) return previous.filter(item => item !== key);
      // Keep at least one column on.
      if (columns.length - previous.length <= 1) return previous;
      return [...previous, key];
    });
  };

  const spec = (): ReportExportSpec => ({
    fileName: `${fileName}-${geometry.label.replace(/\s+/g, '-')}`,
    settings,
    headerLines,
    title,
    subtitle,
    summary: summaryItems,
    columns: visibleColumns,
    rows,
    numbered,
    totals,
    note,
    signatories,
    logos,
  });

  const run = async (label: string, action: () => Promise<void> | void, done: string) => {
    if (busy) return;
    if (rows.length === 0) { notify('Nothing to export: no rows match the selected filters.'); return; }
    setBusy(label);
    try {
      await action();
      notify(done);
    } catch (error) {
      notify(error instanceof Error ? `${label} failed: ${error.message}` : `${label} failed.`);
    } finally {
      setBusy(null);
    }
  };

  const handlePrint = () => {
    try { printDocument(reportId, geometry.cssPageSize, geometry.cssMargin); }
    catch (error) { notify(error instanceof Error ? error.message : 'Printing is unavailable.'); }
  };
  const handlePdf = () => run('PDF', async () => {
    setCapturing(true);
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    try {
      if (!documentRef.current) throw new Error('The report is not ready.');
      const [w, h] = PAPER_INCHES[settings.paper];
      await downloadElementAsPdf(documentRef.current, `${spec().fileName}.pdf`, {
        format: [Math.round(w * 25.4 * 10) / 10, Math.round(h * 25.4 * 10) / 10],
        orientation: settings.orientation,
        marginMm: Math.round(geometry.marginIn * 25.4 * 10) / 10,
      });
    } finally {
      setCapturing(false);
    }
  }, 'PDF downloaded.');
  const handleWord = () => run('Word export', async () => { await exportReportWord(spec()); logExportEvent(reportId, 'doc', rows.length); }, 'Word document downloaded.');
  const handleExcel = () => run('Excel export', async () => { await exportReportExcel(spec()); logExportEvent(reportId, 'xlsx', rows.length); }, 'Excel workbook downloaded.');
  const handleCsv = () => run('CSV export', () => {
    const { header, body, totals: totalRow } = reportMatrix(spec());
    const cell = (value: string) => /[",\n\r]/.test(value) || /^[=+\-@]/.test(value) ? `"${(/^[=+\-@]/.test(value) ? `'${value}` : value).replace(/"/g, '""')}"` : value;
    const csv = [header, ...body, ...(totalRow ? [totalRow] : [])].map(line => line.map(cell).join(',')).join('\r\n');
    saveBlob(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' }), `${spec().fileName}.csv`);
    logExportEvent(reportId, 'csv', rows.length);
  }, 'CSV downloaded.');

  const exportButton = 'inline-flex min-h-10 items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-50';

  return (
    <div className="space-y-4">
      <section aria-label={`${title} settings`} className="no-print space-y-4 rounded-2xl border border-stone-200 bg-white p-4 shadow-2xs sm:p-5">
        {filters}
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <label className={labelClass}>
            <span>Paper size</span>
            <select aria-label="Paper size" value={settings.paper} onChange={event => setSettings(previous => ({ ...previous, paper: event.target.value as ReportPageSettings['paper'] }))} className={selectClass}>
              {REPORT_PAPERS.map(paper => <option key={paper} value={paper}>{PAPER_LABELS[paper]}</option>)}
            </select>
          </label>
          <label className={labelClass}>
            <span>Orientation</span>
            <select aria-label="Orientation" value={settings.orientation} onChange={event => setSettings(previous => ({ ...previous, orientation: event.target.value as ReportPageSettings['orientation'] }))} className={selectClass}>
              <option value="landscape">Landscape</option>
              <option value="portrait">Portrait</option>
            </select>
          </label>
          <label className={labelClass}>
            <span>Margins</span>
            <select aria-label="Margins" value={settings.margins} onChange={event => setSettings(previous => ({ ...previous, margins: event.target.value as ReportPageSettings['margins'] }))} className={selectClass}>
              {REPORT_MARGIN_OPTIONS.map(margin => <option key={margin} value={margin}>{MARGIN_LABELS[margin]}</option>)}
            </select>
          </label>
          <label className={labelClass}>
            <span>Row density</span>
            <select aria-label="Row density" value={settings.density} onChange={event => setSettings(previous => ({ ...previous, density: event.target.value as ReportPageSettings['density'] }))} className={selectClass}>
              {REPORT_DENSITIES.map(density => <option key={density} value={density}>{DENSITY_LABELS[density]}</option>)}
            </select>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-stone-100 pt-3">
          <div className="relative">
            <button type="button" aria-expanded={isColumnPickerOpen} onClick={() => setIsColumnPickerOpen(open => !open)} className={`${exportButton} border border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100`}>
              <ColumnsIcon className="h-4 w-4" /> Columns ({visibleColumns.length}/{columns.length})
            </button>
            {isColumnPickerOpen && (
              <div role="dialog" aria-label="Report columns" className="absolute left-0 top-full z-40 mt-2 w-72 space-y-1 rounded-2xl border border-stone-200 bg-white p-3 shadow-xl">
                <div className="flex items-center justify-between border-b border-stone-100 pb-2">
                  <span className="text-xs font-black text-slate-900">Columns in this report</span>
                  <button type="button" aria-label="Close" onClick={() => setIsColumnPickerOpen(false)} className="rounded-lg p-1 text-stone-500 hover:bg-stone-100"><X className="h-3.5 w-3.5" /></button>
                </div>
                <div className="max-h-72 space-y-0.5 overflow-y-auto pr-1">
                  {columns.map(column => (
                    <label key={column.key} className="flex cursor-pointer items-center gap-2.5 rounded-lg p-1.5 text-xs font-semibold text-stone-700 hover:bg-slate-50">
                      <input type="checkbox" checked={!hiddenKeys.includes(column.key)} onChange={() => toggleColumn(column.key)} className="h-3.5 w-3.5 rounded text-blue-600" />
                      {column.label}
                    </label>
                  ))}
                </div>
                <button type="button" onClick={() => setHiddenKeys(defaultHidden)} className="w-full rounded-lg border border-stone-200 py-1.5 text-[11px] font-bold text-stone-600 hover:bg-stone-50">Show default columns</button>
              </div>
            )}
          </div>

          {canEdit && (
            <>
              <button type="button" aria-pressed={isEditing} onClick={() => setIsEditing(on => !on)} className={`${exportButton} border ${isEditing ? 'border-amber-500 bg-amber-100 text-amber-900' : 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'}`}>
                <Pencil className="h-4 w-4" /> {isEditing ? 'Done editing' : 'Edit rows'}
              </button>
              <button type="button" onClick={() => setEditorRow('new')} className={`${exportButton} border border-amber-200 bg-white text-amber-800 hover:bg-amber-50`}>
                <Plus className="h-4 w-4" /> Add row
              </button>
              {edited && (
                <button type="button" onClick={() => { if (window.confirm('Undo all edits, deleted and added rows in this report?')) setDraft(EMPTY_DRAFT); }} className={`${exportButton} border border-stone-300 bg-white text-stone-700 hover:bg-stone-50`}>
                  <RotateCcw className="h-4 w-4" /> Reset edits
                </button>
              )}
            </>
          )}

          <div className="ml-auto flex flex-wrap items-center gap-2">
            <button type="button" onClick={handlePrint} className={`${exportButton} bg-emerald-800 text-white hover:bg-emerald-900`}><Printer className="h-4 w-4" /> Print</button>
            <button type="button" disabled={Boolean(busy)} onClick={handlePdf} className={`${exportButton} bg-blue-700 text-white hover:bg-blue-800`}><FileText className="h-4 w-4" /> {busy === 'PDF' ? 'Preparing…' : 'PDF'}</button>
            <button type="button" disabled={Boolean(busy)} onClick={handleWord} className={`${exportButton} border border-blue-300 bg-white text-blue-800 hover:bg-blue-50`}><FileText className="h-4 w-4" /> {busy === 'Word export' ? 'Preparing…' : 'Word'}</button>
            <button type="button" disabled={Boolean(busy)} onClick={handleExcel} className={`${exportButton} border border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-50`}><FileSpreadsheet className="h-4 w-4" /> {busy === 'Excel export' ? 'Preparing…' : 'Excel'}</button>
            <button type="button" disabled={Boolean(busy)} onClick={handleCsv} className={`${exportButton} border border-stone-300 bg-white text-stone-700 hover:bg-stone-50`}><Download className="h-4 w-4" /> CSV</button>
          </div>
        </div>
        {(edited || isEditing) && (
          <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-900">
            {isEditing ? 'Click a row in the preview to edit or delete it. ' : ''}
            Edits change this report only (print and exports); the registry and certificate records are not changed.
            {edited ? ` ${Object.keys(draft.edits).length} edited · ${draft.deleted.length} deleted · ${draft.added.length} added.` : ''}
          </p>
        )}
      </section>

      <ReportSheet target={reportId} settings={settings} capturing={capturing} documentRef={documentRef}>
        <div className="space-y-4">
          {renderHeader({ rows, columns: visibleColumns, settings })}
          {summaryItems.length > 0 && (
            <div className="grid gap-2 font-sans" style={{ gridTemplateColumns: `repeat(${Math.min(4, summaryItems.length)}, minmax(0, 1fr))` }}>
              {summaryItems.map(item => (
                <div key={item.label} className="rounded-lg border border-stone-300 px-2 py-1.5 text-center">
                  <div className="text-[9px] font-bold uppercase tracking-wide text-stone-600">{item.label}</div>
                  <div className="text-sm font-black text-slate-900">{item.value}</div>
                </div>
              ))}
            </div>
          )}
          <ReportTable
            columns={visibleColumns}
            rows={rows}
            settings={settings}
            numbered={numbered}
            totals={totals}
            editable={canEdit && isEditing}
            onRowClick={row => setEditorRow(row)}
            emptyText={emptyText}
          />
          {note && <p className="font-sans text-[11px] leading-relaxed text-stone-700">{note}</p>}
          {signatories && signatories.length > 0 && (
            <div className="report-signatories grid gap-6 pt-6 font-sans" style={{ gridTemplateColumns: `repeat(${signatories.length}, minmax(0, 1fr))`, breakInside: 'avoid' }}>
              {signatories.map(signatory => (
                <div key={signatory.role} className="text-center text-xs">
                  <p className="mb-6 font-semibold text-stone-600">{signatory.role}</p>
                  <div className="border-b border-black pb-1 font-bold uppercase">{signatory.name}</div>
                  <p className="pt-0.5 text-[10px] font-semibold text-stone-600">{signatory.title}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </ReportSheet>

      {editorRow && (
        <ReportRowEditor
          columns={columns}
          row={editorRow === 'new' ? null : editorRow}
          onClose={() => setEditorRow(null)}
          onSave={cells => {
            setDraft(previous => editorRow === 'new' ? draftWithAdd(previous, cells) : draftWithEdit(previous, editorRow, cells));
            setEditorRow(null);
          }}
          onDelete={editorRow === 'new' ? undefined : () => {
            setDraft(previous => draftWithDelete(previous, editorRow.id));
            setEditorRow(null);
          }}
        />
      )}
    </div>
  );
}

function ReportRowEditor({ columns, row, onClose, onSave, onDelete }: {
  columns: ReportColumnDef[];
  row: ReportRow | null;
  onClose: () => void;
  onSave: (cells: Record<string, string>) => void;
  onDelete?: () => void;
}) {
  const [cells, setCells] = useState<Record<string, string>>(() => Object.fromEntries(columns.map(column => [column.key, row?.cells[column.key] ?? ''])));
  const [confirmDelete, setConfirmDelete] = useState(false);
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; };
  }, []);
  const filled = Object.values(cells).some(value => value.trim());

  return (
    <div className="no-print fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto bg-slate-950/50 p-4 sm:p-8" role="dialog" aria-modal="true" aria-label={row ? 'Edit report row' : 'Add report row'}>
      <form
        className="w-full max-w-2xl space-y-4 rounded-2xl bg-white p-5 shadow-2xl"
        onSubmit={event => { event.preventDefault(); if (filled) onSave(Object.fromEntries(Object.entries(cells).map(([key, value]) => [key, value.trim()]))); }}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-1.5 min-w-0">
              <h3 className="text-base font-black text-slate-900">{row ? 'Edit report row' : 'Add a row to this report'}</h3>
              <InfoHint className="text-stone-500">Applies to this report's print and exports only; registry records are not changed.</InfoHint>
            </div>
          </div>
          <button type="button" aria-label="Close" onClick={onClose} className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-100"><X className="h-4 w-4" /></button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {columns.map((column, index) => (
            <label key={column.key} className="space-y-1 text-[11px] font-bold text-stone-600">
              <span>{column.label}</span>
              <input
                autoFocus={index === 0}
                value={cells[column.key] ?? ''}
                inputMode={column.numeric ? 'decimal' : undefined}
                onChange={event => setCells(previous => ({ ...previous, [column.key]: event.target.value }))}
                maxLength={500}
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </label>
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-3">
          {onDelete ? (
            confirmDelete ? (
              <span className="flex items-center gap-2 text-xs font-bold text-red-700">
                Remove this row from the report?
                <button type="button" onClick={onDelete} className="rounded-lg bg-red-600 px-3 py-1.5 text-white hover:bg-red-700">Delete</button>
                <button type="button" onClick={() => setConfirmDelete(false)} className="rounded-lg border border-stone-300 px-3 py-1.5 text-stone-700">Keep</button>
              </span>
            ) : (
              <button type="button" onClick={() => setConfirmDelete(true)} className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 px-3 py-2 text-xs font-bold text-red-700 hover:bg-red-50">
                <Trash2 className="h-4 w-4" /> Delete row
              </button>
            )
          ) : <span />}
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="rounded-xl border border-stone-300 px-4 py-2 text-xs font-bold text-stone-700 hover:bg-stone-50">Cancel</button>
            <button type="submit" disabled={!filled} className="rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50">{row ? 'Save changes' : 'Add row'}</button>
          </div>
        </div>
      </form>
    </div>
  );
}
