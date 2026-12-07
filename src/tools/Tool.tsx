import { lazy, Suspense, useMemo, type ReactNode } from 'react';
import { loaders } from './loaders';

/**
 * Renders one tool by slug, loading its code on demand.
 * Sites wrap it in their own page chrome; `fallback` shows while the chunk loads.
 */
export default function Tool({ slug, fallback }: { slug: string; fallback?: ReactNode }) {
  const Impl = useMemo(() => (loaders[slug] ? lazy(loaders[slug]) : null), [slug]);
  if (!Impl) return <p className="error">Tool not found.</p>;
  return (
    <Suspense fallback={fallback ?? <div className="tool-loading">Loading tool…</div>}>
      <Impl />
    </Suspense>
  );
}
