import { useEffect, useState } from 'react';
import { liveCategories, toolsIn, categoryById, toolBySlug, type CategoryId, type ToolMeta } from '@pshetye/tools';
import { getFavorites, getRecent, onPersonalChange } from './personal';
import { SearchButton } from './CommandPalette';
import { toolHref, categoryHref } from './links';

/**
 * Ruled-index side panel. The open category fills with its block color; the current tool gets a square marker.
 * Tools in `newSlugs` (recently added; the site computes it) get a "New" badge.
 */
export default function SidePanel({ current, open, href = toolHref, catHref = categoryHref, home = '/', newSlugs = [] }: {
  current?: string; open?: CategoryId; href?: (slug: string) => string; catHref?: (id: CategoryId) => string; home?: string; newSlugs?: string[];
}) {
  const [shown, setShown] = useState(false);
  // Favorites, then recent tools that aren't favorites. Read after mount (localStorage).
  const [mine, setMine] = useState<{ fav: ToolMeta[]; recent: ToolMeta[] }>({ fav: [], recent: [] });
  useEffect(() => {
    const pick = (slugs: string[]) => slugs.map((s) => toolBySlug.get(s)).filter((t): t is ToolMeta => !!t);
    const load = () => {
      const fav = pick(getFavorites());
      setMine({ fav, recent: pick(getRecent()).filter((t) => !fav.includes(t) && t.slug !== current).slice(0, 5) });
    };
    load();
    return onPersonalChange(load);
  }, [current]);
  const mineLink = (t: ToolMeta, star: boolean) => (
    <a key={t.slug} className={`tb-side-tool tb-side-mine cat-${t.category}`} href={href(t.slug)}>
      <span className="tb-swatch" aria-hidden="true" />{t.name}{star && <span className="visually-hidden"> (favorite)</span>}
    </a>
  );
  return (
    <nav className="tb-side" aria-label="Tools">
      <a className="tb-side-brand tb-wordmark" href={home}>TinyBench<span className="tb-dot">.</span>Tools</a>
      <div className="tb-side-search"><SearchButton /></div>
      {/* Narrow screens: the list collapses behind this button. */}
      <button type="button" className="tb-side-toggle" aria-expanded={shown} aria-controls="tb-side-list" onClick={() => setShown(!shown)}>
        {shown ? 'Hide tools' : `Browse tools${open ? ` · ${categoryById.get(open)?.name}` : ''}`}<span aria-hidden="true">{shown ? '−' : '+'}</span>
      </button>
      <div id="tb-side-list" className="tb-side-list" data-shown={shown || undefined}>
      {(mine.fav.length > 0 || mine.recent.length > 0) && (
        <div className="tb-side-group tb-side-bench">
          {mine.fav.length > 0 && <p className="tb-side-label">Favorites</p>}
          {mine.fav.map((t) => mineLink(t, true))}
          {mine.recent.length > 0 && <p className="tb-side-label">Recent</p>}
          {mine.recent.map((t) => mineLink(t, false))}
        </div>
      )}
      {liveCategories.map((c) => {
        const list = toolsIn(c.id);
        const isOpen = c.id === open;
        return (
          <div key={c.id} className={`tb-side-group cat-${c.id}`} data-open={isOpen || undefined}>
            <a className="tb-side-cat" href={catHref(c.id)} aria-current={isOpen && !current ? 'page' : undefined}>
              <span className="tb-swatch" aria-hidden="true" />{c.name}<span className="tb-count">{list.length}</span>
            </a>
            {isOpen && list.map((t) => (
              <a key={t.slug} className="tb-side-tool" href={href(t.slug)} aria-current={t.slug === current ? 'page' : undefined}>{t.name}{newSlugs.includes(t.slug) && <span className="tb-new">New</span>}</a>
            ))}
          </div>
        );
      })}
      </div>
      <p className="tb-side-foot">No uploads · No accounts · Works offline</p>
    </nav>
  );
}
