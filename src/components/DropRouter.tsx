import { useEffect, useRef, useState } from 'react';
import { toolBySlug, type ToolMeta } from '@pshetye/tools';
import { clearKeptFiles, handOffTo, keepFiles, keptFiles } from '@pshetye/tools/lib/handoff';
import { kindOf } from '@pshetye/tools/lib/photo-kind';
import { toolHref } from '../../design-system/components/links';

// Which tools take which kind of file, most likely first.
const ROUTES: { test: (f: File) => boolean; label: string; slugs: string[] }[] = [
  { test: (f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name), label: 'PDF', slugs: ['merge-pdf', 'compress-pdf', 'split-pdf', 'organize-pdf', 'rotate-pdf', 'pdf-to-images', 'pdf-to-text', 'pdf-page-numbers', 'watermark-pdf', 'pdf-metadata', 'sign-pdf', 'protect-pdf', 'unlock-pdf'] },
  { test: (f) => f.type === 'image/svg+xml' || /\.svg$/i.test(f.name), label: 'SVG', slugs: ['svg-optimizer', 'image-converter', 'favicon-generator', 'base64'] },
  { test: (f) => /\.(xml|xsd|xsl|xslt|rss|atom|gpx|kml|plist|xhtml)$/i.test(f.name) || /^(application|text)\/([\w.+-]+\+)?xml$/.test(f.type), label: 'XML', slugs: ['xml-formatter', 'diff-checker', 'hash-generator'] },
  { test: (f) => kindOf(f) !== 'other', label: 'phone or camera photo', slugs: ['heic-raw-converter'] },
  { test: (f) => f.type.startsWith('image/'), label: 'image', slugs: ['image-compressor', 'image-converter', 'image-resizer', 'image-cropper', 'remove-image-metadata', 'images-to-pdf', 'favicon-generator'] },
  { test: (f) => f.type.startsWith('video/') || /\.(mp4|webm|mov|m4v|mkv)$/i.test(f.name), label: 'video', slugs: ['video-to-gif', 'audio-trimmer'] },
  { test: (f) => f.type.startsWith('audio/') || /\.(mp3|wav|ogg|oga|opus|m4a|aac|flac)$/i.test(f.name), label: 'audio', slugs: ['audio-trimmer', 'hash-generator'] },
  { test: (f) => /\.(csv|tsv)$/i.test(f.name) || /^text\/(csv|tab-separated-values)$/.test(f.type), label: 'CSV', slugs: ['csv-viewer', 'text-cleaner', 'diff-checker'] },
  { test: (f) => /json$/i.test(f.type) || /\.json$/i.test(f.name), label: 'JSON', slugs: ['json-formatter', 'json-to-typescript', 'yaml-json', 'csv-viewer'] },
  { test: (f) => /\.ya?ml$/i.test(f.name), label: 'YAML', slugs: ['yaml-json'] },
  { test: (f) => /\.sql$/i.test(f.name), label: 'SQL', slugs: ['sql-formatter'] },
  { test: (f) => /\.(md|markdown)$/i.test(f.name), label: 'Markdown', slugs: ['markdown-editor', 'word-counter'] },
  { test: (f) => f.type.startsWith('text/') || /\.(txt|log)$/i.test(f.name), label: 'text', slugs: ['word-counter', 'text-cleaner', 'case-converter', 'diff-checker', 'hash-generator'] },
  { test: () => true, label: 'file', slugs: ['hash-generator', 'encrypt-decrypt'] },
];

/**
 * "Drop a file": suggests the tools that take it. The dropped files are kept in this browser for
 * 10 minutes (@pshetye/tools lib/handoff, IndexedDB, never uploaded): choosing a tool opens them
 * there, and coming back here within the 10 minutes offers them again for another tool. After
 * that they're deleted, and this says so.
 */
type Hit = { name: string; label: string; items: ToolMeta[]; files: File[]; expiresAt: number };

