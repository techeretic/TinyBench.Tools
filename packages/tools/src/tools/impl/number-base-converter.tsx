import { useMemo, useState } from 'react';
import { CopyButton } from '../../components/ui';
import { Checkbox, ErrorText, Field, Fixed, Note, NumberInput, Panel, Row, Stack, Stat, StatGrid } from '../../components/ds';
import { messages, number } from '../../i18n';
import { formatInBase, fromBits, group, parseInBase, range, toBits, type Width } from '../../lib/radix';
import en from '../../i18n/en/number-base-converter';

const t = messages('number-base-converter', en);

type Key = 'bin' | 'oct' | 'dec' | 'hex' | 'custom';
const FIELDS: { key: Key; name?: 'decimal' | 'hexadecimal' | 'binary' | 'octal'; base?: number; group: number }[] = [
  { key: 'dec', name: 'decimal', base: 10, group: 3 },
  { key: 'hex', name: 'hexadecimal', base: 16, group: 4 },
  { key: 'bin', name: 'binary', base: 2, group: 4 },
  { key: 'oct', name: 'octal', base: 8, group: 3 },
  { key: 'custom', group: 4 },
];
const WIDTHS: Width[] = [0, 8, 16, 32, 64];

export default function NumberBaseConverter() {
  const [src, setSrc] = useState<{ key: Key; text: string }>({ key: 'dec', text: '255' });
  const [width, setWidth] = useState<Width>(0);
  const [signed, setSigned] = useState(true);
  const [custom, setCustom] = useState(36);
  const [grouped, setGrouped] = useState(false);

  const baseOf = (k: Key) => (k === 'custom' ? custom : FIELDS.find((f) => f.key === k)!.base!);

  const { value, error } = useMemo(() => {
    if (!src.text.trim()) return { value: null, error: '' };
    try {
      let v = parseInBase(src.text, baseOf(src.key));
      if (width) {
        // A pattern typed in a non-decimal base is the bits themselves: read it as two's complement when signed.
        if (src.key !== 'dec' && v >= 0n) {
          if (v > range(width, false)[1]) throw new Error(t('tooManyBits', { bits: width }));
          if (signed) v = fromBits(v, width);
        }
        const [lo, hi] = range(width, signed);
        if (v < lo || v > hi) throw new Error(t(signed ? 'outOfSigned' : 'outOfUnsigned', { number: formatInBase(v, 10), bits: width, min: formatInBase(lo, 10), max: formatInBase(hi, 10) }));
      }
      return { value: v, error: '' };
    } catch (e) {
      return { value: null, error: (e as Error).message };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, width, signed, custom]);

  const show = (k: Key): string => {
    if (value === null) return '';
    const base = baseOf(k);
    if (k === 'dec' || !width) return formatInBase(value, base);
    const raw = formatInBase(toBits(value, width), base);
    const digits = base === 2 ? width : base === 16 ? width / 4 : 0;
    return digits ? raw.padStart(digits, '0') : raw;
  };
  const shown = (k: Key, size: number) => {
    const s = show(k);
    return grouped ? group(s, size, k === 'dec' ? number(1234567).replace(/\d/g, '')[0] ?? ' ' : ' ') : s;
  };

  const bits = value === null ? '' : width ? show('bin') : value < 0n ? '' : formatInBase(value, 2);
  const bitLen = value === null ? 0 : width || (value < 0n ? 0 : value === 0n ? 1 : formatInBase(value, 2).length);

  return (
    <Stack>
      <Row>
        <Fixed width={170}>
          <label htmlFor="nb-width">{t('width')}</label>
          <select id="nb-width" value={width} onChange={(e) => setWidth(Number(e.target.value) as Width)}>
            {WIDTHS.map((w) => <option key={w} value={w}>{w ? t('bitWidth', { bits: w }) : t('anySize')}</option>)}
          </select>
        </Fixed>
        {width > 0 && <Checkbox atInput label={t('signed')} checked={signed} onChange={(e) => setSigned(e.target.checked)} />}
        <Checkbox atInput label={t('groupDigits')} checked={grouped} onChange={(e) => setGrouped(e.target.checked)} />
      </Row>
      <Panel>
        <Stack>
          {FIELDS.map((f) => {
            const id = `nb-${f.key}`;
            const editing = src.key === f.key;
            const v = editing ? src.text : shown(f.key, f.group);
            const label = f.name ? t(f.name) : t('baseN', { base: custom });
            return (
              <Row key={f.key} className="u-mt-0_6rem-items-end">
                <div className="u-flex-1">
                  <Field label={label} htmlFor={id}>
                    <input id={id} type="text" className="mono" spellCheck={false} autoComplete="off" value={v}
                      onChange={(e) => setSrc({ key: f.key, text: e.target.value })} />
                  </Field>
                </div>
                {f.key === 'custom' && (
                  <Fixed width={90}><label htmlFor="nb-base">{t('base')}</label><NumberInput id="nb-base" whole min={2} max={36} value={custom} onValue={setCustom} /></Fixed>
                )}
                <span className="shrink"><CopyButton text={show(f.key)} /></span>
              </Row>
            );
          })}
        </Stack>
      </Panel>
      {error && <ErrorText>{error}</ErrorText>}
      {value !== null && (
        <Panel result>
          <StatGrid>
            <Stat value={bitLen || '—'} label={t(width ? 'bitsFixed' : 'bitsNeeded')} />
            <Stat value={bitLen ? Math.ceil(bitLen / 8) : '—'} label={t('bytes')} />
            <Stat value={t(value < 0n ? 'negative' : value === 0n ? 'zero' : 'positive')} label={t('sign')} />
          </StatGrid>
          {bits && <pre className="output mono u-mt-0_6rem" aria-label={t('bits')}>{group(bits, 4)}</pre>}
          {!bits && value < 0n && <Note>{t('pickWidth')}</Note>}
        </Panel>
      )}
      <Note>{t('note')}</Note>
    </Stack>
  );
}
