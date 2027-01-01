import { useEffect, useState } from 'react';
import { pickTools, type ToolName } from '../../../design-system/components/catalog';
import { getFavorites, getRecent, onPersonalChange } from '../../../design-system/components/personal';
import { link, toolPath, POPULAR } from '../../../design-system/components/links';
import { t as shell } from '../../../design-system/components/text';
import { messages } from '@pshetye/tools/i18n';
import en from '../../i18n/en/bench';

const t = messages('bench', en);

/** Favorites and recent tools. Until there are some: a few good ones to begin with. */
export default function BenchLists() {
  const [fav, setFav] = useState<ToolName[]>([]);
  const [recent, setRecent] = useState<ToolName[]>([]);
  useEffect(() => {
    const load = () => {
      const f = pickTools(getFavorites());
      setFav(f);
      setRecent(pickTools(getRecent()).filter((x) => !f.some((y) => y.slug === x.slug)).slice(0, 6));
    };
    load();
    return onPersonalChange(load);
  }, []);
  const list = (title: string, items: ToolName[]) => items.length > 0 && (
    <section className="tb-bench-list">
      <h2 className="tb-display sm">{title}</h2>
      <ul>{items.map((x) => <li key={x.slug}><a className={`cat-${x.category}`} {...link(toolPath(x.slug))}><span className="tb-swatch" aria-hidden="true" />{x.name}</a></li>)}</ul>
    </section>
  );
  return <>{list(shell('favorites'), fav)}{list(shell('recent'), recent)}{!fav.length && !recent.length && list(t('goodFirst'), pickTools(POPULAR))}</>;
}
