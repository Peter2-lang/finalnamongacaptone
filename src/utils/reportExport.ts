/**
 * Word (.docx) and Excel (.xlsx) exports of a report, laid out for the chosen paper size,
 * orientation and margins, with the same columns, rows, totals and signatories as the print.
 * The libraries are loaded only when an export is requested.
 */
import type { ReportColumnDef, ReportRow } from './reportDraft';
import { EXCEL_PAPER_SIZE, PAPER_INCHES, fitTable, inchesToTwips, pageGeometry, reportColumnWeights, type ReportPageSettings } from './reportLayout';

export interface ReportExportSpec {
  /** File name without extension. */
  fileName: string;
  settings: ReportPageSettings;
  /** Office lines above the title (Republic of the Philippines …). */
  headerLines: string[];
  title: string;
  subtitle?: string;
  summary?: Array<{ label: string; value: string }>;
  /** Visible columns, in order. */
  columns: ReportColumnDef[];
  rows: ReportRow[];
  /** Adds a "#" column. */
  numbered?: boolean;
  /** Totals by column key (shown in a last bold row). */
  totals?: Record<string, string>;
  note?: string;
  signatories?: Array<{ role: string; name: string; title: string }>;
  logos?: Array<{ imageUrl: string; position: 'left' | 'center' | 'right' }>;
}

const safeFileName = (name: string) => name.replace(/[^A-Za-z0-9 ._-]+/g, '-').replace(/-+/g, '-').slice(0, 120) || 'report';

export function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** Header + data rows as plain text, "#" first when numbered. */
export function reportMatrix(spec: Pick<ReportExportSpec, 'columns' | 'rows' | 'numbered' | 'totals'>) {
  const header = [...(spec.numbered ? ['#'] : []), ...spec.columns.map(column => column.label)];
  const body = spec.rows.map((row, index) => [...(spec.numbered ? [String(index + 1)] : []), ...spec.columns.map(column => row.cells[column.key] ?? '')]);
  const hasTotals = spec.totals && Object.keys(spec.totals).length > 0;
  const labelKey = spec.columns.find(column => !column.numeric)?.key;
  const totals = !hasTotals ? null : [
    ...(spec.numbered ? [''] : []),
    ...spec.columns.map(column => spec.totals![column.key] ?? (column.key === labelKey ? 'TOTAL' : '')),
  ];
  return { header, body, totals };
}

interface LoadedImage { bytes: Uint8Array; type: 'png' | 'jpg'; width: number; height: number; position: 'left' | 'center' | 'right' }

async function loadLogos(logos: ReportExportSpec['logos']): Promise<LoadedImage[]> {
  const loaded: LoadedImage[] = [];
  for (const logo of logos || []) {
    try {
      const response = await fetch(logo.imageUrl);
      if (!response.ok) continue;
      const blob = await response.blob();
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const type = bytes[0] === 0x89 && bytes[1] === 0x50 ? 'png' : bytes[0] === 0xff && bytes[1] === 0xd8 ? 'jpg' : null;
      if (!type) continue;
      let width = 1;
      let height = 1;
      try {
        const bitmap = await createImageBitmap(blob);
        width = bitmap.width || 1;
        height = bitmap.height || 1;
        bitmap.close();
      } catch { /* keep square */ }
      loaded.push({ bytes, type, width, height, position: logo.position });
    } catch { /* a logo that cannot be loaded is left out */ }
  }
  const order = { left: 0, center: 1, right: 2 } as const;
  return loaded.sort((a, b) => order[a.position] - order[b.position]);
}

const toBase64 = (bytes: Uint8Array) => {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
};

const numericValue = (text: string): number | null => {
  const cleaned = text.replace(/[₱,\s]/g, '');
  return /^-?\d+(\.\d+)?$/.test(cleaned) ? Number(cleaned) : null;
};

