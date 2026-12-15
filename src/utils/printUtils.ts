/**
 * Prints only the element marked data-print-document="<target>".
 * pageSize (e.g. "A4 landscape") sets the paper for this print job only; named @page rules
 * do not apply to the absolutely positioned print document, so this is injected instead.
 */
export function printDocument(target: string, pageSize?: string): void {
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
  const previousTarget = document.body.dataset.printTarget;
  const restoreTarget = () => {
    previousSelection.forEach(([node, value]) => {
      if (value === null) delete node.dataset.printSelected;
      else node.setAttribute('data-print-selected', value);
    });
    if (previousTarget) {
      document.body.dataset.printTarget = previousTarget;
    } else {
      delete document.body.dataset.printTarget;
    }
  };

  let pageStyle: HTMLStyleElement | null = null;
  if (pageSize && /^[A-Za-z0-9 .]+$/.test(pageSize)) {
    pageStyle = document.createElement('style');
    pageStyle.dataset.printPageSize = target;
    pageStyle.textContent = `@media print { @page { size: ${pageSize}; margin: 10mm; } }`;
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
