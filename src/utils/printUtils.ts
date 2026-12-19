/**
 * Prints only the element marked data-print-document="<target>".
 *
 * Paper size and margins are set per document for this print job only. Named @page rules do
 * not apply to the absolutely positioned print document, so the matching @page rule is injected.
 * Windows (modals) that contain the document are temporarily un-clipped so every page prints,
 * not just the part visible on screen.
 */
export interface PageSetup { size: string; margin: string }

/** Paper for each printable document (matches the official layouts). */
export const PRINT_PAGE_SETUP: Record<string, PageSetup> = {
  'swine-record': { size: 'letter portrait', margin: '10mm' },
  'registry-report': { size: 'legal landscape', margin: '8mm' },
  'official-report': { size: 'letter landscape', margin: '8mm' },
  masterlist: { size: 'legal landscape', margin: '8mm' },
  'biosecurity-report': { size: 'legal landscape', margin: '8mm' },
  transmittal: { size: 'letter portrait', margin: '12mm' },
  'legal-document': { size: 'letter portrait', margin: '12mm' },
  'legal-source': { size: 'letter portrait', margin: '10mm' },
  'biosecurity-certificate': { size: 'letter portrait', margin: '12mm' },
  'takeoff-record': { size: 'letter portrait', margin: '12mm' },
  certificate: { size: 'A4 portrait', margin: '0' },
  'certificate-template-preview': { size: 'A4 portrait', margin: '0' },
};

const CERTIFICATE_PAPER: Record<string, Record<string, string>> = {
  a4: { portrait: 'A4 portrait', landscape: 'A4 landscape' },
  letter: { portrait: 'letter portrait', landscape: 'letter landscape' },
  legal: { portrait: 'legal portrait', landscape: 'legal landscape' },
  folio: { portrait: '8.5in 13in', landscape: '13in 8.5in' },
};

const SAFE_SIZE = /^[A-Za-z0-9 .]+$/;

/** Picks the paper for a print job: explicit size, the certificate's own paper, or the document default. */
const SAFE_MARGIN = /^\d+(\.\d+)?(mm|in)$/;

export function resolvePageSetup(target: string, explicitSize: string | undefined, documentClassNames: string[], explicitMargin?: string): PageSetup | null {
  const base = PRINT_PAGE_SETUP[target];
  const margin = explicitMargin && SAFE_MARGIN.test(explicitMargin) ? explicitMargin : base?.margin ?? '10mm';
  if (explicitSize && SAFE_SIZE.test(explicitSize)) return { size: explicitSize, margin };
  if (target === 'certificate' || target === 'certificate-template-preview') {
    for (const name of documentClassNames) {
      const match = /^certificate-page-(a4|letter|legal|folio)-(portrait|landscape)$/.exec(name);
      if (match) return { size: CERTIFICATE_PAPER[match[1]][match[2]], margin: '0' };
    }
  }
  return base ?? null;
}

export function printDocument(target: string, pageSize?: string, margin?: string): void {
  if (typeof window === 'undefined' || typeof window.print !== 'function') {
    throw new Error('Printing is not available in this browser.');
  }

  const documents = Array.from(document.querySelectorAll<HTMLElement>('[data-print-document]'));
  const selected = documents.filter(node => node.dataset.printDocument === target);
  if (!selected.length) throw new Error('The requested document preview is unavailable.');
  // Multiple previews can be mounted together; only the requested document may print.
  const previousSelection = documents.map(node => [node, node.getAttribute('data-print-selected')] as const);
  documents.forEach(node => {
    if (selected.some(active => active === node || active.contains(node) || node.contains(active))) {
      node.dataset.printSelected = 'true';
    } else {
      node.dataset.printSelected = 'false';
    }
  });
  // Un-clip the windows that contain the document (fixed overlays with their own scrolling).
  const ancestors = new Set<HTMLElement>();
  for (const node of selected) {
    for (let parent = node.parentElement; parent && parent !== document.body; parent = parent.parentElement) ancestors.add(parent);
  }
  ancestors.forEach(node => node.setAttribute('data-print-ancestor', ''));

  const previousTarget = document.body.dataset.printTarget;
  const restoreTarget = () => {
    previousSelection.forEach(([node, value]) => {
      if (value === null) delete node.dataset.printSelected;
      else node.setAttribute('data-print-selected', value);
    });
    ancestors.forEach(node => node.removeAttribute('data-print-ancestor'));
    if (previousTarget) {
      document.body.dataset.printTarget = previousTarget;
    } else {
      delete document.body.dataset.printTarget;
    }
  };

  let pageStyle: HTMLStyleElement | null = null;
  const classNames = selected.flatMap(node => [node, ...Array.from(node.querySelectorAll<HTMLElement>('[class*="certificate-page-"]'))])
    .flatMap(node => Array.from(node.classList));
  const setup = resolvePageSetup(target, pageSize, classNames, margin);
  if (setup) {
    pageStyle = document.createElement('style');
    pageStyle.dataset.printPageSize = target;
    pageStyle.textContent = `@media print { @page { size: ${setup.size}; margin: ${setup.margin}; } }`;
    document.head.append(pageStyle);
  }
  const restoreAll = () => { pageStyle?.remove(); restoreTarget(); };

  document.body.dataset.printTarget = target;
  window.addEventListener('afterprint', restoreAll, { once: true });
  void import('../services/activityLogApi.ts').then(m => m.logExportEvent(target, 'print')).catch(() => {});

  try {
    window.print();
  } catch (error) {
    window.removeEventListener('afterprint', restoreAll);
    restoreAll();
    throw error;
  }
}
