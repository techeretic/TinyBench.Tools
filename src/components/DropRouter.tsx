import { useRef, useState } from 'react';
import { toolBySlug, type ToolMeta } from '@pshetye/tools';
import { toolHref } from '../../design-system/components/links';

// Which tools take which kind of file, most likely first.
const ROUTES: { test: (f: File) => boolean; label: string; slugs: string[] }[] = [
  { test: (f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name), label: 'PDF', slugs: ['merge-pdf', 'compress-pdf', 'split-pdf', 'organize-pdf', 'rotate-pdf', 'pdf-to-images', 'pdf-to-text', 'pdf-page-numbers', 'watermark-pdf', 'pdf-metadata', 'sign-pdf', 'protect-pdf', 'unlock-pdf'] },
  { test: (f) => f.type === 'image/svg+xml' || /\.svg$/i.test(f.name), label: 'SVG', slugs: ['svg-optimizer', 'image-converter', 'favicon-generator', 'base64'] },
  { test: (f) => f.type.startsWith('image/'), label: 'image', slugs: ['image-compressor', 'image-converter', 'image-resizer', 'image-cropper', 'remove-image-metadata', 'images-to-pdf', 'favicon-generator'] },
  { test: (f) => f.type.startsWith('video/') || /\.(mp4|webm|mov|m4v|mkv)$/i.test(f.name), label: 'video', slugs: ['video-to-gif', 'audio-trimmer'] },
  { test: (f) => f.type.startsWith('audio/') || /\.(mp3|wav|ogg|oga|opus|m4a|aac|flac)$/i.test(f.name), label: 'audio', slugs: ['audio-trimmer', 'hash-generator'] },
  { test: (f) => /\.(csv|tsv)$/i.test(f.name) || /^text\/(csv|tab-separated-values)$/.test(f.type), label: 'CSV', slugs: ['csv-viewer', 'text-cleaner', 'diff-checker'] },
  { test: (f) => /json$/i.test(f.type) || /\.json$/i.test(f.name), label: 'JSON', slugs: ['json-formatter', 'json-to-typescript', 'yaml-json', 'csv-viewer'] },
  { test: (f) => /\.ya?ml$/i.test(f.name), label: 'YAML', slugs: ['yaml-json'] },
  { test: (f) => /\.sql$/i.test(f.name), label: 'SQL', slugs: ['sql-formatter'] },
  { test: (f) => /\.(md|markdown)$/i.test(f.name), label: 'Markdown', slugs: ['markdown-editor', 'word-counter'] },
  { test: (f) => f.type.startsWith('text/') || /\.(txt|log)$/i.test(f.name), label: 'text', slugs: ['word-counter', 'text-cleaner', 'case-converter', 'diff-checker', 'hash-generator'] },
  { test: () => true, label: 'file', slugs: ['hash-generator', 'encrypt-decrypt', 'base64'] },
];

/** "Drop a file": suggests the tools that take it. The file itself is never read or sent anywhere. */
export default function DropRouter() {
  const [over, setOver] = useState(false);
  const [hit, setHit] = useState<{ name: string; label: string; items: ToolMeta[] } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const route = (f?: File) => {
    if (!f) return;
    const r = ROUTES.find((x) => x.test(f))!;
    setHit({ name: f.name, label: r.label, items: r.slugs.map((s) => toolBySlug.get(s)).filter((t): t is ToolMeta => !!t) });
  };
  return (
    <div className="tb-drop" data-over={over || undefined}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); route(e.dataTransfer.files[0]); }}>
      {!hit ? (
        <button type="button" className="tb-drop-btn" onClick={() => input.current?.click()}>
          <b>Drop a file here</b>
          <span>A PDF, an image, JSON, a CSV… We'll show the tools that open it. The file stays on your device.</span>
        </button>
      ) : (
        <div className="tb-drop-hit" aria-live="polite">
          <p><b>{hit.name}</b> is a{/^[aeiou]/i.test(hit.label) ? 'n' : ''} {hit.label}. Open it with:</p>
          <div className="tb-drop-list">
            {hit.items.map((t) => <a key={t.slug} className={`tb-drop-tool cat-${t.category}`} href={toolHref(t.slug)}><span className="tb-swatch" aria-hidden="true" />{t.name}</a>)}
          </div>
          <button type="button" className="btn ghost" onClick={() => setHit(null)}>Try another file</button>
        </div>
      )}
      <input ref={input} type="file" hidden onChange={(e) => route(e.target.files?.[0])} />
    </div>
  );
}