function describe(files: File[], expiresAt: number): Hit {
  const f = files[0];
  const r = ROUTES.find((x) => x.test(f))!;
  return { name: files.length > 1 ? `${files.length} files` : f.name, label: r.label, items: r.slugs.map((s) => toolBySlug.get(s)).filter((t): t is ToolMeta => !!t), files, expiresAt };
}

const left = (ms: number) => { const m = Math.ceil(ms / 60000); return m <= 1 ? 'less than a minute' : `${m} minutes`; };

export default function DropRouter() {
  const [over, setOver] = useState(false);
  const [hit, setHit] = useState<Hit | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const input = useRef<HTMLInputElement>(null);

  // Coming back within 10 minutes: offer the kept files again.
  useEffect(() => { keptFiles().then((k) => k && setHit(describe(k.files, k.expiresAt))); }, []);

  // Countdown, and deletion right on time while this page is open.
  useEffect(() => {
    if (!hit) return;
    const tick = setInterval(() => setNow(Date.now()), 15_000);
    const end = setTimeout(async () => {
      await clearKeptFiles();
      setHit(null);
      setNote(`10 minutes are up: ${hit.name} was removed from this browser. Drop it again to open it in a tool.`);
    }, Math.max(0, hit.expiresAt - Date.now()));
    return () => { clearInterval(tick); clearTimeout(end); };
  }, [hit]);

  const route = async (list?: FileList | null) => {
    const files = [...(list ?? [])];
    if (!files.length) return;
    setNote(null);
    try { await keepFiles(files); } catch { /* tools then open empty */ }
    // One clock reading: two could differ by a millisecond, and 10 minutes + 1 ms reads as 11.
    const t = Date.now();
    setNow(t);
    setHit(describe(files, t + 10 * 60 * 1000));
  };
  // Hand the kept files to the chosen tool, then go there. A new tab or window gets them too.
  const open = async (e: React.MouseEvent<HTMLAnchorElement>, slug: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) { void handOffTo(slug); return; }
    e.preventDefault();
    const href = e.currentTarget.href;
    await handOffTo(slug);
    location.href = href;
  };
  const forget = async (msg: string | null) => { await clearKeptFiles(); setHit(null); setNote(msg); };

  return (
    <div className="tb-drop" data-over={over || undefined}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); route(e.dataTransfer.files); }}>
      {!hit ? (
        <>
          <button type="button" className="tb-drop-btn" onClick={() => input.current?.click()}>
            <b>Drop a file here</b>
            <span>A PDF, an image, JSON, a CSV… Pick a tool and it opens there. The file stays on your device.</span>
          </button>
          {note && <p className="tb-drop-note" role="status">{note}</p>}
        </>
      ) : (
        <div className="tb-drop-hit" aria-live="polite">
          <p><b>{hit.name}</b> {hit.files.length > 1 ? `(${hit.label}s)` : `is a${/^[aeiou]/i.test(hit.label) ? 'n' : ''} ${hit.label}`}. Open {hit.files.length > 1 ? 'them' : 'it'} with:</p>
          <div className="tb-drop-list">
            {hit.items.map((t) => <a key={t.slug} className={`tb-drop-tool cat-${t.category}`} href={toolHref(t.slug)} onClick={(e) => open(e, t.slug)}><span className="tb-swatch" aria-hidden="true" />{t.name}</a>)}
          </div>
          <p className="tb-drop-note">Kept in this browser for {left(hit.expiresAt - now)}, so you can try more than one tool. Never uploaded.</p>
          <div className="row">
            <button type="button" className="btn ghost" onClick={() => forget(null)}>Try another file</button>
            <button type="button" className="btn ghost" onClick={() => forget(`${hit.name} was removed from this browser.`)}>Forget it now</button>
          </div>
        </div>
      )}
      <input ref={input} type="file" hidden multiple onChange={(e) => route(e.target.files)} />
    </div>
  );
}
