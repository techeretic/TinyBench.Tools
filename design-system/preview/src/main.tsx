import { createRoot } from 'react-dom/client';
import { useState } from 'react';
import '../../index.css';
import './preview.css';
import { configureTools, toolBySlug, toolsIn, liveCategories, Tool } from '@pshetye/tools';
import { Button } from '@pshetye/tools/ds';
import { Segmented, Dropzone } from '@pshetye/tools/components/ui';
import CommandPalette, { SearchButton } from '../../components/CommandPalette';
import SidePanel from '../../components/SidePanel';
import Bento from '../../components/Bento';
import ToolBand from '../../components/ToolBand';
import { applyScheme, initialScheme, type Scheme } from '../../components/scheme';

configureTools({ siteName: 'TinyBench.Tools', origin: 'https://tinybench.tools' });
const toolHref = (slug: string) => `/tools/${slug}/`;
const catHref = (id: string) => toolHref(toolsIn(id as never)[0].slug);
const POPULAR = ['merge-pdf', 'json-formatter', 'image-compressor', 'password-generator', 'qr-code-generator'];

const params = new URLSearchParams(location.search);
applyScheme((params.get('scheme') as Scheme) || initialScheme());

function SchemeToggle() {
  const [s, setS] = useState<Scheme>((document.documentElement.dataset.scheme as Scheme) || 'light');
  const flip = () => { const n = s === 'dark' ? 'light' : 'dark'; applyScheme(n, true); setS(n); };
  return <button type="button" className="btn" onClick={flip} aria-label={`Switch to ${s === 'dark' ? 'light' : 'dark'} mode`}>{s === 'dark' ? 'Light' : 'Dark'}</button>;
}

const SEMANTIC = ['bg', 'surface', 'surface-sunken', 'text', 'text-2', 'text-muted', 'accent', 'ok', 'warn', 'danger', 'mark'];

