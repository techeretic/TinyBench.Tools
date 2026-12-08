import { useMemo, useState } from 'react';
import { Panel, Stack } from '../../components/ds';

const fmtMin = (m: number) => (m < 1 ? `${Math.max(1, Math.round(m * 60))} sec` : `${Math.round(m)} min`);

export default function WordCounter() {
  const [text, setText] = useState('');
  const s = useMemo(() => {
    const trimmed = text.trim();
    const words = trimmed ? (trimmed.match(/[\p{L}\p{N}'’-]+/gu) ?? []) : [];
    const freq = new Map<string, number>();
    for (const w of words) {
      const k = w.toLowerCase();
      if (k.length > 3) freq.set(k, (freq.get(k) ?? 0) + 1);
    }
    return {
      words: words.length,
      chars: [...text].length,
      charsNoSpace: [...text.replace(/\s/g, '')].length,
      sentences: trimmed ? (trimmed.match(/[^.!?…]+[.!?…]+|[^.!?…]+$/g) ?? []).length : 0,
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
        <div className="stat"><b>{s.words.toLocaleString()}</b><span>Words</span></div>
        <div className="stat"><b>{s.chars.toLocaleString()}</b><span>Characters</span></div>
        <div className="stat"><b>{s.charsNoSpace.toLocaleString()}</b><span>Without spaces</span></div>
        <div className="stat"><b>{s.sentences}</b><span>Sentences</span></div>
        <div className="stat"><b>{s.paragraphs}</b><span>Paragraphs</span></div>
        <div className="stat"><b>{s.words ? fmtMin(s.reading) : '—'}</b><span>Reading time</span></div>
        <div className="stat"><b>{s.words ? fmtMin(s.speaking) : '—'}</b><span>Speaking time</span></div>
      </div>
      <textarea className="u-minh-320-ff-font-sans-fs-1rem" value={text} onChange={(e) => setText(e.target.value)} placeholder="Start typing or paste your text…" />
      {s.top.length > 0 && (
        <Panel>
          <label>Most used words (4+ letters)</label>
          <div className="chips flush">{s.top.map(([w, n]) => <span key={w} className="chip u-p-4px-10px">{w} · {n}</span>)}</div>
        </Panel>
      )}
    </Stack>
  );
}
