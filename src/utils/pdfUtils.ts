import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';

interface PdfExportOptions {
  format?: 'a4' | 'letter' | 'legal' | [number, number];
  orientation?: 'portrait' | 'landscape';
  marginMm?: number;
  scale?: number;
}

// Chrome keeps oklch()/oklab()/color-mix() in canvas fillStyle and computed styles, and html2canvas 1.x
// cannot parse them ("unsupported color function"). Convert by painting one pixel and reading it back.
const MODERN_COLOR = /(oklch|oklab|lab|lch|color-mix|color)\((?:[^()]|\([^()]*\))*\)/gi;
const COLOR_PROPERTIES = [
  'color', 'background-color', 'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color',
  'outline-color', 'text-decoration-color', 'column-rule-color', 'row-rule-color', 'caret-color', 'fill', 'stroke',
  'stop-color', 'flood-color', 'lighting-color', 'accent-color', 'text-emphasis-color',
  '-webkit-text-fill-color', '-webkit-text-stroke-color', '-webkit-tap-highlight-color',
  'box-shadow', 'text-shadow', 'background-image', 'border-image-source',
] as const;

function toRgb(value: string, context: CanvasRenderingContext2D): string {
  context.clearRect(0, 0, 1, 1);
  context.fillStyle = '#000';
  context.fillStyle = value;
  context.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
  return a === 255 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${(a / 255).toFixed(3)})`;
}

export function sanitizeOklchColors(cssText: string, context: CanvasRenderingContext2D | null): string {
  return cssText.replace(MODERN_COLOR, value => (context ? toRgb(value, context) : '#1e293b'));
}

/** Rewrites every modern color function in the html2canvas clone (stylesheets, inline and computed styles) as rgb(). */
export function replaceOklchInClone(clonedDocument: Document): void {
  const canvas = clonedDocument.createElement('canvas');
  canvas.width = canvas.height = 1;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  clonedDocument.querySelectorAll('style').forEach(style => {
    style.textContent = sanitizeOklchColors(style.textContent || '', context);
  });
  const view = clonedDocument.defaultView;
  if (!view) return;
  clonedDocument.querySelectorAll<HTMLElement | SVGElement>('*').forEach(node => {
    const computed = view.getComputedStyle(node);
    for (const property of COLOR_PROPERTIES) {
      const value = computed.getPropertyValue(property);
      if (value && MODERN_COLOR.test(value)) {
        MODERN_COLOR.lastIndex = 0;
        node.style.setProperty(property, sanitizeOklchColors(value, context), 'important');
      }
      MODERN_COLOR.lastIndex = 0;
    }
  });
}

export async function downloadElementAsPdf(
  element: HTMLElement,
  filename: string,
  options: PdfExportOptions = {}
): Promise<void> {
  const {
    format = 'letter',
    orientation = 'portrait',
    marginMm = 10,
    scale = 2,
  } = options;
  const images = Array.from(element.querySelectorAll('img'));
  await Promise.all(images.map(async image => {
    if (!image.complete) {
      await new Promise<void>((resolve, reject) => {
        image.addEventListener('load', () => resolve(), { once: true });
        image.addEventListener('error', () => reject(new Error(`Unable to load certificate image "${image.alt || image.src}".`)), { once: true });
      });
    }
    if (image.naturalWidth === 0) {
      throw new Error(`Unable to load certificate image "${image.alt || image.src}".`);
    }
    await image.decode();
  }));
  const canvas = await html2canvas(element, {
    scale,
    useCORS: true,
    logging: false,
    backgroundColor: '#ffffff',
    onclone: replaceOklchInClone,
    // Buttons and other screen-only controls stay out of downloaded documents, as in print.
    ignoreElements: (node: Element) => Boolean(node.classList?.contains('no-print') || node.hasAttribute?.('data-screen-only')),
  });

  void import('../services/activityLogApi.ts').then(m => m.logExportEvent(filename, 'pdf')).catch(() => {});
  if (canvas.width === 0 || canvas.height === 0) {
    throw new Error('The document preview is empty and cannot be exported.');
  }

  const pdf = new jsPDF({ orientation, unit: 'mm', format });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const contentWidth = pageWidth - marginMm * 2;
  const contentHeight = pageHeight - marginMm * 2;
  const mmPerPixel = contentWidth / canvas.width;
  const sliceHeight = Math.max(1, Math.floor(contentHeight / mmPerPixel));

  // A leftover of a few pixels (border, rounding) would otherwise print as an almost blank extra page.
  const minLastSlice = Math.ceil(3 / mmPerPixel);
  for (let sourceY = 0; sourceY < canvas.height; sourceY += sliceHeight) {
    if (sourceY > 0 && canvas.height - sourceY < minLastSlice) break;
    if (sourceY > 0) pdf.addPage(format, orientation);

    const currentSliceHeight = Math.min(sliceHeight, canvas.height - sourceY);
    const pageCanvas = document.createElement('canvas');
    pageCanvas.width = canvas.width;
    pageCanvas.height = currentSliceHeight;
    const context = pageCanvas.getContext('2d');
    if (!context) throw new Error('Unable to prepare a PDF page from the document preview.');

    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
    context.drawImage(
      canvas,
      0,
      sourceY,
      canvas.width,
      currentSliceHeight,
      0,
      0,
      pageCanvas.width,
      pageCanvas.height
    );

    const pageImage = pageCanvas.toDataURL('image/jpeg', 0.95);
    pdf.addImage(
      pageImage,
      'JPEG',
      marginMm,
      marginMm,
      contentWidth,
      currentSliceHeight * mmPerPixel
    );
  }

  pdf.save(filename);
}
