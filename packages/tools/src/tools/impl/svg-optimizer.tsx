import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Checkbox, CopyButton, Dropzone, ErrorText, Field, Fixed, Grid2, Note, Panel, Row, Segmented, SizeResult, Slider, Stack, downloadBlob, formatBytes } from '../../components/ds';
import { DEFAULT_OPTIONS, DEFAULT_PLUGINS, EXTRA_PLUGINS, byteLength, isOn, svgBase64Uri, svgDataUri, svgoConfig, type OptimizeOptions, type SvgPlugin } from '../../lib/svg-optimize';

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

type Copy = 'svg' | 'uri' | 'base64';

export default function SvgOptimizer() {
  const [input, setInput] = useState('');
  const [name, setName] = useState('image.svg');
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
    const t = setTimeout(() => {
      if (!worker.current) worker.current = new Worker(new URL('../../lib/svgo.worker.ts', import.meta.url), { type: 'module' });
      const w = worker.current;
      setBusy(true);
      w.onmessage = (e) => {
        if (id !== seq.current) return;
        setBusy(false);
        if (e.data.ok) { setOutput(e.data.data); setError(''); } else { setOutput(''); setError(`Not a valid SVG: ${e.data.error}`); }
      };
      w.onerror = (e) => { if (id === seq.current) { setBusy(false); setError(e.message || 'The optimizer failed to load.'); } };
      w.postMessage({ svg: input, config: svgoConfig(opts) });
    }, 250);
    return () => clearTimeout(t);
  }, [input, opts]);

  const load = async (files: File[]) => {
    const f = files.find((x) => x.type === 'image/svg+xml' || /\.svg$/i.test(x.name));
    if (!f) { setError('Choose an .svg file.'); return; }
    setName(f.name); setInput(await f.text());
  };

  const before = useMemo(() => byteLength(input), [input]);
  const after = useMemo(() => byteLength(output), [output]);
  const copyText = copyAs === 'svg' ? output : copyAs === 'uri' ? svgDataUri(output) : svgBase64Uri(output);
  const previews = useMemo(() => output ? [svgBase64Uri(input), svgBase64Uri(output)] : [], [input, output]);

  const toggle = (p: SvgPlugin, extra: boolean) => (
    <Checkbox key={p.id} label={<>{p.label}{p.hint && <span className="note"> — {p.hint}</span>}</>}
      checked={isOn(opts, p, extra)} onChange={(e) => setOpts({ ...opts, plugins: { ...opts.plugins, [p.id]: e.target.checked } })} />
  );
  const offCount = DEFAULT_PLUGINS.filter((p) => !isOn(opts, p, false)).length + EXTRA_PLUGINS.filter((p) => isOn(opts, p, true)).length;

  return (
    <Stack>
      <Dropzone accept="image/svg+xml,.svg" multiple={false} onFiles={load}>
        {input && name !== 'image.svg' ? <><b>{name}</b> · drop another to replace</> : <>Drop an SVG here, or <u>browse</u></>}
      </Dropzone>
      <Field label="Or paste SVG code" htmlFor="svg-in">
        <textarea id="svg-in" className="mono" spellCheck={false} value={input} placeholder="<svg …>…</svg>" onChange={(e) => { setInput(e.target.value); setName('image.svg'); }} />
      </Field>
      <Row align="center">
        <Button compact onClick={() => { setInput(SAMPLE); setName('sun.svg'); }}>Try a sample</Button>
        {input && <Button compact variant="ghost" icon="trash" onClick={() => { setInput(''); setName('image.svg'); }}>Clear</Button>}
      </Row>

      <Panel>
        <Stack>
          <Row align="center">
            <Slider id="svg-prec" label="Number precision" value={opts.precision} min={0} max={8} onValue={(v) => setOpts({ ...opts, precision: v })} unit={opts.precision === 1 ? ' decimal' : ' decimals'} />
            <Checkbox atInput label="Multipass" checked={opts.multipass} onChange={(e) => setOpts({ ...opts, multipass: e.target.checked })} />
            <Checkbox atInput label="Pretty print" checked={opts.pretty} onChange={(e) => setOpts({ ...opts, pretty: e.target.checked })} />
          </Row>
          <Row align="center">
            <Button compact aria-expanded={showPlugins} onClick={() => setShowPlugins(!showPlugins)}>
              {showPlugins ? 'Hide optimizations' : 'Choose optimizations'}
            </Button>
            {offCount > 0 && <Button compact variant="ghost" onClick={() => setOpts({ ...opts, plugins: {} })}>Reset to defaults</Button>}
            <Note>{offCount === 0 ? 'Using the safe defaults.' : `${offCount} change${offCount === 1 ? '' : 's'} from the defaults.`}</Note>
          </Row>
          {showPlugins && (
            <Grid2 top>
              <fieldset className="stack svg-opt-set">
                <legend>Default optimizations</legend>
                {DEFAULT_PLUGINS.map((p) => toggle(p, false))}
              </fieldset>
              <fieldset className="stack svg-opt-set">
                <legend>Extra (off by default)</legend>
                {EXTRA_PLUGINS.map((p) => toggle(p, true))}
              </fieldset>
            </Grid2>
          )}
        </Stack>
      </Panel>

      <ErrorText>{error}</ErrorText>
      {busy && !output && <Note>Optimizing…</Note>}
      {output && !error && (
        <>
          <SizeResult before={before} after={after} />
          <Grid2>
            <figure className="svg-fig">
              <div className="svg-preview checker"><img src={previews[0]} alt="Original SVG" /></div>
              <figcaption>Before · {formatBytes(before)}</figcaption>
            </figure>
            <figure className="svg-fig">
              <div className="svg-preview checker"><img src={previews[1]} alt="Optimized SVG" /></div>
              <figcaption>After · {formatBytes(after)}</figcaption>
            </figure>
          </Grid2>
          <Field label="Optimized SVG" htmlFor="svg-out">
            <textarea id="svg-out" className="mono" readOnly spellCheck={false} value={copyText} />
          </Field>
          <Row align="center">
            <Fixed><Segmented value={copyAs} onChange={setCopyAs} options={[{ value: 'svg', label: 'SVG' }, { value: 'uri', label: 'Data URI' }, { value: 'base64', label: 'Base64 URI' }]} /></Fixed>
            <CopyButton text={copyText} />
            <Button icon="download" variant="primary" onClick={() => downloadBlob(new Blob([output], { type: 'image/svg+xml' }), name.replace(/(\.min)?\.svg$/i, '') + '.min.svg')}>Download .svg</Button>
          </Row>
          {copyAs !== 'svg' && <Note>Paste it into CSS as <code>background-image: url("…")</code> or into an <code>&lt;img src&gt;</code>. {copyAs === 'uri' ? 'The plain data URI is usually smaller than base64.' : ''}</Note>}
        </>
      )}
    </Stack>
  );
}
