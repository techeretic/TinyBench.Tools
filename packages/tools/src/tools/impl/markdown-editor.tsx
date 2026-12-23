import { useEffect, useMemo, useState } from 'react';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { CopyButton, downloadBlob, Segmented } from '../../components/ui';
import { Button, Fixed, Note, Row, Stack } from '../../components/ds';
import { blockRemote } from '../../lib/remote-content';
import { number } from '../../i18n';

const KEY = 'pa:markdown-draft';
const SAMPLE = `# Hello, Markdown

Write on the left, see it rendered on the right. Your draft is **saved in this browser** and never uploaded.

## Lists

- Bullet points
- [x] Task lists
- [ ] …and unchecked ones

1. Numbered
2. Lists

## Code

\`\`\`js
const greet = (name) => \`Hello, \${name}!\`;
\`\`\`

## Tables

| Tool | Runs where |
| --- | --- |
| This editor | Your browser |

> Blockquotes, *emphasis*, ~~strikethrough~~, and [links](https://example.com) all work.
`;

type View = 'split' | 'write' | 'preview';

export default function MarkdownEditor() {
  const [md, setMd] = useState(() => {
    try { return localStorage.getItem(KEY) ?? SAMPLE; } catch { return SAMPLE; }
  });
  const [view, setView] = useState<View>('split');

  useEffect(() => {
    const t = setTimeout(() => { try { localStorage.setItem(KEY, md); } catch { /* storage full or blocked */ } }, 300);
    return () => clearTimeout(t);
  }, [md]);

  // Code blocks scroll sideways, so they take keyboard focus (tabindex) to be scrollable without a mouse.
  const html = useMemo(() => DOMPurify.sanitize(marked.parse(md, { gfm: true, breaks: false, async: false }) as string).replace(/<pre>/g, '<pre tabindex="0">').replace(/<input ([^>]*type="checkbox")/g, '<input aria-label="Task" $1'), [md]);
  // The preview contacts no other site until asked to. What is copied or downloaded keeps its images.
  const [allowed, setAllowed] = useState<ReadonlySet<string>>(new Set());
  const preview = useMemo(() => blockRemote(html, allowed), [html, allowed]);
  const words = md.trim() ? md.trim().split(/\s+/).length : 0;
  const title = (/^#\s+(.+)$/m.exec(md)?.[1] ?? 'document').trim();
  const fileBase = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'document';

  const doc = `<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${title.replace(/</g, '&lt;')}</title>\n<style>body{font:16px/1.6 system-ui,sans-serif;max-width:720px;margin:2rem auto;padding:0 1rem;color:#222}pre{background:#f4f4f5;padding:1rem;border-radius:8px;overflow:auto}code{font-family:ui-monospace,monospace}table{border-collapse:collapse}td,th{border:1px solid #ddd;padding:.4rem .6rem}blockquote{border-left:4px solid #ddd;margin:0;padding-left:1rem;color:#555}img{max-width:100%}</style>\n</head>\n<body>\n${html}\n</body>\n</html>\n`;

  return (
    <Stack>
      <Row align="center">
        <Segmented<View> value={view} onChange={setView} options={[{ value: 'split', label: 'Split' }, { value: 'write', label: 'Write' }, { value: 'preview', label: 'Preview' }]} />
        <span className="muted small shrink">{number(words)} words · saved locally</span>
        <span className="shrink u-ml-auto-d-flex-gap-6-wrap-wrap">
          <CopyButton text={html} label="Copy HTML" />
          <Button onClick={() => downloadBlob(new Blob([md], { type: 'text/markdown' }), `${fileBase}.md`)}>.md</Button>
          <Button onClick={() => downloadBlob(new Blob([doc], { type: 'text/html' }), `${fileBase}.html`)}>.html</Button>
          <Button variant="ghost" onClick={() => { if (confirm('Clear the editor? This deletes your saved draft.')) setMd(''); }}>Clear</Button>
        </span>
      </Row>
      {view !== 'write' && preview.blocked.length > 0 && (
        <Row align="center" data-testid="md-blocked">
          <Note>Images from other sites aren’t loaded, because that tells those sites you are viewing this text. They are shown as links.</Note>
          <Fixed><Button onClick={() => setAllowed(new Set([...allowed, ...preview.blocked]))}>Load images</Button></Fixed>
        </Row>
      )}
      <div className={view === 'split' ? 'grid-2' : ''}>
        {view !== 'preview' && (
          <textarea className="u-minh-480-h-100pc" value={md} onChange={(e) => setMd(e.target.value)} spellCheck={false} aria-label="Markdown" placeholder="Write Markdown here…" />
        )}
        {view !== 'write' && (
          <div className="panel prose md-preview u-minh-480-of-auto" dangerouslySetInnerHTML={{ __html: preview.html || '<p class="muted">Nothing to preview yet.</p>' }} />
        )}
      </div>
    </Stack>
  );
}
