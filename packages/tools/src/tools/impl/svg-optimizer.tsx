import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Checkbox, CopyButton, Dropzone, ErrorText, Field, Fixed, Grid2, Note, Panel, Row, Segmented, SizeResult, Slider, Stack, downloadBlob, formatBytes } from '../../components/ds';
import { MARKS, tu } from '../../components/ui';
import { DEFAULT_OPTIONS, DEFAULT_PLUGINS, EXTRA_PLUGINS, byteLength, isOn, svgBase64Uri, svgDataUri, svgoConfig, type OptimizeOptions, type SvgPlugin } from '../../lib/svg-optimize';
import { messages } from '../../i18n';
import en from '../../i18n/en/svg-optimizer';

const t = messages('svg-optimizer', en);

const SAMPLE = `<?xml version="1.0" encoding="UTF-8" standalone="no"?>
<!-- Drawn in a vector editor and saved with all its extras -->
<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" version="1.1" width="120px" height="120px" viewBox="0 0 120 120">
  <title>Sun</title>
  <metadata>Created 2026-12-05</metadata>
  <defs>
    <linearGradient id="unusedGradient"><stop offset="0" stop-color="#ffffff"/></linearGradient>
  </defs>
  <g id="Layer_1" fill="none">
    <g>
      <circle cx="60.000000" cy="60.000000" r="24.000000" fill="#FFAA00" stroke="none" stroke-width="1.000000"/>
    </g>
    <g stroke="#FF8800" stroke-width="6.000000" stroke-linecap="round">
      <line x1="60.000000" y1="8.000000" x2="60.000000" y2="24.000000"/>
      <line x1="60.000000" y1="96.000000" x2="60.000000" y2="112.000000"/>
      <line x1="8.000000" y1="60.000000" x2="24.000000" y2="60.000000"/>
      <line x1="96.000000" y1="60.000000" x2="112.000000" y2="60.000000"/>
    </g>
    <rect x="0" y="0" width="0" height="0" fill="#000000"/>
  </g>
</svg>
`;

/** What an optimization does or is for, where its name doesn't say enough. */
const hint = (p: SvgPlugin) => { const key = `${p}Hint`; return key in en ? t(key as 'sortAttrsHint') : ''; };

type Copy = 'svg' | 'uri' | 'base64';

