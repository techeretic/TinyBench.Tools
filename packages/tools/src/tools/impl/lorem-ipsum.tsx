import { stripTags } from '../../lib/strip-tags';
import { useMemo, useState } from 'react';
import { CopyButton, Segmented } from '../../components/ui';
import { Button, Checkbox, Fixed, Row, Stack } from '../../components/ds';
import { messages } from '../../i18n';
import en from '../../i18n/en/lorem-ipsum';

const t = messages('lorem-ipsum', en);

const WORDS = 'lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua enim ad minim veniam quis nostrud exercitation ullamco laboris nisi aliquip ex ea commodo consequat duis aute irure in reprehenderit voluptate velit esse cillum fugiat nulla pariatur excepteur sint occaecat cupidatat non proident sunt culpa qui officia deserunt mollit anim id est laborum curabitur pretium tincidunt lacus nulla gravida orci a odio nullam varius turpis et commodo pharetra est eros bibendum elit nec luctus magna felis sollicitudin mauris integer in mauris eu nibh euismod gravida duis ac tellus et risus vulputate vehicula donec lobortis risus a elit etiam tempor ut ullamcorper ligula eu tempor congue eros est euismod turpis id tincidunt sapien risus a quam maecenas fermentum consequat mi donec fermentum pellentesque malesuada nulla a mi duis sapien sem aliquet nec commodo eget consequat quis neque aliquam faucibus elit ut dictum aliquet felis nisl adipiscing sapien sed malesuada diam lacus eget erat cras mollis scelerisque nunc nullam arcu aliquam consequat curabitur augue lorem dapibus quis laoreet et pretium ac nisi aenean magna nisl mollis quis molestie eu feugiat in orci in hac habitasse platea dictumst'.split(' ');
const CLASSIC = 'Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.';

type Unit = 'paragraphs' | 'sentences' | 'words';

/** Small seeded PRNG so “Regenerate” gives new text but the same seed gives the same text. */
function rng(seed: number) { let s = seed % 2147483647 || 1; return () => (s = (s * 16807) % 2147483647) / 2147483647; }

function makeSentence(r: () => number) {
  const n = 6 + Math.floor(r() * 11);
  const w = Array.from({ length: n }, () => WORDS[Math.floor(r() * WORDS.length)]);
  if (n > 9 && r() < 0.5) w[3 + Math.floor(r() * (n - 6))] += ',';
  const s = w.join(' ');
  return s[0].toUpperCase() + s.slice(1) + (r() < 0.08 ? '?' : '.');
}

export default function LoremIpsum() {
  const [unit, setUnit] = useState<Unit>('paragraphs');
  const [count, setCount] = useState(3);
  const [classic, setClassic] = useState(true);
  const [html, setHtml] = useState(false);
  const [seed, setSeed] = useState(7);

  const text = useMemo(() => {
    const r = rng(seed);
    const n = Math.max(1, Math.min(count, unit === 'words' ? 5000 : 200));
    if (unit === 'words') {
      const w = Array.from({ length: n }, (_, i) => (classic && i < 8 ? CLASSIC.replace(/[,.]/g, '').split(' ')[i] : WORDS[Math.floor(r() * WORDS.length)]));
      const s = w.join(' ');
      return html ? `<p>${s}</p>` : s;
    }
    if (unit === 'sentences') {
      const s = Array.from({ length: n }, (_, i) => (classic && i === 0 ? CLASSIC : makeSentence(r))).join(' ');
      return html ? `<p>${s}</p>` : s;
    }
    const paras = Array.from({ length: n }, (_, i) => {
      const k = 3 + Math.floor(r() * 4);
      return Array.from({ length: k }, (_, j) => (classic && i === 0 && j === 0 ? CLASSIC : makeSentence(r))).join(' ');
    });
    return html ? paras.map((p) => `<p>${p}</p>`).join('\n\n') : paras.join('\n\n');
  }, [unit, count, classic, html, seed]);

  const words = stripTags(text).split(/\s+/).filter(Boolean).length;

  return (
    <Stack>
      <Row>
        <Fixed width={110}><label htmlFor="li-n">{t('howMany')}</label><input id="li-n" type="number" min={1} max={unit === 'words' ? 5000 : 200} value={count} onChange={(e) => setCount(Number(e.target.value) || 1)} /></Fixed>
        <Segmented<Unit> value={unit} onChange={(u) => { setUnit(u); setCount(u === 'words' ? 50 : u === 'sentences' ? 5 : 3); }} options={[{ value: 'paragraphs', label: t('paragraphs') }, { value: 'sentences', label: t('sentences') }, { value: 'words', label: t('words') }]} />
        <Checkbox atInput label={t('classic')} checked={classic} onChange={(e) => setClassic(e.target.checked)} />
        <Checkbox atInput label={t('wrap')} checked={html} onChange={(e) => setHtml(e.target.checked)} />
      </Row>
      <Row align="center">
        <span className="muted small shrink">{t('wordCount', { n: words })} · {t('characterCount', { n: text.length })}</span>
        <span className="shrink push inline-group">
          <Button onClick={() => setSeed(Math.floor(Math.random() * 1e9))}>↻ {t('regenerate')}</Button>
          <CopyButton text={text} />
        </span>
      </Row>
      <textarea readOnly value={text} aria-label={t('text')} style={{ minHeight: 320, fontFamily: html ? 'var(--font-mono)' : 'var(--font-sans)', fontSize: '0.95rem' }} />
    </Stack>
  );
}
