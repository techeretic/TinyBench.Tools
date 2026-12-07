import { lazy, Suspense, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { loaders } from './loaders';
import { observeLabels } from '../lib/label-links';

/**
 * Renders one tool by slug, loading its code on demand.
 * Sites wrap it in their own page chrome; `fallback` shows while the chunk loads.
 * Free-standing labels inside the tool are linked to their controls (see lib/label-links).
 */
export default function Tool({ slug, fallback }: { slug: string; fallback?: ReactNode }) {
  const Impl = useMemo(() => (loaders[slug] ? lazy(loaders[slug]) : null), [slug]);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => (root.current ? observeLabels(root.current) : undefined), []);
  if (!Impl) return <p className="error">Tool not found.</p>;
  return (
    <div ref={root} className="tool-body">
      <Suspense fallback={fallback ?? <div className="tool-loading">Loading tool…</div>}>
        <Impl />
      </Suspense>
    </div>
  );
}
