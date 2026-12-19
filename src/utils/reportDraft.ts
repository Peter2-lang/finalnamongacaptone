/**
 * Report-only edits: rows can be corrected, removed or added for a printed / exported report
 * without changing the registry or certificate records it was generated from.
 */
export interface ReportColumnDef {
  key: string;
  label: string;
  /** Typical characters needed on one line (drives auto-fit widths). */
  weight: number;
  align?: 'left' | 'center' | 'right';
  /** Summed in the totals row when shown. */
  numeric?: boolean;
  bold?: boolean;
  uppercase?: boolean;
  mono?: boolean;
  /** Hidden until switched on in the column picker. */
  defaultHidden?: boolean;
}

export interface ReportRow {
  id: string;
  cells: Record<string, string>;
  /** Added by hand in this report. */
  added?: boolean;
  /** Changed by hand in this report. */
  edited?: boolean;
}

export interface ReportDraft {
  edits: Record<string, Record<string, string>>;
  deleted: string[];
  added: ReportRow[];
}

export const EMPTY_DRAFT: ReportDraft = { edits: {}, deleted: [], added: [] };

export function isDraftEmpty(draft: ReportDraft): boolean {
  return !Object.keys(draft.edits).length && !draft.deleted.length && !draft.added.length;
}

/** The report rows after the hand edits: edited cells replaced, deleted rows removed, added rows last. */
export function applyReportDraft(base: ReportRow[], draft: ReportDraft): ReportRow[] {
  const deleted = new Set(draft.deleted);
  const rows = base
    .filter(row => !deleted.has(row.id))
    .map(row => {
      const edit = draft.edits[row.id];
      return edit ? { ...row, cells: { ...row.cells, ...edit }, edited: true } : row;
    });
  return [...rows, ...draft.added.filter(row => !deleted.has(row.id)).map(row => ({ ...row, added: true }))];
}

export function draftWithEdit(draft: ReportDraft, row: ReportRow, cells: Record<string, string>): ReportDraft {
  const added = draft.added.find(item => item.id === row.id);
  if (added) {
    return { ...draft, added: draft.added.map(item => item.id === row.id ? { ...item, cells: { ...item.cells, ...cells } } : item) };
  }
  return { ...draft, edits: { ...draft.edits, [row.id]: { ...(draft.edits[row.id] || {}), ...cells } } };
}

export function draftWithDelete(draft: ReportDraft, rowId: string): ReportDraft {
  if (draft.added.some(item => item.id === rowId)) {
    return { ...draft, added: draft.added.filter(item => item.id !== rowId) };
  }
  const { [rowId]: _removed, ...edits } = draft.edits;
  return { ...draft, edits, deleted: draft.deleted.includes(rowId) ? draft.deleted : [...draft.deleted, rowId] };
}

export function draftWithAdd(draft: ReportDraft, cells: Record<string, string>, id = `added-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`): ReportDraft {
  return { ...draft, added: [...draft.added, { id, cells, added: true }] };
}

/** Sums numeric columns (₱, commas and units ignored); non-numeric columns stay blank. */
export function reportTotals(rows: ReportRow[], columns: ReportColumnDef[]): Record<string, string> {
  const totals: Record<string, string> = {};
  for (const column of columns) {
    if (!column.numeric) continue;
    let sum = 0;
    let any = false;
    for (const row of rows) {
      const value = Number(String(row.cells[column.key] ?? '').replace(/[^0-9.-]/g, ''));
      if (String(row.cells[column.key] ?? '').trim() && Number.isFinite(value)) { sum += value; any = true; }
    }
    if (any) totals[column.key] = Number.isInteger(sum) ? sum.toLocaleString('en-US') : sum.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  return totals;
}

export function sanitizeDraft(value: unknown): ReportDraft {
  const draft = value as Partial<ReportDraft> | null;
  if (!draft || typeof draft !== 'object') return EMPTY_DRAFT;
  const cleanCells = (cells: unknown) => Object.fromEntries(Object.entries(cells && typeof cells === 'object' ? cells as Record<string, unknown> : {})
    .filter(([key]) => typeof key === 'string' && key.length < 64)
    .map(([key, cell]) => [key, String(cell ?? '').slice(0, 500)]));
  return {
    edits: Object.fromEntries(Object.entries(draft.edits && typeof draft.edits === 'object' ? draft.edits : {}).slice(0, 5000).map(([id, cells]) => [id, cleanCells(cells)])),
    deleted: Array.isArray(draft.deleted) ? draft.deleted.filter(id => typeof id === 'string').slice(0, 20000) : [],
    added: Array.isArray(draft.added) ? draft.added.filter(row => row && typeof row.id === 'string').slice(0, 2000).map(row => ({ id: row.id, cells: cleanCells(row.cells), added: true })) : [],
  };
}
