import { configureTools, Tool } from '@pshetye/tools';
import { toolHref } from '../../design-system/components/links';

// Site values the library's tools show or link to. Runs before any tool renders.
// Tools that keep data link to "Settings"; TinyBench's data controls live on the privacy page.
configureTools({
  siteName: 'TinyBench.Tools',
  origin: 'https://tinybench.tools',
  href: (t) => ('tool' in t ? toolHref(t.tool) : '/privacy/#your-data'),
});

export default function ToolHost({ slug }: { slug: string }) {
  return <Tool slug={slug} fallback={<div className="tool-loading">Loading tool…</div>} />;
}
