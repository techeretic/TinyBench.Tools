// Many tools write a visible label next to its control instead of around it:
//   <label>Length</label><input type="range" />
// That shows the text but doesn't tell assistive tech which control it names. linkLabels()
// connects each such label to its control (label[for] + id), so screen readers announce it
// and clicking the label focuses the control. observeLabels() keeps doing it as tools
// re-render. Labels that already wrap a control or have htmlFor are left alone.

const CONTROL = 'input:not([type=hidden]), select, textarea, meter, progress, output';
let seq = 0;

/** The control a free-standing label names: its next sibling, or the only control inside it. */
function controlFor(label: HTMLLabelElement): HTMLElement | null {
  const next = label.nextElementSibling as HTMLElement | null;
  if (!next) return null;
  if (next.matches(CONTROL)) return next;
  const inside = next.querySelectorAll<HTMLElement>(CONTROL);
  return inside.length === 1 ? inside[0] : null;
}

export function linkLabels(root: ParentNode) {
  for (const label of root.querySelectorAll<HTMLLabelElement>('label:not([for])')) {
    if (label.control) continue; // wraps its control already
    const ctl = controlFor(label);
    if (!ctl) continue;
    if (!ctl.id) ctl.id = `tl-${++seq}`;
    label.htmlFor = ctl.id;
  }
}

/** Links labels in `root` now and whenever its content changes. Returns a stop function. */
export function observeLabels(root: Element): () => void {
  linkLabels(root);
  let queued = false;
  const mo = new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; linkLabels(root); });
  });
  mo.observe(root, { childList: true, subtree: true });
  return () => mo.disconnect();
}
