// Messages with links in them, as HTML for Astro's set:html.
import { toolsConfig } from '@pshetye/tools/config';
import type { Catalog, Translate } from '@pshetye/tools/i18n';
import { link } from '../../design-system/components/links';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** A page's English path or a full address, or that with more attributes. hreflang 'en' keeps the English page. */
type Target = string | ({ href: string } & Record<string, string>);

export function anchor(to: Target, html: string): string {
  const { href, ...rest } = typeof to === 'string' ? { href: to } : to;
  const where = href.startsWith('/') && rest.hreflang !== 'en' ? link(href) : { href };
  return `<a ${Object.entries({ ...where, ...rest }).map(([k, v]) => `${k.toLowerCase()}="${esc(v)}"`).join(' ')}>${html}</a>`;
}

/**
 * html(t, 'networkText', { links: { privacy: '/privacy/' }, values: { n }, raw: { tools: '<a …' } })
 * <b> and <code> stay as they are; every other tag needs a link.
 */
export function html<C extends Catalog>(t: Translate<C>, key: keyof C & string, { links = {}, values, raw = {} }: {
  links?: Record<string, Target>; values?: Record<string, string | number>; raw?: Record<string, string>;
} = {}): string {
  return t.parts(key, values).map(({ tag, text }) => {
    const inner = esc(text).replace(/\{(\w+)\}/g, (all, k: string) => raw[k] ?? all);
    if (!tag) return inner;
    if (tag === 'b' || tag === 'code') return `<${tag}>${inner}</${tag}>`;
    if (!links[tag]) throw new Error(`Message "${key}": no link for <${tag}>.`);
    return anchor(links[tag], inner);
  }).join('');
}

/** "A, B and C", each item already HTML. */
export function listHtml(items: string[]): string {
  const { language } = toolsConfig();
  const list = new Intl.ListFormat(language === 'en' ? 'en-GB' : language); // en-GB: no comma before "and"
  const joined = list.formatToParts(items).map((p) => (p.type === 'element' ? p.value : esc(p.value))).join('');
  // Chinese puts a space next to Latin letters: "API 测试和 MCP 服务器测试". Tags in between don't count.
  return language === 'zh-Hans' ? joined.replace(/和(?=(?:<[^>]*>)*[A-Za-z0-9])/, '和 ') : joined;
}
