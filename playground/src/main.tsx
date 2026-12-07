import { createRoot } from 'react-dom/client';
import '../../src/styles/index.css';
import './playground.css';
import { categories, toolBySlug, toolsIn, Tool } from '../../src';
import { handOffFiles } from '../../src/lib/handoff';

// Theme: ?theme=<id> (any [data-theme] block in tokens.css).
const theme = new URLSearchParams(location.search).get('theme');
if (theme) document.documentElement.dataset.theme = theme;

function Index() {
  return (
    <main className="pg">
      <h1>@pshetye/tools playground</h1>
      {categories.map((c) => (
        <section key={c.id}>
          <h2>{c.name}</h2>
          <ul>{toolsIn(c.id).map((t) => <li key={t.slug}><a href={`/tools/${t.slug}/`}>{t.name}</a> <span className="muted">{t.summary}</span></li>)}</ul>
        </section>
      ))}
    </main>
  );
}

function ToolPage({ slug }: { slug: string }) {
  const meta = toolBySlug.get(slug);
  if (!meta) return <main className="pg"><h1>Not found</h1><a href="/">All tools</a></main>;
  document.title = `${meta.name} | playground`;
  return (
    <main className="pg">
      <p><a href="/">← All tools</a></p>
      <h1>{meta.name}</h1>
      <p className="muted">{meta.summary}</p>
      <div className="tool-root"><Tool slug={slug} /></div>
    </main>
  );
}

const m = location.pathname.match(/^\/tools\/([^/]+)\/?$/);
// Tests hand files over like a site's drop router would (tests/handoff.spec.ts).
(window as unknown as { handOffFiles: typeof handOffFiles }).handOffFiles = handOffFiles;
createRoot(document.getElementById('app')!).render(m ? <ToolPage slug={m[1]} /> : <Index />);
