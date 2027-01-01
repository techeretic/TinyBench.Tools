import { categories, flows, toolsIn } from './catalog';
import { link, categoryPath } from './links';
import { t } from './text';
import { commas } from '@pshetye/tools/i18n';

/**
 * Category blocks sized by tool count: the two biggest categories are 2×2, the rest 1×1,
 * and leftover cells in the last row are filled by widening the next-biggest blocks.
 */
export function bentoLayout(cats: ReturnType<typeof categories>, cols = 4) {
  const sized = cats.map((c) => ({ c, n: toolsIn(c.id).length })).sort((a, b) => b.n - a.n);
  const big = sized.slice(0, 2), rest = sized.slice(2);
  const gap = (cols - (rest.length % cols)) % cols;
  const wide = new Set(rest.slice(0, gap).map((x) => x.c.id));
  return [...big.map((x) => ({ ...x, size: 'w2 h2' })), ...rest.map((x) => ({ ...x, size: wide.has(x.c.id) ? 'w2' : '' }))];
}

/**
 * `flowsHref`: also show the Flows section as one full-width block under the categories,
 * linking there. Live flows are named; planned ones are marked "soon".
 *
 * `small`: even blocks with only the name and the count, where the blocks are not the main thing.
 */
export default function Bento({ href, flowsHref = null, small = false }: { href?: (category: string) => string; flowsHref?: string | null; small?: boolean }) {
  const live = flows().filter((f) => f.status === 'live');
  if (small) {
    const block = (id: string, name: string, n: number, to: { href: string }, testId?: string) => (
      <a key={id} className={`tb-block cat-${id}`} {...to} data-testid={testId}>
        <span className="tb-block-head"><span className="tb-block-name">{name}</span><span className="tb-block-count">{n}</span></span>
      </a>
    );
    return (
      <div className="tb-bento small">
        {categories().map((c) => block(c.id, c.name, toolsIn(c.id).length, href ? { href: href(c.id) } : link(categoryPath(c.id))))}
        {flowsHref && live.length > 0 && block('flows', t('flows'), live.length, link(flowsHref), 'bento-flows')}
      </div>
    );
  }
  return (
    <div className="tb-bento">
      {bentoLayout(categories()).map(({ c, n, size }) => {
        const names = toolsIn(c.id).map((x) => x.name);
        const shown = size.includes('w2') ? 5 : 3;
        return (
          <a key={c.id} className={`tb-block cat-${c.id} ${size}`} {...(href ? { href: href(c.id) } : link(categoryPath(c.id)))}>
            <span className="tb-block-head"><span className="tb-block-name">{c.name}</span><span className="tb-block-count">{n}</span></span>
            <span className="tb-block-list">{n > shown ? t('blockMore', { names: commas(names.slice(0, shown)), n: n - shown }) : commas(names)}</span>
          </a>
        );
      })}
      {flowsHref && live.length > 0 && (
        <a className="tb-block tb-block-flows cat-flows" {...link(flowsHref)} data-testid="bento-flows">
          <span className="tb-block-head">
            <span className="tb-block-name">{t('flows')}</span>
            <span className="tb-block-count">{live.length}</span>
          </span>
          <span className="tb-flows-body">
            <span className="tb-block-list">{t('flowsBlock')}</span>
            <span className="tb-flows-items">
              {flows().map((f) => (
                <span key={f.slug} className="tb-flows-item" data-planned={f.status === 'planned' || undefined}>
                  <b>{f.name}</b>{f.status === 'planned' ? <i> {t('soon')}</i> : <span className="tb-flows-steps">{f.steps.join(' → ')}</span>}
                </span>
              ))}
            </span>
          </span>
        </a>
      )}
    </div>
  );
}
