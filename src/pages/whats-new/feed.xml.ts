// Atom feed of /whats-new/ (TOOL-155).
import type { APIRoute } from 'astro';
import { toolBySlug } from '@pshetye/tools/registry';
import { entries, entryId, FEED_PATH } from '../../data/whats-new';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const GET: APIRoute = ({ site }) => {
  const base = site!.origin;
  const page = `${base}/whats-new/`;
  const items = entries.map((e) => {
    const target = e.tool && toolBySlug.has(e.tool) ? `${base}/tools/${e.tool}/` : e.href ? new URL(e.href, base).href : `${page}#${entryId(e)}`;
    const text = e.credit ? `${e.text} Thanks to ${e.credit} for asking.` : e.text;
    const when = new Date(e.date).toISOString();
    return `  <entry>
    <id>${page}#${entryId(e)}</id>
    <title>${esc(e.title)}</title>
    <link rel="alternate" type="text/html" href="${esc(target)}"/>
    <published>${when}</published>
    <updated>${when}</updated>
    <summary>${esc(text)}</summary>
  </entry>`;
  });
  const xml = `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <id>${page}</id>
  <title>TinyBench.Tools: what's new</title>
  <subtitle>New tools and notable changes on TinyBench.Tools.</subtitle>
  <link rel="self" type="application/atom+xml" href="${base}${FEED_PATH}"/>
  <link rel="alternate" type="text/html" href="${page}"/>
  <icon>${base}/icons/favicon-32.png</icon>
  <updated>${new Date(entries[0].date).toISOString()}</updated>
  <author><name>Prathamesh Shetye</name><uri>https://prathamesh.dev</uri></author>
${items.join('\n')}
</feed>
`;
  return new Response(xml, { headers: { 'content-type': 'application/atom+xml; charset=utf-8' } });
};
