/**
 * Page geometry and auto-fit rules shared by every printable report, its on-screen preview and its
 * Word / Excel / PDF exports, so all of them lay out the same page.
 */
export type ReportPaper = 'folio' | 'letter' | 'a4' | 'legal';
export type ReportOrientation = 'portrait' | 'landscape';
export type ReportMargins = 'normal' | 'narrow' | 'wide';
export type ReportDensity = 'compact' | 'standard' | 'spacious';

export interface ReportPageSettings {
  paper: ReportPaper;
  orientation: ReportOrientation;
  margins: ReportMargins;
  density: ReportDensity;
}

export const REPORT_PAPERS: ReportPaper[] = ['folio', 'letter', 'a4', 'legal'];
export const REPORT_MARGIN_OPTIONS: ReportMargins[] = ['normal', 'narrow', 'wide'];
export const REPORT_DENSITIES: ReportDensity[] = ['compact', 'standard', 'spacious'];

/** Portrait width x height in inches. */
export const PAPER_INCHES: Record<ReportPaper, [number, number]> = {
  folio: [8.5, 13],
  letter: [8.5, 11],
  a4: [8.27, 11.69],
  legal: [8.5, 14],
};

export const PAPER_LABELS: Record<ReportPaper, string> = {
  folio: 'Folio (8.5" × 13" – PH Std)',
  letter: 'Letter (8.5" × 11")',
  a4: 'A4 (8.27" × 11.69")',
  legal: 'Legal (8.5" × 14")',
};

export const MARGIN_INCHES: Record<ReportMargins, number> = { normal: 0.5, narrow: 0.25, wide: 1 };
export const MARGIN_LABELS: Record<ReportMargins, string> = { normal: 'Normal (0.5")', narrow: 'Narrow (0.25")', wide: 'Wide (1")' };
export const DENSITY_LABELS: Record<ReportDensity, string> = { compact: 'Compact', standard: 'Standard', spacious: 'Spacious' };

/** CSS pixels per inch (browsers lay out and print at 96 px per inch). */
export const PX_PER_IN = 96;

export const DEFAULT_REPORT_SETTINGS: ReportPageSettings = { paper: 'folio', orientation: 'landscape', margins: 'normal', density: 'standard' };

export function normalizeReportSettings(value: Partial<ReportPageSettings> | null | undefined, fallback = DEFAULT_REPORT_SETTINGS): ReportPageSettings {
  return {
    paper: REPORT_PAPERS.includes(value?.paper as ReportPaper) ? value!.paper as ReportPaper : fallback.paper,
    orientation: value?.orientation === 'portrait' || value?.orientation === 'landscape' ? value.orientation : fallback.orientation,
    margins: REPORT_MARGIN_OPTIONS.includes(value?.margins as ReportMargins) ? value!.margins as ReportMargins : fallback.margins,
    density: REPORT_DENSITIES.includes(value?.density as ReportDensity) ? value!.density as ReportDensity : fallback.density,
  };
}

export interface PageGeometry {
  pageWidthIn: number;
  pageHeightIn: number;
  marginIn: number;
  contentWidthIn: number;
  contentHeightIn: number;
  pageWidthPx: number;
  pageHeightPx: number;
  marginPx: number;
  contentWidthPx: number;
  contentHeightPx: number;
  /** For @page { size } */
  cssPageSize: string;
  /** For @page { margin } */
  cssMargin: string;
  /** Short label, e.g. "Folio landscape". */
  label: string;
}

export function pageGeometry(settings: ReportPageSettings): PageGeometry {
  const [w, h] = PAPER_INCHES[settings.paper];
  const landscape = settings.orientation === 'landscape';
  const pageWidthIn = landscape ? h : w;
  const pageHeightIn = landscape ? w : h;
  const marginIn = MARGIN_INCHES[settings.margins];
  const contentWidthIn = pageWidthIn - marginIn * 2;
  const contentHeightIn = pageHeightIn - marginIn * 2;
  return {
    pageWidthIn, pageHeightIn, marginIn, contentWidthIn, contentHeightIn,
    pageWidthPx: Math.round(pageWidthIn * PX_PER_IN),
    pageHeightPx: Math.round(pageHeightIn * PX_PER_IN),
    marginPx: Math.round(marginIn * PX_PER_IN),
    contentWidthPx: Math.floor(contentWidthIn * PX_PER_IN),
    contentHeightPx: Math.floor(contentHeightIn * PX_PER_IN),
    cssPageSize: `${pageWidthIn}in ${pageHeightIn}in`,
    cssMargin: `${marginIn}in`,
    label: `${settings.paper === 'a4' ? 'A4' : settings.paper[0].toUpperCase() + settings.paper.slice(1)} ${settings.orientation}`,
  };
}

const DENSITY_BASE: Record<ReportDensity, { font: number; padY: number; padX: number }> = {
  compact: { font: 9, padY: 2, padX: 4 },
  standard: { font: 10.5, padY: 4, padX: 6 },
  spacious: { font: 12, padY: 7, padX: 8 },
};

/** Smallest text size a report table is allowed to shrink to (px). */
export const MIN_TABLE_FONT_PX = 6;

export interface TableFit {
  fontPx: number;
  padY: number;
  padX: number;
  /** Column widths in % of the table width, same order as the weights. */
  widthsPct: number[];
}

/**
 * Text size and column widths that make a table fit the page width. Each column's weight is the
 * typical number of characters it needs on one line; text wraps inside its cell when longer.
 * The more columns are switched on or the narrower the paper, the smaller the text (never below
 * MIN_TABLE_FONT_PX); it never grows past the density's normal size.
 */
export function fitTable(weights: number[], contentWidthPx: number, density: ReportDensity): TableFit {
  const base = DENSITY_BASE[density];
  const safe = weights.map(weight => (Number.isFinite(weight) && weight > 0 ? weight : 6));
  const total = safe.reduce((sum, weight) => sum + weight, 0) || 1;
  const columns = safe.length || 1;
  const padScale = Math.min(1, contentWidthPx / (columns * (base.padX * 2 + 40)));
  const padX = Math.max(2, Math.round(base.padX * padScale * 10) / 10);
  const textWidth = Math.max(40, contentWidthPx - columns * (padX * 2 + 1));
  // A character is ~0.55 em wide in the report fonts.
  const fontPx = Math.max(MIN_TABLE_FONT_PX, Math.min(base.font, textWidth / (total * 0.55)));
  const padY = Math.max(1, Math.round(base.padY * Math.min(1, fontPx / base.font) * 10) / 10);
  return {
    fontPx: Math.round(fontPx * 10) / 10,
    padY,
    padX,
    widthsPct: safe.map(weight => Math.round((weight / total) * 10000) / 100),
  };
}

/**
 * Width weights for a report's columns: the column's own weight, but never narrower than the longest
 * word of its (uppercase) header, so headers wrap between words instead of mid-word.
 */
export function reportColumnWeights(columns: Array<{ weight: number; label: string }>, numbered: boolean): number[] {
  const headerMin = (label: string) => Math.max(0, ...label.split(/[\s/]+/).map(word => word.length * 1.15 + 1));
  return [...(numbered ? [3.5] : []), ...columns.map(column => Math.max(column.weight, headerMin(column.label)))];
}

/** Excel paper size codes (ECMA-376): letter 1, legal 5, A4 9, folio 8.5x13 is 14. */
export const EXCEL_PAPER_SIZE: Record<ReportPaper, number> = { letter: 1, legal: 5, a4: 9, folio: 14 };

/** 1 inch = 1440 twips (Word page units). */
export const inchesToTwips = (inches: number) => Math.round(inches * 1440);
