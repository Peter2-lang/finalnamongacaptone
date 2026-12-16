import React from 'react';
import { Download, FileText, Printer } from 'lucide-react';

interface DocumentExportBarProps {
  title: string;
  subtitle?: string;
  /** Number of rows in the document; actions are disabled when it is 0. */
  count: number;
  onPrint: () => void;
  onDownloadPdf: () => void;
  onExportCsv?: () => void;
  isGeneratingPdf?: boolean;
  emptyHint?: string;
}

/** Print / Download PDF / Export CSV actions shown above every printable report tab. */
export const DocumentExportBar: React.FC<DocumentExportBarProps> = ({
  title, subtitle, count, onPrint, onDownloadPdf, onExportCsv, isGeneratingPdf = false, emptyHint = 'Nothing to print yet for the current filters.',
}) => {
  const empty = count === 0;
  return (
    <div className="no-print flex flex-wrap items-center justify-between gap-3 px-1">
      <div className="min-w-0">
        <h2 className="text-base font-black text-slate-900">{title}</h2>
        <p className="text-xs text-stone-500">{empty ? emptyHint : subtitle}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onPrint}
          disabled={empty}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Printer className="h-4 w-4" aria-hidden="true" />
          <span>Print</span>
        </button>
        <button
          type="button"
          onClick={onDownloadPdf}
          disabled={empty || isGeneratingPdf}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <FileText className="h-4 w-4" aria-hidden="true" />
          <span>{isGeneratingPdf ? 'Generating PDF…' : 'Download PDF'}</span>
        </button>
        {onExportCsv && (
          <button
            type="button"
            onClick={onExportCsv}
            disabled={empty}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-bold text-emerald-800 transition hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>Export CSV</span>
          </button>
        )}
      </div>
    </div>
  );
};