export async function exportReportExcel(spec: ReportExportSpec): Promise<void> {
  const ExcelJS = (await import('exceljs')).default;
  const geometry = pageGeometry(spec.settings);
  const { header, body, totals } = reportMatrix(spec);
  const columnCount = header.length;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'DA Hinunangan Swine Registry';
  workbook.created = new Date();
  const sheet = workbook.addWorksheet((spec.title || 'Report').replace(/[\\/?*[\]:]/g, ' ').slice(0, 31), {
    pageSetup: {
      paperSize: EXCEL_PAPER_SIZE[spec.settings.paper] as any,
      orientation: spec.settings.orientation,
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      horizontalCentered: true,
      margins: { left: geometry.marginIn, right: geometry.marginIn, top: geometry.marginIn, bottom: geometry.marginIn, header: 0.2, footer: 0.2 },
    },
    headerFooter: { oddFooter: `&L${spec.title.replace(/&/g, '&&')}&RPage &P of &N` },
  });

  const weights = reportColumnWeights(spec.columns, Boolean(spec.numbered));
  sheet.columns = weights.map(weight => ({ width: Math.max(5, Math.min(60, Math.round(weight * 1.15) + 2)) }));
  const lastColumn = sheet.getColumn(columnCount).letter;

  let rowIndex = 1;
  const images = await loadLogos(spec.logos);
  if (images.length) {
    sheet.getRow(rowIndex).height = 54;
    images.forEach((image, index) => {
      const id = workbook.addImage({ base64: toBase64(image.bytes), extension: image.type === 'jpg' ? 'jpeg' : 'png' });
      const height = 64;
      const width = Math.round(height * image.width / image.height);
      const col = image.position === 'left' ? index * 0.9 : image.position === 'right' ? Math.max(0, columnCount - 1 - (images.length - 1 - index) * 0.9) : Math.max(0, columnCount / 2 - 0.5);
      sheet.addImage(id, { tl: { col, row: 0 }, ext: { width, height } });
    });
    rowIndex += 1;
  }
  const mergedLine = (text: string, font: Partial<import('exceljs').Font>, height?: number) => {
    sheet.mergeCells(`A${rowIndex}:${lastColumn}${rowIndex}`);
    const cell = sheet.getCell(`A${rowIndex}`);
    cell.value = text;
    cell.font = font;
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    if (height) sheet.getRow(rowIndex).height = height;
    rowIndex += 1;
  };
  spec.headerLines.forEach((line, index) => mergedLine(line, { name: 'Arial', size: index === 1 ? 12 : 10, bold: index === 1 }));
  mergedLine(spec.title, { name: 'Arial', size: 13, bold: true, color: { argb: 'FF1E3A8A' } }, 22);
  if (spec.subtitle) mergedLine(spec.subtitle, { name: 'Arial', size: 9, italic: true, color: { argb: 'FF475569' } });
  if (spec.summary?.length) mergedLine(spec.summary.map(item => `${item.label}: ${item.value}`).join('    •    '), { name: 'Arial', size: 9, bold: true });
  rowIndex += 1;

  const headerRowIndex = rowIndex;
  const border = { style: 'thin' as const, color: { argb: 'FF94A3B8' } };
  const allBorders = { top: border, left: border, bottom: border, right: border };
  const headerRow = sheet.getRow(rowIndex);
  header.forEach((label, index) => {
    const cell = headerRow.getCell(index + 1);
    cell.value = label.toUpperCase();
    cell.font = { name: 'Arial', size: 9, bold: true };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.border = allBorders;
  });
  rowIndex += 1;

  const columnMeta = [...(spec.numbered ? [{ align: 'center', numeric: false } as Partial<ReportColumnDef>] : []), ...spec.columns];
  const writeRow = (values: string[], bold = false) => {
    const row = sheet.getRow(rowIndex);
    values.forEach((text, index) => {
      const meta = columnMeta[index] || {};
      const cell = row.getCell(index + 1);
      const number = meta.numeric ? numericValue(text) : null;
      cell.value = number ?? text;
      cell.font = { name: 'Arial', size: 9, bold: bold || Boolean(meta.bold) };
      cell.alignment = { horizontal: meta.align || 'left', vertical: 'top', wrapText: true };
      cell.border = allBorders;
    });
    rowIndex += 1;
  };
  body.forEach(values => writeRow(values));
  if (totals) writeRow(totals, true);
  sheet.pageSetup.printTitlesRow = `${headerRowIndex}:${headerRowIndex}`;
  sheet.views = [{ state: 'frozen', ySplit: headerRowIndex }];

  if (spec.note) { rowIndex += 1; mergedLine(spec.note, { name: 'Arial', size: 9 }, 42); sheet.getCell(`A${rowIndex - 1}`).alignment = { horizontal: 'left', vertical: 'top', wrapText: true }; }
  if (spec.signatories?.length) {
    rowIndex += 1;
    const span = Math.max(1, Math.floor(columnCount / spec.signatories.length));
    const startRow = rowIndex;
    spec.signatories.forEach((signatory, index) => {
      const from = index * span + 1;
      const to = index === spec.signatories!.length - 1 ? columnCount : from + span - 1;
      const range = (r: number) => `${sheet.getColumn(from).letter}${r}:${sheet.getColumn(to).letter}${r}`;
      [[signatory.role, { size: 9, italic: true }], ['', {}], [signatory.name.toUpperCase(), { size: 10, bold: true, underline: true }], [signatory.title, { size: 9 }]].forEach(([text, font], offset) => {
        const r = startRow + offset;
        if (from !== to) sheet.mergeCells(range(r));
        const cell = sheet.getCell(`${sheet.getColumn(from).letter}${r}`);
        cell.value = text as string;
        cell.font = { name: 'Arial', ...(font as object) };
        cell.alignment = { horizontal: 'center' };
      });
    });
    rowIndex = startRow + 4;
  }

  const buffer = await workbook.xlsx.writeBuffer();
  saveBlob(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${safeFileName(spec.fileName)}.xlsx`);
}

export async function exportReportWord(spec: ReportExportSpec): Promise<void> {
  const docx = await import('docx');
  const { AlignmentType, BorderStyle, Document, Footer, ImageRun, Packer, PageNumber, PageOrientation, Paragraph, Table, TableCell, TableRow, TextRun, VerticalAlign, WidthType } = docx;
  const geometry = pageGeometry(spec.settings);
  const { header, body, totals } = reportMatrix(spec);
  const weights = reportColumnWeights(spec.columns, Boolean(spec.numbered));
  const fit = fitTable(weights, geometry.contentWidthPx, spec.settings.density);
  const halfPoints = Math.max(10, Math.round(fit.fontPx * 0.75 * 2));
  const contentTwips = inchesToTwips(geometry.contentWidthIn);
  const widths = fit.widthsPct.map(pct => Math.max(200, Math.floor(contentTwips * pct / 100)));
  const widthDiff = contentTwips - widths.reduce((sum, width) => sum + width, 0);
  widths[widths.length - 1] += widthDiff;
  const cellMargins = { top: Math.round(fit.padY * 15), bottom: Math.round(fit.padY * 15), left: Math.round(fit.padX * 15), right: Math.round(fit.padX * 15) };
  const line = { style: BorderStyle.SINGLE, size: 4, color: '94A3B8' };
  const borders = { top: line, bottom: line, left: line, right: line };
  const columnMeta = [...(spec.numbered ? [{ align: 'center' } as Partial<ReportColumnDef>] : []), ...spec.columns];
  const alignOf = (align?: string) => align === 'center' ? AlignmentType.CENTER : align === 'right' ? AlignmentType.RIGHT : AlignmentType.LEFT;

  const cell = (text: string, index: number, options: { header?: boolean; bold?: boolean } = {}) => new TableCell({
    width: { size: widths[index], type: WidthType.DXA },
    margins: cellMargins,
    borders,
    verticalAlign: options.header ? VerticalAlign.CENTER : VerticalAlign.TOP,
    shading: options.header ? { fill: 'E2E8F0', type: docx.ShadingType.CLEAR, color: 'auto' } : undefined,
    children: [new Paragraph({
      alignment: options.header ? AlignmentType.CENTER : alignOf(columnMeta[index]?.align),
      children: [new TextRun({ text: options.header ? text.toUpperCase() : text, bold: options.header || options.bold || Boolean(columnMeta[index]?.bold), size: halfPoints, font: 'Arial' })],
    })],
  });

  const tableRows = [
    new TableRow({ tableHeader: true, cantSplit: true, children: header.map((text, index) => cell(text, index, { header: true })) }),
    ...body.map(values => new TableRow({ cantSplit: true, children: values.map((text, index) => cell(text, index)) })),
    ...(totals ? [new TableRow({ cantSplit: true, children: totals.map((text, index) => cell(text, index, { bold: true })) })] : []),
  ];

  const centered = (text: string, size: number, extra: { bold?: boolean; italics?: boolean; color?: string; after?: number } = {}) => new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { after: extra.after ?? 40 },
    children: [new TextRun({ text, size, bold: extra.bold, italics: extra.italics, color: extra.color, font: 'Arial' })],
  });

  const images = await loadLogos(spec.logos);
  const logoParagraph = images.length ? [new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { after: 80 },
    children: images.flatMap((image, index) => [
      ...(index ? [new TextRun({ text: '    ' })] : []),
      new ImageRun({ type: image.type, data: image.bytes, transformation: { width: Math.round(56 * image.width / image.height), height: 56 } }),
    ]),
  })] : [];

  const signatoryTable = spec.signatories?.length ? [new Paragraph({ text: '', spacing: { after: 200 } }), new Table({
    width: { size: contentTwips, type: WidthType.DXA },
    columnWidths: spec.signatories.map(() => Math.floor(contentTwips / spec.signatories!.length)),
    borders: { top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }, bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }, left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }, right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }, insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }, insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' } },
    rows: [new TableRow({
      cantSplit: true,
      children: spec.signatories.map(signatory => new TableCell({
        width: { size: Math.floor(contentTwips / spec.signatories!.length), type: WidthType.DXA },
        children: [
          new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 360 }, children: [new TextRun({ text: signatory.role, size: 18, italics: true, font: 'Arial' })] }),
          new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: signatory.name.toUpperCase(), size: 20, bold: true, underline: {}, font: 'Arial' })] }),
          new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: signatory.title, size: 18, font: 'Arial' })] }),
        ],
      })),
    })],
  })] : [];

  const [portraitWidth, portraitHeight] = PAPER_INCHES[spec.settings.paper];
  const document = new Document({
    creator: 'DA Hinunangan Swine Registry',
    title: spec.title,
    sections: [{
      properties: {
        page: {
          size: {
            width: inchesToTwips(portraitWidth),
            height: inchesToTwips(portraitHeight),
            orientation: spec.settings.orientation === 'landscape' ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT,
          },
          margin: { top: inchesToTwips(geometry.marginIn), bottom: inchesToTwips(geometry.marginIn), left: inchesToTwips(geometry.marginIn), right: inchesToTwips(geometry.marginIn), header: 300, footer: 300 },
        },
      },
      footers: {
        default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ size: 16, font: 'Arial', children: ['Page ', PageNumber.CURRENT, ' of ', PageNumber.TOTAL_PAGES] })] })] }),
      },
      children: [
        ...logoParagraph,
        ...spec.headerLines.map((text, index) => centered(text, index === 1 ? 22 : 18, { bold: index === 1 })),
        centered(spec.title, 26, { bold: true, color: '1E3A8A', after: 60 }),
        ...(spec.subtitle ? [centered(spec.subtitle, 17, { italics: true, color: '475569' })] : []),
        ...(spec.summary?.length ? [centered(spec.summary.map(item => `${item.label}: ${item.value}`).join('     •     '), 18, { bold: true, after: 160 })] : []),
        new Table({ width: { size: contentTwips, type: WidthType.DXA }, columnWidths: widths, rows: tableRows }),
        ...(spec.note ? [new Paragraph({ spacing: { before: 240 }, children: [new TextRun({ text: spec.note, size: 18, font: 'Arial' })] })] : []),
        ...signatoryTable,
      ],
    }],
  });
  const blob = await Packer.toBlob(document);
  saveBlob(blob, `${safeFileName(spec.fileName)}.docx`);
}