export default function SvgOptimizer() {
  const [input, setInput] = useState('');
  const [name, setName] = useState(''); // empty for pasted code
  const [opts, setOpts] = useState<OptimizeOptions>(DEFAULT_OPTIONS);
  const [output, setOutput] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [copyAs, setCopyAs] = useState<Copy>('svg');
  const [showPlugins, setShowPlugins] = useState(false);
  const worker = useRef<Worker | null>(null);
  const seq = useRef(0);

  useEffect(() => () => worker.current?.terminate(), []);

  /* Re-optimize whenever the input or the options change (debounced while typing). */
  useEffect(() => {
    if (!input.trim()) { setOutput(''); setError(''); return; }
    const id = ++seq.current;
    const timer = setTimeout(() => {
      if (!worker.current) worker.current = new Worker(new URL('../../lib/svgo.worker.ts', import.meta.url), { type: 'module' });
      const w = worker.current;
      setBusy(true);
      w.onmessage = (e) => {
        if (id !== seq.current) return;
        setBusy(false);
        if (e.data.ok) { setOutput(e.data.data); setError(''); } else { setOutput(''); setError(t('invalid', { error: e.data.error })); }
      };
      w.onerror = (e) => { if (id === seq.current) { setBusy(false); setError(e.message || t('notLoaded')); } };
      w.postMessage({ svg: input, config: svgoConfig(opts) });
    }, 250);
    return () => clearTimeout(timer);
  }, [input, opts]);

  const load = async (files: File[]) => {
    const f = files.find((x) => x.type === 'image/svg+xml' || /\.svg$/i.test(x.name));
    if (!f) { setError(t('chooseSvg')); return; }
    setName(f.name); setInput(await f.text());
  };

  const before = useMemo(() => byteLength(input), [input]);
  const after = useMemo(() => byteLength(output), [output]);
  const copyText = copyAs === 'svg' ? output : copyAs === 'uri' ? svgDataUri(output) : svgBase64Uri(output);
  const previews = useMemo(() => output ? [svgBase64Uri(input), svgBase64Uri(output)] : [], [input, output]);

  const toggle = (p: SvgPlugin, extra: boolean) => (
    <Checkbox key={p} label={<span>{hint(p) ? t.rich('withHint', { note: (c) => <span className="note">{c}</span> }, { label: t(p), hint: hint(p) }) : t(p)}</span>}
      checked={isOn(opts, p, extra)} onChange={(e) => setOpts({ ...opts, plugins: { ...opts.plugins, [p]: e.target.checked } })} />
  );
  const offCount = DEFAULT_PLUGINS.filter((p) => !isOn(opts, p, false)).length + EXTRA_PLUGINS.filter((p) => isOn(opts, p, true)).length;

  return (
    <Stack>
      <Dropzone accept="image/svg+xml,.svg" multiple={false} onFiles={load}>
        {input && name ? t.rich('dropAnother', { b: MARKS.b }, { name }) : t.rich('drop', { u: MARKS.u })}
      </Dropzone>
      <Field label={t('paste')} htmlFor="svg-in">
        <textarea id="svg-in" className="mono" spellCheck={false} value={input} placeholder="<svg …>…</svg>" /* text-ok: code */ onChange={(e) => { setInput(e.target.value); setName(''); }} />
      </Field>
      <Row align="center">
        <Button compact onClick={() => { setInput(SAMPLE); setName('sun.svg'); }}>{t('sample')}</Button>
        {input && <Button compact variant="ghost" icon="trash" onClick={() => { setInput(''); setName(''); }}>{tu('clear')}</Button>}
      </Row>

      <Panel>
        <Stack>
          <Row align="center">
            <Slider id="svg-prec" label={t('precision')} value={opts.precision} min={0} max={8} onValue={(v) => setOpts({ ...opts, precision: v })} shown={t('decimals', { n: opts.precision })} />
            <Checkbox atInput label={t('multipass')} checked={opts.multipass} onChange={(e) => setOpts({ ...opts, multipass: e.target.checked })} />
            <Checkbox atInput label={t('pretty')} checked={opts.pretty} onChange={(e) => setOpts({ ...opts, pretty: e.target.checked })} />
          </Row>
          <Row align="center">
            <Button compact aria-expanded={showPlugins} onClick={() => setShowPlugins(!showPlugins)}>
              {t(showPlugins ? 'hide' : 'choose')}
            </Button>
            {offCount > 0 && <Button compact variant="ghost" onClick={() => setOpts({ ...opts, plugins: {} })}>{t('resetAll')}</Button>}
            <Note>{offCount === 0 ? t('safeDefaults') : t('changes', { n: offCount })}</Note>
          </Row>
          {showPlugins && (
            <Grid2 top>
              <fieldset className="stack svg-opt-set">
                <legend>{t('defaults')}</legend>
                {DEFAULT_PLUGINS.map((p) => toggle(p, false))}
              </fieldset>
              <fieldset className="stack svg-opt-set">
                <legend>{t('extras')}</legend>
                {EXTRA_PLUGINS.map((p) => toggle(p, true))}
              </fieldset>
            </Grid2>
          )}
        </Stack>
      </Panel>

      <ErrorText>{error}</ErrorText>
      {busy && !output && <Note>{t('optimizing')}</Note>}
      {output && !error && (
        <>
          <SizeResult before={before} after={after} />
          <Grid2>
            <figure className="svg-fig">
              <div className="svg-preview checker"><img src={previews[0]} alt={t('original')} /></div>
              <figcaption>{t('before', { size: formatBytes(before) })}</figcaption>
            </figure>
            <figure className="svg-fig">
              <div className="svg-preview checker"><img src={previews[1]} alt={t('optimized')} /></div>
              <figcaption>{t('after', { size: formatBytes(after) })}</figcaption>
            </figure>
          </Grid2>
          <Field label={t('optimized')} htmlFor="svg-out">
            <textarea id="svg-out" className="mono" readOnly spellCheck={false} value={copyText} />
          </Field>
          <Row align="center">
            <Fixed><Segmented value={copyAs} onChange={setCopyAs} options={[{ value: 'svg', label: 'SVG' }, { value: 'uri', label: t('dataUri') }, { value: 'base64', label: t('base64Uri') }]} /></Fixed>
            <CopyButton text={copyText} />
            <Button icon="download" variant="primary" onClick={() => downloadBlob(new Blob([output], { type: 'image/svg+xml' }), (name || t('pastedName')).replace(/(\.min)?\.svg$/i, '') + '.min.svg')}>{tu('downloadAs', { format: '.svg' })}</Button>
          </Row>
          {copyAs !== 'svg' && <Note>{t.rich('use', { code: (c) => <code>{c}</code> }, { css: 'background-image: url("…")', html: '<img src>' })}{copyAs === 'uri' && ` ${t('smaller')}`}</Note>}
        </>
      )}
    </Stack>
  );
}
