import { useEffect } from 'react';
import { configureTools, Tool } from '@pshetye/tools';
import { pushRecent } from '../../design-system/components/personal';
import { toolHref } from '../../design-system/components/links';

// Site values the library's tools show or link to. Runs before any tool renders.
configureTools({
  siteName: 'TinyBench.Tools',
  origin: 'https://tinybench.tools',
  href: (t) => ('tool' in t ? toolHref(t.tool) : '/settings/'),
});

export default function ToolHost({ slug }: { slug: string }) {
  useEffect(() => pushRecent(slug), [slug]);
  return <Tool slug={slug} fallback={<div className="tool-loading">Loading tool…</div>} />;
}
