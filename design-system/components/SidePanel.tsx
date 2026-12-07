import { useState } from 'react';
import { liveCategories, toolsIn, categoryById, type CategoryId } from '@pshetye/tools';
import { SearchButton } from './CommandPalette';
import { toolHref, categoryHref } from './links';

/** Ruled-index side panel. The open category fills with its block color; the current tool gets a square marker. */
export default function SidePanel({ current, open, href = toolHref, catHref = categoryHref, home = '/' }: {
  current?: string; open?: CategoryId; href?: (slug: string) => string; catHref?: (id: CategoryId) => string; home?: string;
}) {
  const [shown, setShown] = useState(false);
  return (
    <nav className="tb-side" aria-label="Tools">
      <a className="tb-side-brand tb-wordmark" href={home}>TinyBench<span className="tb-dot">.</span>Tools</a>
      <div className="tb-side-search"><SearchButton /></div>
      {/* Narrow screens: the list collapses behind this button. */}
      <button type="button" className="tb-side-toggle" aria-expanded={shown} aria-controls="tb-side-list" onClick={() => setShown(!shown)}>
        {shown ? 'Hide tools' : `Browse tools${open ? ` · ${categoryById.get(open)?.name}` : ''}`}<span aria-hidden="true">{shown ? '−' : '+'}</span>
      </button>
      <div id="tb-side-list" className="tb-side-list" data-shown={shown || undefined}>
      {liveCategories.map((c) => {
        const list = toolsIn(c.id);
        const isOpen = c.id === open;
        return (
          <div key={c.id} className={`tb-side-group cat-${c.id}`} data-open={isOpen || undefined}>
            <a className="tb-side-cat" href={catHref(c.id)} aria-current={isOpen && !current ? 'page' : undefined}>
              <span className="tb-swatch" aria-hidden="true" />{c.name}<span className="tb-count">{list.length}</span>
            </a>
            {isOpen && list.map((t) => (
              <a key={t.slug} className="tb-side-tool" href={href(t.slug)} aria-current={t.slug === current ? 'page' : undefined}>{t.name}</a>
            ))}
          </div>
        );
      })}
      </div>
      <p className="tb-side-foot">No uploads · No accounts · Works offline</p>
    </nav>
  );
}
