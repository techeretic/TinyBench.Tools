import { useMemo, type MouseEvent } from 'react';
import { Marked } from 'marked';
import DOMPurify from 'dompurify';
import hljs from 'highlight.js/lib/core';
import bash from 'highlight.js/lib/languages/bash';
import c from 'highlight.js/lib/languages/c';
import cpp from 'highlight.js/lib/languages/cpp';
import css from 'highlight.js/lib/languages/css';
import go from 'highlight.js/lib/languages/go';
import java from 'highlight.js/lib/languages/java';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import markdown from 'highlight.js/lib/languages/markdown';
import python from 'highlight.js/lib/languages/python';
import rust from 'highlight.js/lib/languages/rust';
import sql from 'highlight.js/lib/languages/sql';
import typescript from 'highlight.js/lib/languages/typescript';
import xml from 'highlight.js/lib/languages/xml';
import yaml from 'highlight.js/lib/languages/yaml';
import { blockRemote } from '../lib/remote-content';
import { tu } from './ui';
import { messages } from '../i18n';
import en from '../i18n/en/data-view';

const t = messages('data-view', en);

for (const [n, l] of Object.entries({ bash, c, cpp, css, go, java, javascript, json, markdown, python, rust, sql, typescript, xml, yaml })) hljs.registerLanguage(n, l);
hljs.registerAliases(['sh', 'shell', 'zsh'], { languageName: 'bash' });
hljs.registerAliases(['js', 'jsx', 'mjs'], { languageName: 'javascript' });
hljs.registerAliases(['ts', 'tsx'], { languageName: 'typescript' });
hljs.registerAliases(['html', 'svg'], { languageName: 'xml' });
hljs.registerAliases(['py'], { languageName: 'python' });
hljs.registerAliases(['yml'], { languageName: 'yaml' });
hljs.registerAliases(['md'], { languageName: 'markdown' });
hljs.registerAliases(['rs'], { languageName: 'rust' });

const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]!);

const md = new Marked({
  gfm: true,
  breaks: false,
  renderer: {
    code({ text, lang }) {
      const l = (lang ?? '').trim().split(/\s/)[0].toLowerCase();
      const body = l && hljs.getLanguage(l) ? hljs.highlight(text, { language: l, ignoreIllegals: true }).value : esc(text);
      return `<div class="md-code"><div class="md-code-bar"><span>${esc(l || t('plainCode'))}</span><button type="button" class="btn ghost compact md-copy" aria-label="${esc(t('copyCode'))}">${esc(tu('copy'))}</button></div><pre tabindex="0"><code class="hljs">${body}</code></pre></div>`;
    },
  },
});

/**
 * Images from other sites become links: a model can be talked into putting private text in an
 * image's address. Forms, fields and styles are taken out, so a reply can't pass for part of the page.
 */
export const renderMarkdown = (text: string) => blockRemote(DOMPurify.sanitize(md.parse(text, { async: false }) as string, { ADD_ATTR: ['target'] }), new Set(), true).html;

/** Markdown from a model: sanitized, code highlighted, each block with a copy button. */
export default function ChatMarkdown({ text }: { text: string }) {
  const html = useMemo(() => renderMarkdown(text), [text]);
  const onClick = (e: MouseEvent<HTMLDivElement>) => {
    const b = (e.target as HTMLElement).closest('.md-copy') as HTMLButtonElement | null;
    if (!b) {
      const a = (e.target as HTMLElement).closest('a');
      if (a) a.target = '_blank', a.rel = 'noopener noreferrer';
      return;
    }
    const code = b.closest('.md-code')?.querySelector('code')?.textContent ?? '';
    navigator.clipboard?.writeText(code).then(() => { b.textContent = tu('copied'); setTimeout(() => (b.textContent = tu('copy')), 1500); }, () => {});
  };
  // eslint-disable-next-line react/no-danger
  return <div className="md-body" onClick={onClick} dangerouslySetInnerHTML={{ __html: html }} />;
}
