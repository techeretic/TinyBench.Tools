import { liveCategories, toolsIn, type Category } from '@pshetye/tools';
import { categoryHref } from './links';

/**
 * Category blocks sized by tool count: the two biggest categories are 2×2, the rest 1×1,
 * and leftover cells in the last row are filled by widening the next-biggest blocks.
 */
export function bentoLayout(cats: Category[], cols = 4) {
  const sized = cats.map((c) => ({ c, n: toolsIn(c.id).length })).sort((a, b) => b.n - a.n);
  const big = sized.slice(0, 2), rest = sized.slice(2);
  const gap = (cols - (rest.length % cols)) % cols;
  const wide = new Set(rest.slice(0, gap).map((x) => x.c.id));
  return [...big.map((x) => ({ ...x, size: 'w2 h2' })), ...rest.map((x) => ({ ...x, size: wide.has(x.c.id) ? 'w2' : '' }))];
}

export default function Bento({ href = categoryHref }: { href?: (category: string) => string }) {
  return (
    <div className="tb-bento">
      {bentoLayout(liveCategories).map(({ c, n, size }) => {
        const names = toolsIn(c.id).map((t) => t.name);
        const shown = size.includes('w2') ? 5 : 3;
        return (
          <a key={c.id} className={`tb-block cat-${c.id} ${size}`} href={href(c.id)}>
            <span className="tb-block-head"><span className="tb-block-name">{c.name}</span><span className="tb-block-count">{n}</span></span>
            <span className="tb-block-list">{names.slice(0, shown).join(', ')}{n > shown ? ` and ${n - shown} more` : ''}</span>
          </a>
        );
      })}
    </div>
  );
}
