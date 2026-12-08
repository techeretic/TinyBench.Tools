import { lazy, Suspense, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { loaders } from './loaders';
import { observeLabels } from '../lib/label-links';
import { ToolSlug } from '../lib/tool-context';
import { hasHandOff, isTextFile, takeHandOff } from '../lib/handoff';

/**
 * Renders one tool by slug, loading its code on demand.
 * Sites wrap it in their own page chrome; `fallback` shows while the chunk loads.
 * Free-standing labels inside the tool are linked to their controls (see lib/label-links).
 * Files handed to this tool from another page (lib/handoff) open in its Dropzone, or, for
 * text tools, fill its first text box.
 */
export default function Tool({ slug, fallback }: { slug: string; fallback?: ReactNode }) {
  const Impl = useMemo(() => (loaders[slug] ? lazy(loaders[slug]) : null), [slug]);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => (root.current ? observeLabels(root.current) : undefined), []);
  if (!Impl) return <p className="error">Tool not found.</p>;
  return (
    <ToolSlug.Provider value={slug}>
      <div ref={root} className="tool-body">
        <Suspense fallback={fallback ?? <div className="tool-loading">Loading tool…</div>}>
          <Impl />
          <TextHandOff slug={slug} root={root} />
        </Suspense>
      </div>
    </ToolSlug.Provider>
  );
}

const TEXT_LIMIT = 5 * 1024 * 1024;

/**
 * For tools without a Dropzone: once the tool has rendered (and any Dropzone had its chance),
 * a handed-off text file fills the tool's first editable text box, as if pasted.
 */
function TextHandOff({ slug, root }: { slug: string; root: React.RefObject<HTMLDivElement | null> }) {
  useEffect(() => {
    let live = true;
    const t = setTimeout(async () => {
      if (!live || !(await hasHandOff(slug))) return;
      const box = root.current?.querySelector<HTMLTextAreaElement>('textarea:not([readonly]):not([disabled])');
      if (!box) return;
      const files = await takeHandOff(slug);
      const f = files?.find(isTextFile);
      if (!live || !f || f.size > TEXT_LIMIT) return;
      const text = await f.text();
      // React tracks the value itself: set it through the native setter, then fire 'input'.
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(box, text);
      box.dispatchEvent(new Event('input', { bubbles: true }));
    }, 400);
    return () => { live = false; clearTimeout(t); };
  }, [slug, root]);
  return null;
}
