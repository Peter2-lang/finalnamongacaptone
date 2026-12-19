/**
 * Splits rows into printed pages. Each page repeats the document header and table header,
 * so long reports print cleanly instead of as one endless table.
 */
export interface PrintPage<T> {
  /** Group shown on the page (e.g. the barangay) when pages are grouped. */
  group?: string;
  rows: T[];
  /** Number of the first row on this page (1-based, continuous across pages). */
  firstRowNumber: number;
  /** Page number inside its group (1-based) and the group's page count. */
  groupPage: number;
  groupPages: number;
}

export const PRINT_ROWS_PER_PAGE_OPTIONS = [10, 15, 20, 25, 30, 40] as const;

export interface PaginateOptions {
  /** Rows of space taken on the first page by the summary (fewer table rows fit there). */
  firstPageReserve?: number;
  /** Rows of space the signatures need on the last page. */
  lastPageReserve?: number;
}

export function paginateForPrint<T>(rows: T[], rowsPerPage: number, groupOf?: (row: T) => string, options: PaginateOptions = {}): PrintPage<T>[] {
  const size = Math.max(1, Math.min(200, Math.floor(rowsPerPage) || 20));
  const firstSize = Math.max(1, size - Math.max(0, options.firstPageReserve ?? 0));
  const lastReserve = Math.max(0, options.lastPageReserve ?? 0);
  const groups: Array<[string | undefined, T[]]> = [];
  if (groupOf) {
    const byGroup = new Map<string, T[]>();
    for (const row of rows) {
      const key = groupOf(row) || 'Unassigned';
      if (!byGroup.has(key)) byGroup.set(key, []);
      byGroup.get(key)!.push(row);
    }
    for (const key of [...byGroup.keys()].sort((a, b) => a.localeCompare(b))) groups.push([key, byGroup.get(key)!]);
  } else {
    groups.push([undefined, rows]);
  }
  const pages: PrintPage<T>[] = [];
  let next = 1;
  groups.forEach(([group, list], groupIndex) => {
    const isLastGroup = groupIndex === groups.length - 1;
    const slices: T[][] = [];
    let start = 0;
    do {
      const capacity = pages.length === 0 && slices.length === 0 ? firstSize : size;
      slices.push(list.slice(start, start + capacity));
      start += capacity;
    } while (start < list.length);
    if (isLastGroup && lastReserve > 0) {
      // The signatures go under the last table; move rows to a new page if they would not fit.
      const lastCapacity = Math.max(0, (pages.length === 0 && slices.length === 1 ? firstSize : size) - lastReserve);
      const last = slices[slices.length - 1];
      if (last.length > lastCapacity) {
        slices[slices.length - 1] = last.slice(0, lastCapacity || last.length - 1);
        slices.push(last.slice(lastCapacity || last.length - 1));
      }
    }
    for (const [i, slice] of slices.entries()) {
      pages.push({ group, rows: slice, firstRowNumber: next, groupPage: i + 1, groupPages: slices.length });
      next += slice.length;
    }
  });
  return pages;
}
