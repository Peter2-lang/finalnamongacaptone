/**
 * Many forms render `<label>Text</label><input/>` without htmlFor, so clicking the label does not
 * focus the field and screen readers announce inputs without a name. This links each such label to
 * the single form control that immediately follows it. Labels that already wrap or point at a
 * control are left alone, and nothing is linked when the target is ambiguous.
 */
const CONTROL = 'input:not([type=hidden]):not([type=checkbox]):not([type=radio]), select, textarea';
let sequence = 0;

export function linkLabelsToControls(root: ParentNode): number {
  let linked = 0;
  root.querySelectorAll<HTMLLabelElement>('label:not([for])').forEach(label => {
    if (label.control || label.querySelector('input, select, textarea')) return;
    const next = label.nextElementSibling;
    if (!next) return;
    let control: Element | null = null;
    if (next.matches(CONTROL)) control = next;
    else {
      const candidates = next.querySelectorAll(CONTROL);
      if (candidates.length === 1 && !next.querySelector('label')) control = candidates[0];
    }
    if (!control) return;
    if (!control.id) control.id = `auto-field-${++sequence}`;
    label.htmlFor = control.id;
    linked++;
  });
  return linked;
}

/** Keeps labels linked as pages and pop-ups render. Returns a cleanup function. */
export function observeLabelLinking(root: HTMLElement): () => void {
  let scheduled = false;
  const run = () => { scheduled = false; linkLabelsToControls(root); };
  const observer = new MutationObserver(() => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(run);
  });
  observer.observe(root, { childList: true, subtree: true });
  run();
  return () => observer.disconnect();
}
