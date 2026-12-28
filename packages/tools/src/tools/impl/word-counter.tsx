import { useMemo, useState } from 'react';
import { Panel, Stack } from '../../components/ds';
import { messages, number } from '../../i18n';
import en from '../../i18n/en/word-counter';
import { wordsOf } from '../../lib/words';

const t = messages('word-counter', en);

const fmtMin = (m: number) => (m < 1 ? t('seconds', { n: Math.max(1, Math.round(m * 60)) }) : t('minutes', { n: Math.round(m) }));

/** In Chinese and Korean, two characters are already a word like "menu" or "weather". */
const SHORT_WORDS = /[\p{Script=Han}\p{Script=Hangul}]/u;

export default function WordCounter() {
  const [text, setText] = useState('');
  const s = useMemo(() => {
    const trimmed = text.trim();
    const words = wordsOf(trimmed);
    const freq = new Map<string, number>();
    for (const w of words) {
      const k = w.toLowerCase();
      if (k.length > (SHORT_WORDS.test(k) ? 1 : 3)) freq.set(k, (freq.get(k) ?? 0) + 1);
    }
    return {
      words: words.length,
      chars: [...text].length,
      charsNoSpace: [...text.replace(/\s/g, '')].length,
      sentences: trimmed ? (trimmed.match(/[^.!?…。！？।॥]+[.!?…。！？।॥]+|[^.!?…。！？।॥]+$/g) ?? []).length : 0,
      paragraphs: trimmed ? trimmed.split(/\n\s*\n/).filter((p) => p.trim()).length : 0,
      lines: text ? text.split('\n').length : 0,
      reading: words.length / 238,
      speaking: words.length / 140,
      top: [...freq].sort((a, b) => b[1] - a[1]).slice(0, 8),
    };
  }, [text]);

  return (
    <Stack>
      <div className="stat-grid">
        <div className="stat"><b>{number(s.words)}</b><span>{t('words')}</span></div>
        <div className="stat"><b>{number(s.chars)}</b><span>{t('characters')}</span></div>
        <div className="stat"><b>{number(s.charsNoSpace)}</b><span>{t('noSpaces')}</span></div>
        <div className="stat"><b>{number(s.sentences)}</b><span>{t('sentences')}</span></div>
        <div className="stat"><b>{number(s.paragraphs)}</b><span>{t('paragraphs')}</span></div>
        <div className="stat"><b>{s.words ? fmtMin(s.reading) : '—'}</b><span>{t('reading')}</span></div>
        <div className="stat"><b>{s.words ? fmtMin(s.speaking) : '—'}</b><span>{t('speaking')}</span></div>
      </div>
      <textarea className="u-minh-320-ff-font-sans-fs-1rem" value={text} onChange={(e) => setText(e.target.value)} placeholder={t('placeholder')} />
      {s.top.length > 0 && (
        <Panel>
          <label>{t('top')}</label>
          <div className="chips flush">{s.top.map(([w, n]) => <span key={w} className="chip break u-p-4px-10px">{w} · {number(n)}</span>)}</div>
        </Panel>
      )}
    </Stack>
  );
}
