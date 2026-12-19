import React from 'react';
import type { ReportColumnDef, ReportRow } from '../../utils/reportDraft';
import { fitTable, pageGeometry, reportColumnWeights, type ReportPageSettings } from '../../utils/reportLayout';

/**
 * A report table sized for the page: column widths and text size come from fitTable, so any paper,
 * orientation or number of switched-on columns fits the page width (text wraps inside its cell).
 * The same element is shown in the preview and printed.
 */
export function ReportTable({ columns, rows, settings, numbered = true, totals, editable = false, onRowClick, emptyText = 'No records match the selected filters.' }: {
  columns: ReportColumnDef[];
  rows: ReportRow[];
  settings: ReportPageSettings;
  numbered?: boolean;
  totals?: Record<string, string>;
  editable?: boolean;
  onRowClick?: (row: ReportRow) => void;
  emptyText?: string;
}) {
  const geometry = pageGeometry(settings);
  const weights = reportColumnWeights(columns, numbered);
  const fit = fitTable(weights, geometry.contentWidthPx, settings.density);
  const cellStyle: React.CSSProperties = { padding: `${fit.padY}px ${fit.padX}px`, fontSize: `${fit.fontPx}px`, lineHeight: 1.25, overflowWrap: 'anywhere', wordBreak: 'break-word', verticalAlign: 'top' };
  // Headers wrap only between words (columns are at least as wide as the longest header word).
  const headerStyle: React.CSSProperties = { ...cellStyle, overflowWrap: 'normal', wordBreak: 'normal', verticalAlign: 'middle' };
  // "TOTAL" goes in the first column wide enough for it, not the narrow "#" column.
  const totalLabelKey = columns.find(column => !column.numeric)?.key;
  const hasTotals = totals && Object.keys(totals).length > 0;
  const alignClass = (align?: string) => align === 'center' ? 'text-center' : align === 'right' ? 'text-right' : 'text-left';

  return (
    <table className="report-table w-full border-collapse border border-stone-400 font-sans text-slate-900" style={{ tableLayout: 'fixed', width: '100%' }} data-report-font={fit.fontPx}>
      <colgroup>
        {fit.widthsPct.map((pct, index) => <col key={index} style={{ width: `${pct}%` }} />)}
      </colgroup>
      <thead>
        <tr className="bg-slate-100">
          {numbered && <th style={headerStyle} className="border border-stone-400 text-center font-black uppercase">#</th>}
          {columns.map(column => (
            <th key={column.key} style={headerStyle} className="border border-stone-400 text-center font-black uppercase tracking-wide">
              {column.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.length === 0 ? (
          <tr>
            <td colSpan={columns.length + (numbered ? 1 : 0)} style={cellStyle} className="border border-stone-300 py-6 text-center italic text-stone-500">
              {emptyText}
            </td>
          </tr>
        ) : rows.map((row, index) => (
          <tr
            key={row.id}
            data-row-id={row.id}
            onClick={editable && onRowClick ? () => onRowClick(row) : undefined}
            title={editable ? 'Click to edit or delete this row' : undefined}
            className={`${index % 2 ? 'bg-slate-50/60' : 'bg-white'} ${editable ? 'cursor-pointer hover:bg-amber-50 hover:outline hover:outline-1 hover:outline-amber-400' : ''} ${row.added ? 'report-row-added' : ''} ${row.edited ? 'report-row-edited' : ''}`}
          >
            {numbered && <td style={cellStyle} className="border border-stone-300 text-center font-mono text-stone-600">{index + 1}</td>}
            {columns.map(column => (
              <td
                key={column.key}
                style={cellStyle}
                className={`border border-stone-300 ${alignClass(column.align)} ${column.bold ? 'font-bold' : ''} ${column.uppercase ? 'uppercase' : ''} ${column.mono ? 'font-mono' : ''}`}
              >
                {row.cells[column.key] || '—'}
              </td>
            ))}
          </tr>
        ))}
        {hasTotals && rows.length > 0 && (
          <tr className="bg-slate-100 font-black">
            {numbered && <td style={cellStyle} className="border border-stone-400" />}
            {columns.map(column => (
              <td key={column.key} style={cellStyle} className={`border border-stone-400 ${alignClass(column.align)}`}>
                {totals![column.key] ?? (column.key === totalLabelKey ? 'TOTAL' : '')}
              </td>
            ))}
          </tr>
        )}
      </tbody>
    </table>
  );
}
