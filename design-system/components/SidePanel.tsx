import { useEffect, useState } from 'react';
import type { CategoryId } from '@pshetye/tools/registry';
import { categories, categoryName, liveFlows, pickTools, toolsIn, type ToolName } from './catalog';
import { getFavorites, getRecent, onPersonalChange } from './personal';
import { SearchButton } from './CommandPalette';
import { link, toolPath, categoryPath } from './links';
import { t } from './text';

/**
 * Ruled-index side panel. The open category fills with its block color; the current tool gets a square marker.
 * Tools in `newSlugs` (recently added; the site computes it) get a "New" badge.
 */
export default function SidePanel({ current, open, href, catHref, home, newSlugs = [], flowsHref = '/flows/' }: {
  /** The current tool's slug, or the current flow's when `open` is 'flows'. */
  current?: string; open?: CategoryId | 'flows'; href?: (slug: string) => string; catHref?: (id: CategoryId) => string; home?: string; newSlugs?: string[];
  /** The Flows section (ready-made chains of tools); its flows are at <flowsHref><slug>/. Null hides it. */
  flowsHref?: string | null;
}) {
  const toTool = (slug: string) => (href ? { href: href(slug) } : link(toolPath(slug)));
  const toCategory = (id: CategoryId) => (catHref ? { href: catHref(id) } : link(categoryPath(id)));
  const [shown, setShown] = useState(false);
  // Favorites, then recent tools that aren't favorites. Read after mount (localStorage).
  const [mine, setMine] = useState<{ fav: ToolName[]; recent: ToolName[] }>({ fav: [], recent: [] });
  useEffect(() => {
    const load = () => {
      const fav = pickTools(getFavorites());
      setMine({ fav, recent: pickTools(getRecent()).filter((t) => !fav.some((f) => f.slug === t.slug) && t.slug !== current).slice(0, 5) });
    };
    load();
    return onPersonalChange(load);
  }, [current]);
  const mineLink = (m: ToolName, star: boolean) => (
    <a key={m.slug} className={`tb-side-tool tb-side-mine cat-${m.category}`} {...toTool(m.slug)}>
      <span className="tb-swatch" aria-hidden="true" />{m.name}{star && <span className="visually-hidden"> {t('favoriteNote')}</span>}
    </a>
  );
  return (
    <nav className="tb-side" aria-label={t('tools')}>
      <a className="tb-side-brand tb-wordmark" {...(home ? { href: home } : link('/'))}>TinyBench<span className="tb-dot">.</span>Tools</a>
      <div className="tb-side-search"><SearchButton /></div>
      {/* Narrow screens: the list collapses behind this button. */}
      <button type="button" className="tb-side-toggle" aria-expanded={shown} aria-controls="tb-side-list" onClick={() => setShown(!shown)}>
        {shown ? t('hideTools') : open ? t('browseToolsIn', { category: open === 'flows' ? t('flows') : categoryName(open) }) : t('browseTools')}<svg className="tb-side-chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={shown ? { transform: 'rotate(180deg)' } : undefined}><path d="M6 9l6 6 6-6" /></svg>
      </button>
      <div id="tb-side-list" className="tb-side-list" data-shown={shown || undefined}>
      {(mine.fav.length > 0 || mine.recent.length > 0) && (
        <div className="tb-side-group tb-side-bench">
          {mine.fav.length > 0 && <p className="tb-side-label">{t('favorites')}</p>}
          {mine.fav.map((m) => mineLink(m, true))}
          {mine.recent.length > 0 && <p className="tb-side-label">{t('recent')}</p>}
          {mine.recent.map((m) => mineLink(m, false))}
        </div>
      )}
      {categories().map((c) => {
        const list = toolsIn(c.id);
        const isOpen = c.id === open;
        return (
          <div key={c.id} className={`tb-side-group cat-${c.id}`} data-open={isOpen || undefined}>
            <a className="tb-side-cat" {...toCategory(c.id)} aria-current={isOpen && !current ? 'page' : undefined}>
              <span className="tb-swatch" aria-hidden="true" />{c.name}<span className="tb-count">{list.length}</span>
            </a>
            {isOpen && list.map((m) => (
              <a key={m.slug} className="tb-side-tool" {...toTool(m.slug)} aria-current={m.slug === current ? 'page' : undefined}>{m.name}{newSlugs.includes(m.slug) && <span className="tb-new">{t('isNew')}</span>}</a>
            ))}
          </div>
        );
      })}
      {flowsHref && liveFlows().length > 0 && (
        <div className="tb-side-group cat-flows" data-open={open === 'flows' || undefined}>
          <a className="tb-side-cat" {...link(flowsHref)} aria-current={open === 'flows' && !current ? 'page' : undefined}>
            <span className="tb-swatch" aria-hidden="true" />{t('flows')}<span className="tb-count">{liveFlows().length}</span>
          </a>
          {open === 'flows' && liveFlows().map((f) => (
            <a key={f.slug} className="tb-side-tool" {...link(`${flowsHref}${f.slug}/`)} aria-current={f.slug === current ? 'page' : undefined}>{f.name}</a>
          ))}
        </div>
      )}
      </div>
      <p className="tb-side-foot">{t('sideFoot')}</p>
    </nav>
  );
}