function Reference() {
  const [mode, setMode] = useState<'format' | 'minify'>('format');
  return (
    <>
      <header className="tb-container tb-header">
        <a className="tb-wordmark" href="/">TinyBench<span className="tb-dot">.</span>Tools</a>
        <nav className="tb-nav"><a href="/" aria-current="page">Design system</a><a href="/tools/merge-pdf/">Tool page</a></nav>
        <span className="ds-push" />
        <SearchButton />
        <SchemeToggle />
      </header>

      <main className="tb-container ds-page">
        <section className="ds-hero">
          <h1 className="tb-display xl">Tiny tools<br />for everyday<br />work.</h1>
          <div className="tb-ruled">
            <p><b>Ink for actions, color for identity.</b> Buttons, focus and rules are ink; category color says where you are.</p>
            <p><b>Square, ruled, flat.</b> No radii, no soft shadows; 2px rules for structure, 1px for rows.</p>
            <p><b>Big type decorates.</b> Space Grotesk display, Inter for reading, Geist Mono for keys and code.</p>
          </div>
        </section>

        <h2 className="tb-display sm ds-h">Color</h2>
        <div className="ds-swatches">
          {SEMANTIC.map((t) => (
            <div key={t} className="ds-swatch"><span className={`ds-chip ds-c-${t}`} /><code>--color-{t}</code></div>
          ))}
        </div>
        <h3 className="tb-eyebrow ds-sub">Categories: block fill with its ink, and the text-safe accent</h3>
        <div className="ds-cats">
          {liveCategories.map((c) => (
            <div key={c.id} className={`cat-${c.id} ds-cat`}>
              <span className="ds-cat-block">{c.name}</span>
              <span className="ds-cat-text">Aa {c.name}</span>
            </div>
          ))}
        </div>

        <h2 className="tb-display sm ds-h">Type</h2>
        <div className="tb-ruled">
          <p className="tb-display xl">Display XL</p>
          <p className="tb-display lg">Display L · tool titles</p>
          <p className="tb-display md">Display M · large blocks</p>
          <p className="tb-display sm">Display S · blocks, stats</p>
          <p>Body: Inter 15px/1.5. Every tool runs in your browser, and your files never leave your device.</p>
          <p className="mono">Mono: Geist Mono · ⌘K · {'{"ok": true}'}</p>
        </div>

        <h2 className="tb-display sm ds-h">Controls</h2>
        <div className="ds-grid">
          <div className="stack">
            <div className="row"><Button variant="primary">Download all</Button><Button>Clear</Button><Button variant="ghost">Cancel</Button><Button disabled>Disabled</Button></div>
            <Segmented value={mode} onChange={setMode} options={[{ value: 'format', label: 'Format' }, { value: 'minify', label: 'Minify' }]} />
            <div className="row">
              <div><label htmlFor="ds-name">File name</label><input id="ds-name" defaultValue="merged.pdf" /></div>
              <div><label htmlFor="ds-fmt">Format</label><select id="ds-fmt"><option>Keep original</option><option>WebP</option></select></div>
            </div>
            <div><label htmlFor="ds-q">Quality</label><input id="ds-q" type="range" defaultValue={80} /></div>
            <label className="check"><input type="checkbox" defaultChecked /> Keep metadata</label>
            <p className="error">Line 1, column 89: a comma before {'}'} isn’t allowed.</p>
            <p className="note">Processed on this device. Nothing is uploaded.</p>
          </div>
          <div className="stack">
            <Dropzone onFiles={() => {}}><b>Drop images, or click to choose</b></Dropzone>
            <div className="tb-stats">
              <div className="tb-stat ink"><span className="tb-eyebrow">Files</span><b>3</b></div>
              <div className="tb-stat"><span className="tb-eyebrow">After</span><b>2.4 MB</b></div>
              <div className="tb-stat cat cat-images"><span className="tb-eyebrow">Saved</span><b>−68%</b></div>
            </div>
            <table className="list"><thead><tr><th>File</th><th>Before</th><th>After</th></tr></thead>
              <tbody><tr><td>team-offsite.jpg</td><td>4.2 MB</td><td>1.1 MB</td></tr><tr><td>banner.webp</td><td>640 KB</td><td>410 KB</td></tr></tbody></table>
          </div>
        </div>

        <h2 className="tb-display sm ds-h">Category blocks</h2>
        <Bento href={catHref} />

        <h2 className="tb-display sm ds-h">Steps</h2>
        <div className="tb-steps">
          <p><b className="tb-num">01</b><b>Open a tool.</b> Nothing to install, no sign-up.</p>
          <p><b className="tb-num">02</b><b>Drop your file.</b> It’s read on your device.</p>
          <p><b className="tb-num">03</b><b>Save the result.</b> It keeps working offline.</p>
        </div>
      </main>
      <CommandPalette href={toolHref} popular={POPULAR} />
    </>
  );
}

function ToolPage({ slug }: { slug: string }) {
  const tool = toolBySlug.get(slug);
  if (!tool) return <main className="tb-container"><h1>Not found</h1><a href="/">Design system</a></main>;
  document.title = `${tool.name} · TinyBench.Tools`;
  const more = toolsIn(tool.category).filter((t) => t.slug !== slug).slice(0, 4);
  return (
    <div className="tb-shell">
      <SidePanel current={slug} open={tool.category} href={toolHref} catHref={catHref} />
      <div className="tb-main">
        <div className="ds-toolbar"><SchemeToggle /></div>
        <ToolBand tool={tool} categoryHref={catHref(tool.category)} />
        <div className={`tb-container ds-tool-grid cat-${tool.category}`}>
          <div className="tool-root"><Tool slug={slug} /></div>
          <aside className="tb-ruled">
            <div><h2 className="tb-eyebrow">How it works</h2><ol>{tool.howTo?.map((s) => <li key={s}>{s}</li>)}</ol></div>
            <div><h2 className="tb-eyebrow">Privacy</h2><p>Runs in your browser. Your data is never uploaded, and this page works offline.</p></div>
            <div><h2 className="tb-eyebrow">More {toolsIn(tool.category).length > 1 ? 'like this' : ''}</h2>{more.map((t) => <a key={t.slug} className="tb-arrow-link" href={toolHref(t.slug)}>{t.name}</a>)}</div>
          </aside>
        </div>
      </div>
      <CommandPalette href={toolHref} popular={POPULAR} />
    </div>
  );
}

const m = location.pathname.match(/^\/tools\/([^/]+)\/?$/);
createRoot(document.getElementById('app')!).render(m ? <ToolPage slug={m[1]} /> : <Reference />);
