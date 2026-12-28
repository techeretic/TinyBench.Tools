import { useMemo, useState } from 'react';
import { CopyButton, Segmented } from '../../components/ui';
import { Checkbox, Grid2, Note, Panel, Row, Stack } from '../../components/ds';
import { messages } from '../../i18n';
import en from '../../i18n/en/slug-generator';

const t = messages('slug-generator', en);

const SPECIAL: Record<string, string> = { ß: 'ss', æ: 'ae', Æ: 'AE', ø: 'o', Ø: 'O', œ: 'oe', Œ: 'OE', đ: 'd', Đ: 'D', ł: 'l', Ł: 'L', þ: 'th', ð: 'd' };
const SIGNS = { '&': 'and', '@': 'at' } as const;
/** % and + stand for a word that "Drop small words" must keep: "por ciento" would lose "por" and become "ciento". */
const KEPT = { '%': '\uE000', '+': '\uE001' } as const;

const plain = (s: string) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').normalize('NFC');

function slugify(s: string, sep: string, lower: boolean, stop: boolean, max: number) {
  let x = plain(s.replace(/[\uE000\uE001]/g, '').replace(/[&@]/g, (c) => ` ${t(SIGNS[c as keyof typeof SIGNS])} `).replace(/[%+]/g, (c) => ` ${KEPT[c as keyof typeof KEPT]} `).replace(/[ßæÆøØœŒđĐłŁþð]/g, (c) => SPECIAL[c]));
  x = x.replace(/['’]/g, '');
  let words = x.replace(/[\u200c\u200d]/g, '').split(/[^\p{L}\p{M}\p{N}\uE000\uE001]+/u).filter(Boolean);
  if (stop && words.length > 2) { const small = new Set(plain(t('smallWords')).split(' ')); const kept = words.filter((w) => !small.has(w.toLowerCase())); if (kept.length) words = kept; }
  const split = (m: string) => plain(m).split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);
  words = words.flatMap((w) => (w === KEPT['%'] ? split(t('percent')) : w === KEPT['+'] ? split(t('plus')) : [w]));
  let out = words.join(sep);
  if (lower) out = out.toLowerCase();
  if (max > 0 && out.length > max) {
    out = out.slice(0, max);
    const cut = out.lastIndexOf(sep);
    if (cut > max * 0.5) out = out.slice(0, cut);
  }
  return out;
}

export default function SlugGenerator() {
  const [input, setInput] = useState(() => t('sample'));
  const [sep, setSep] = useState<'-' | '_' | '.'>('-');
  const [lower, setLower] = useState(true);
  const [stop, setStop] = useState(false);
  const [max, setMax] = useState(0);
  const slugs = useMemo(() => input.split('\n').map((l) => (l.trim() ? slugify(l, sep, lower, stop, max) : '')), [input, sep, lower, stop, max]);
  const out = slugs.join('\n');

  return (
    <Stack>
      <Row align="center">
        <Segmented value={sep} onChange={setSep} options={[{ value: '-', label: 'kebab-case' }, { value: '_', label: 'snake_case' }, { value: '.', label: 'dot.case' }]} />
        <Checkbox label={t('lowercase')} checked={lower} onChange={(e) => setLower(e.target.checked)} />
        <Checkbox label={t('dropSmall')} checked={stop} onChange={(e) => setStop(e.target.checked)} />
        <label className="check shrink">{t('maxLength')} <input className="u-w-70" type="number" min={0} max={200} value={max} onChange={(e) => setMax(Number(e.target.value) || 0)} aria-label={t('maxLengthLabel')} /></label>
        <span className="shrink push"><CopyButton text={out} label={t('copyAll')} /></span>
      </Row>
      <Grid2>
        <div><label htmlFor="sl-in">{t('input')}</label><textarea className="u-minh-240-ff-font-sans" id="sl-in" value={input} onChange={(e) => setInput(e.target.value)} /></div>
        <div>
          <label>{t('output')}</label>
          <Panel className="u-minh-240-p-0_4rem">
            <table className="list"><tbody>
              {slugs.map((s, i) => s && <tr key={i}><td className="mono break">{s}</td><td className="u-w-90"><CopyButton text={s} className="btn ghost" /></td></tr>)}
            </tbody></table>
          </Panel>
        </div>
      </Grid2>
      <Note>{t('note')}</Note>
    </Stack>
  );
}
