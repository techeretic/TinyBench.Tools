import { useEffect, useMemo, useState } from 'react';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { CopyButton, downloadBlob, Segmented, tu } from '../../components/ui';
import { Button, Fixed, Note, Row, Stack } from '../../components/ds';
import { blockRemote } from '../../lib/remote-content';
import { countWords } from '../../lib/words';
import { toolsConfig } from '../../config';
import { messages } from '../../i18n';
import en from '../../i18n/en/markdown-editor';

const t = messages('markdown-editor', en);

const KEY = 'pa:markdown-draft';
const CODE = '```js\nconst greet = (name) => `Hello, ${name}!`;\n```';
const SAMPLE = en.sample.replace('{code}', () => CODE);

type View = 'split' | 'write' | 'preview';

export default function MarkdownEditor() {
  const [md, setMd] = useState(() => {
    let draft: string | null = null;
    try { draft = localStorage.getItem(KEY); } catch { /* blocked */ }
    // The English sample may have been kept as a draft on an earlier visit, by a page in English.
    return draft === null || draft === SAMPLE ? t('sample', { code: CODE }) : draft;
  });
  const [view, setView] = useState<View>('split');

  useEffect(() => {
    // The sample isn't kept, so it is in the page's language on every page.
    const timer = setTimeout(() => { try { if (md === t('sample', { code: CODE })) localStorage.removeItem(KEY); else localStorage.setItem(KEY, md); } catch { /* storage full or blocked */ } }, 300);
    return () => clearTimeout(timer);
  }, [md]);

  // Code blocks scroll sideways, so they take keyboard focus (tabindex) to be scrollable without a mouse.
  const html = useMemo(() => DOMPurify.sanitize(marked.parse(md, { gfm: true, breaks: false, async: false }) as string).replace(/<pre>/g, '<pre tabindex="0">').replace(/<input ([^>]*type="checkbox")/g, `<input aria-label="${t('task')}" $1`), [md]);
  // The preview contacts no other site until asked to. What is copied or downloaded keeps its images.
  const [allowed, setAllowed] = useState<ReadonlySet<string>>(new Set());
  const preview = useMemo(() => blockRemote(html, allowed), [html, allowed]);
  const words = countWords(md);
  const title = (/^#\s+(.+)$/m.exec(md)?.[1] ?? t('untitled')).trim();
  const fileBase = title.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || t('untitled');

  const doc = `<!DOCTYPE html>\n<html lang="${toolsConfig().language}">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${title.replace(/</g, '&lt;')}</title>\n<style>body{font:16px/1.6 system-ui,sans-serif;max-width:720px;margin:2rem auto;padding:0 1rem;color:#222}pre{background:#f4f4f5;padding:1rem;border-radius:8px;overflow:auto}code{font-family:ui-monospace,monospace}table{border-collapse:collapse}td,th{border:1px solid #ddd;padding:.4rem .6rem}blockquote{border-left:4px solid #ddd;margin:0;padding-left:1rem;color:#555}img{max-width:100%}</style>\n</head>\n<body>\n${html}\n</body>\n</html>\n`;

  return (
    <Stack>
      <Row align="center">
        <Segmented<View> value={view} onChange={setView} options={[{ value: 'split', label: t('split') }, { value: 'write', label: t('write') }, { value: 'preview', label: t('preview') }]} />
        <span className="muted small shrink">{t('words', { n: words })}</span>
        <span className="shrink u-ml-auto-d-flex-gap-6-wrap-wrap">
          <CopyButton text={html} label={t('copyHtml')} />
          <Button onClick={() => downloadBlob(new Blob([md], { type: 'text/markdown' }), `${fileBase}.md`)}>.md</Button>
          <Button onClick={() => downloadBlob(new Blob([doc], { type: 'text/html' }), `${fileBase}.html`)}>{'.html' /* text-ok: a file ending */}</Button>
          <Button variant="ghost" onClick={() => { if (confirm(t('confirmClear'))) setMd(''); }}>{tu('clear')}</Button>
        </span>
      </Row>
      {view !== 'write' && preview.blocked.length > 0 && (
        <Row align="center" data-testid="md-blocked">
          <Note>{t('blocked')}</Note>
          <Fixed><Button onClick={() => setAllowed(new Set([...allowed, ...preview.blocked]))}>{t('loadImages')}</Button></Fixed>
        </Row>
      )}
      <div className={view === 'split' ? 'grid-2' : ''}>
        {view !== 'preview' && (
          <textarea className="u-minh-480-h-100pc" value={md} onChange={(e) => setMd(e.target.value)} spellCheck={false}
            aria-label="Markdown" // text-ok: a format's name
            placeholder={t('placeholder')} />
        )}
        {view !== 'write' && (
          <div className="panel prose md-preview u-minh-480-of-auto" dangerouslySetInnerHTML={{ __html: preview.html || `<p class="muted">${t('empty')}</p>` }} />
        )}
      </div>
    </Stack>
  );
}
