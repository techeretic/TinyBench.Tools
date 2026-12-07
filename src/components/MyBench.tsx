import { useEffect, useState } from 'react';
import { toolBySlug, type ToolMeta } from '@pshetye/tools';
import { getFavorites, getRecent, onPersonalChange } from '../../design-system/components/personal';
import { toolHref } from '../../design-system/components/links';

/** Home page: your favorites and recently used tools. Renders nothing until there are some. */
export default function MyBench() {
  const [mine, setMine] = useState<{ fav: ToolMeta[]; recent: ToolMeta[] } | null>(null);
  useEffect(() => {
    const pick = (s: string[]) => s.map((x) => toolBySlug.get(x)).filter((t): t is ToolMeta => !!t);
    const load = () => { const fav = pick(getFavorites()); setMine({ fav, recent: pick(getRecent()).filter((t) => !fav.includes(t)).slice(0, 6) }); };
    load();
    return onPersonalChange(load);
  }, []);
  if (!mine || (!mine.fav.length && !mine.recent.length)) return null;
  const row = (label: string, items: ToolMeta[]) => items.length > 0 && (
    <div className="tb-bench-row">
      <h3 className="tb-eyebrow">{label}</h3>
      <div className="tb-drop-list">
        {items.map((t) => <a key={t.slug} className={`tb-drop-tool cat-${t.category}`} href={toolHref(t.slug)}><span className="tb-swatch" aria-hidden="true" />{t.name}</a>)}
      </div>
    </div>
  );
  return (
    <section className="tb-container tb-section tb-bench" aria-label="Your tools">
      {row('Favorites', mine.fav)}
      {row('Recently used', mine.recent)}
    </section>
  );
}
