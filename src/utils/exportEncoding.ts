/** Encode untrusted record text as a single CSV cell, including Excel formula safety. */
export function csvCell(value: unknown): string {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  let text = String(value ?? '');
  if (/^[\s]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export function escapeHtml(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]!));
}

/** Builds a UTF-8 (Excel-friendly, with BOM) CSV from a header row and data rows. */
export function buildCsv(headers: string[], rows: unknown[][]): string {
  return '﻿' + [headers, ...rows].map(row => row.map(csvCell).join(',')).join('\r\n');
}

/** Downloads rows as a CSV file named "<baseName>-YYYY-MM-DD.csv". */
export function downloadCsv(baseName: string, headers: string[], rows: unknown[][]): void {
  void import('../services/activityLogApi.ts').then(m => m.logExportEvent(baseName, 'csv', rows.length)).catch(() => {});
  const blob = new Blob([buildCsv(headers, rows)], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${baseName}-${new Date().toLocaleDateString('en-CA')}.csv`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
