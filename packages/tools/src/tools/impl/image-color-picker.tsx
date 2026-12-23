import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Button, CopyButton, Dropzone, ErrorText, Fixed, IconButton, Note, Panel, Row, Segmented, Stack, downloadBlob } from '../../components/ds';
import { MARKS, tu } from '../../components/ui';
import { messages, number } from '../../i18n';
import en from '../../i18n/en/image-color-picker';
import imageEn from '../../i18n/en/image';
import { toHex, toHslString, type RGB } from '../../lib/color';
import { medianCut, type Swatch } from '../../lib/palette-extract';

const t = messages('image-color-picker', en);
const ti = messages('image', imageEn);

const MAX_SIDE = 4096; // larger images are scaled down for sampling
const LOUPE = 11; // pixels across in the magnifier
const rgb = (c: { r: number; g: number; b: number }): RGB => ({ r: c.r, g: c.g, b: c.b, a: 1 });
const rgbString = (c: RGB) => `rgb(${c.r}, ${c.g}, ${c.b})`;

type Fmt = 'css' | 'json';

export default function ImageColorPicker() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const loupe = useRef<HTMLCanvasElement>(null);
  const [img, setImg] = useState<{ name: string; w: number; h: number; scaled: boolean } | null>(null);
  const [error, setError] = useState('');
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const [picks, setPicks] = useState<RGB[]>([]);
  const [count, setCount] = useState(6);
  const [palette, setPalette] = useState<Swatch[]>([]);
  const [fmt, setFmt] = useState<Fmt>('css');

  const load = useCallback(async (file: File) => {
    setError('');
    try {
      const bmp = await createImageBitmap(file);
      const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
      const w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
      const c = canvas.current!;
      c.width = w; c.height = h;
      const g = c.getContext('2d', { willReadFrequently: true })!;
      g.imageSmoothingQuality = 'high';
      g.drawImage(bmp, 0, 0, w, h);
      bmp.close();
      setImg({ name: file.name, w, h, scaled: k < 1 });
      setAt({ x: Math.floor(w / 2), y: Math.floor(h / 2) });
      setPicks([]);
    } catch {
      setError(ti('notAnImage'));
    }
  }, []);

  // Paste an image from the clipboard anywhere on the page.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith('image/'));
      if (f) { e.preventDefault(); void load(f); }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [load]);

  // Palette from a downsampled copy (fast, and the result barely changes).
  useEffect(() => {
    if (!img) return;
    const src = canvas.current!;
    const k = Math.min(1, 160 / Math.max(img.w, img.h));
    const small = document.createElement('canvas');
    small.width = Math.max(1, Math.round(img.w * k)); small.height = Math.max(1, Math.round(img.h * k));
    const g = small.getContext('2d', { willReadFrequently: true })!;
    g.imageSmoothingEnabled = k < 1;
    g.drawImage(src, 0, 0, small.width, small.height);
    setPalette(medianCut(g.getImageData(0, 0, small.width, small.height).data, count));
  }, [img, count]);

  const pixel = useMemo((): RGB | null => {
    if (!img || !at) return null;
    const [r, g, b] = canvas.current!.getContext('2d', { willReadFrequently: true })!.getImageData(at.x, at.y, 1, 1).data;
    return { r, g, b, a: 1 };
  }, [img, at]);

  // Draw the magnifier around the current pixel.
  useEffect(() => {
    const l = loupe.current;
    if (!l || !img || !at) return;
    const g = l.getContext('2d')!;
    const cell = l.width / LOUPE;
    const half = (LOUPE - 1) / 2;
    g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, l.width, l.height);
    g.drawImage(canvas.current!, at.x - half, at.y - half, LOUPE, LOUPE, 0, 0, l.width, l.height);
    g.lineWidth = 2;
    g.strokeStyle = pixel && (pixel.r * 299 + pixel.g * 587 + pixel.b * 114) / 1000 > 140 ? '#000' : '#fff'; // ds-ok: outline contrasts with the sampled pixel
    g.strokeRect(half * cell + 1, half * cell + 1, cell - 2, cell - 2);
  }, [img, at, pixel]);

  const toPixel = (e: PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = Math.min(img!.w - 1, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * img!.w)));
    const y = Math.min(img!.h - 1, Math.max(0, Math.floor(((e.clientY - r.top) / r.height) * img!.h)));
    return { x, y };
  };
  const pick = (c: RGB | null) => {
    if (!c) return;
    setPicks((p) => (p.some((q) => toHex(q) === toHex(c)) ? p : [c, ...p].slice(0, 24)));
  };
  const onKey = (e: KeyboardEvent<HTMLCanvasElement>) => {
    if (!img || !at) return;
    const step = e.shiftKey ? 10 : 1;
    const move: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (move[e.key]) {
      e.preventDefault();
      setAt({ x: Math.min(img.w - 1, Math.max(0, at.x + move[e.key][0])), y: Math.min(img.h - 1, Math.max(0, at.y + move[e.key][1])) });
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      pick(pixel);
    }
  };

  const exported = fmt === 'css'
    ? `:root {\n${palette.map((s, i) => `  --color-${i + 1}: ${toHex(rgb(s))};`).join('\n')}\n}`
    : JSON.stringify(palette.map((s) => ({ hex: toHex(rgb(s)), rgb: [s.r, s.g, s.b], share: +s.share.toFixed(4) })), null, 2);

  return (
    <Stack>
      <Dropzone sample="photo" accept="image/*" multiple={false} onFiles={(f) => f[0] && load(f[0])}>
        {img ? t.rich('dropAnother', MARKS, { name: img.name }) : t.rich('drop', MARKS)}
      </Dropzone>
      {error && <ErrorText>{error}</ErrorText>}

      <div className={img ? 'icp-stage' : 'icp-stage u-d-none'}>
        <canvas
          ref={canvas}
          className="icp-canvas"
          tabIndex={0}
          aria-label={t('image')}
          onPointerMove={(e) => img && setAt(toPixel(e))}
          onPointerDown={(e) => { if (!img) return; const p = toPixel(e); setAt(p); const [r, g, b] = e.currentTarget.getContext('2d', { willReadFrequently: true })!.getImageData(p.x, p.y, 1, 1).data; pick({ r, g, b, a: 1 }); }}
          onKeyDown={onKey}
        />
      </div>

      {img && (
        <>
          <Panel>
            <Row align="center">
              <Fixed width={110}><canvas ref={loupe} width={110} height={110} className="icp-loupe" aria-hidden="true" /></Fixed>
              <div className="u-flex-1" data-testid="icp-current">
                {pixel && (
                  <Stack>
                    <Row align="center">
                      <span className="icp-chip" style={{ background: toHex(pixel) }} aria-hidden="true" />
                      <b className="mono shrink">{toHex(pixel)}</b>
                      <span className="muted shrink">{t('at', { x: String(at!.x), y: String(at!.y) })}</span>
                    </Row>
                    <Row align="center">
                      <code className="shrink">{rgbString(pixel)}</code>
                      <code className="shrink">{toHslString(pixel)}</code>
                    </Row>
                    <Row align="center">
                      <Button onClick={() => pick(pixel)}>{t('pick')}</Button>
                      <CopyButton text={toHex(pixel)} label={t('copyHex')} className="btn wraps" />
                    </Row>
                  </Stack>
                )}
              </div>
            </Row>
            {img.scaled && <Note>{t('scaled', { w: String(img.w), h: String(img.h) })}</Note>}
          </Panel>

          {picks.length > 0 && (
            <Panel>
              <Row align="center" bar>
                <b className="shrink">{t('picked')}</b>
                <span className="muted shrink">{number(picks.length)}</span>
                <CopyButton text={picks.map(toHex).join('\n')} label={t('copyAll')} className="btn push" />
                <Button onClick={() => setPicks([])}>{tu('clear')}</Button>
              </Row>
              <ul className="icp-list" aria-label={t('pickedColors')}>
                {picks.map((c) => (
                  <li key={toHex(c)}>
                    <span className="icp-chip" style={{ background: toHex(c) }} aria-hidden="true" />
                    <code>{toHex(c)}</code>
                    <span className="muted">{rgbString(c)}</span>
                    <CopyButton text={toHex(c)} className="btn compact push" />
                    <IconButton icon="trash" label={tu('removeItem', { item: toHex(c) })} onClick={() => setPicks(picks.filter((q) => q !== c))} />
                  </li>
                ))}
              </ul>
            </Panel>
          )}

          <Panel result>
            <Row align="center" bar>
              <b className="shrink">{t('mainColors')}</b>
              <Fixed width={150}>
                <select id="icp-count" aria-label={t('count')} value={count} onChange={(e) => setCount(Number(e.target.value))}>
                  {[3, 4, 5, 6, 8, 10].map((n) => <option key={n} value={n}>{t('colors', { n })}</option>)}
                </select>
              </Fixed>
            </Row>
            <div className="icp-palette" data-testid="icp-palette">
              {palette.map((s) => {
                const hex = toHex(rgb(s));
                return (
                  <button type="button" key={hex} className="icp-swatch" onClick={() => pick(rgb(s))} title={t('add', { color: hex })}>
                    <span className="icp-swatch-color" style={{ background: hex }} aria-hidden="true" />
                    <code>{hex}</code>
                    <span className="muted">{tu('percent', { n: Math.round(s.share * 100) })}</span>
                  </button>
                );
              })}
            </div>
            <Row align="center" spaced>
              <Segmented<Fmt> value={fmt} onChange={setFmt} options={[{ value: 'css', label: t('cssVariables') }, { value: 'json', label: 'JSON' }]} />
              <CopyButton text={exported} className="btn push" />
              <Button icon="download" onClick={() => downloadBlob(new Blob([exported], { type: fmt === 'css' ? 'text/css' : 'application/json' }), t('file', { ext: fmt }))}>{tu('download')}</Button>
            </Row>
            <pre className="output mono u-mt-0_6rem" data-testid="icp-export" data-no-i18n>{exported}</pre>
          </Panel>
        </>
      )}
    </Stack>
  );
}
