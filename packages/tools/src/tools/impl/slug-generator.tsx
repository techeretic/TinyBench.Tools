import { useMemo, useState } from 'react';
import { CopyButton, Segmented } from '../../components/ui';
import { Checkbox, Grid2, Note, Panel, Row, Stack } from '../../components/ds';

const STOP = new Set('a an and are as at be but by for from how in into is it of on or the this to was what when where who why with your'.split(' '));
const SPECIAL: Record<string, string> = { ß: 'ss', æ: 'ae', Æ: 'AE', ø: 'o', Ø: 'O', œ: 'oe', Œ: 'OE', đ: 'd', Đ: 'D', ł: 'l', Ł: 'L', þ: 'th', ð: 'd', '&': ' and ', '@': ' at ', '%': ' percent ', '+': ' plus ' };

function slugify(s: string, sep: string, lower: boolean, stop: boolean, max: number) {
  let t = s.replace(/[ßæÆøØœŒđĐłŁþð&@%+]/g, (c) => SPECIAL[c]).normalize('NFKD').replace(/[̀-ͯ]/g, '');
  t = t.replace(/['’]/g, '');
  let words = t.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  if (stop && words.length > 2) { const kept = words.filter((w) => !STOP.has(w.toLowerCase())); if (kept.length) words = kept; }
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
  const [input, setInput] = useState('10 Tips for Writing Better Café Menus — 2026 Edition!\nWhat’s new in Astro & React?\nÜber-fast PDFs: Merge, Split + Compress');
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
        <Checkbox label="Lowercase" checked={lower} onChange={(e) => setLower(e.target.checked)} />
        <Checkbox label="Drop small words (a, the, of…)" checked={stop} onChange={(e) => setStop(e.target.checked)} />
        <label className="check shrink">Max length <input className="u-w-70" type="number" min={0} max={200} value={max} onChange={(e) => setMax(Number(e.target.value) || 0)} aria-label="Maximum length, 0 for none" /></label>
        <span className="shrink push"><CopyButton text={out} label="Copy all" /></span>
      </Row>
      <Grid2>
        <div><label htmlFor="sl-in">Titles, one per line</label><textarea className="u-minh-240-ff-font-sans" id="sl-in" value={input} onChange={(e) => setInput(e.target.value)} /></div>
        <div>
          <label>Slugs</label>
          <Panel className="u-minh-240-p-0_4rem">
            <table className="list"><tbody>
              {slugs.map((s, i) => s && <tr key={i}><td className="mono break">{s}</td><td className="u-w-90"><CopyButton text={s} className="btn ghost" /></td></tr>)}
            </tbody></table>
          </Panel>
        </div>
      </Grid2>
      <Note>Accents are removed (café → cafe), &amp; becomes “and”, and letters from other scripts are kept.</Note>
    </Stack>
  );
}
