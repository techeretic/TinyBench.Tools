import { useCallback, useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import type { PDFDocument } from 'pdf-lib';
import '@fontsource/dancing-script/latin-400.css';
import { Button, Checkbox, Dropzone, ErrorText, Field, Grid2, Note, Panel, Row, Segmented, Stack, downloadBlob, formatBytes } from '../../components/ds';
import { baseName, loadPdfLib, openPdf, pdfBlob, renderPage, type PdfHandle } from '../../lib/pdf';
import { drawImageVisual, drawTextVisual, hexToRgb, visualSize } from '../../lib/pdf-stamp';
import { isPlainLatin, prepareText, setUnicodeFieldText } from '../../lib/pdf-fonts';

/* ---------- Model ---------- */

/** Ink colors are user content (what goes on the page), not theme colors. */
const INKS = { black: '#111111', blue: '#1a3fb5' } as const;
type Ink = keyof typeof INKS;

/** Placed on a page. x/y/w are fractions of the page as displayed (top-left origin). */
type Item =
  | { id: number; kind: 'image'; page: number; x: number; y: number; w: number; src: string; aspect: number }
  | { id: number; kind: 'text'; page: number; x: number; y: number; text: string; size: number; color: string };

/** An Item before it's given an id and page. */
type NewItem = Item extends infer T ? (T extends Item ? Omit<T, 'id' | 'page'> : never) : never;

type FieldKind = 'text' | 'checkbox' | 'dropdown' | 'radio';
interface FormField { name: string; kind: FieldKind; options: string[]; multiline: boolean }
type Values = Record<string, string | boolean>;

/** Baseline of a line-height:1 text box, as a fraction of the font size from its top. */
const BASELINE = 0.85;

/* ---------- Image helpers ---------- */

/** Crop a canvas to the bounding box of its non-transparent pixels (plus padding). */
function trimCanvas(c: HTMLCanvasElement, pad = 6): HTMLCanvasElement | null {
  const g = c.getContext('2d')!;
  const { data, width, height } = g.getImageData(0, 0, c.width, c.height);
  let x0 = width, y0 = height, x1 = -1, y1 = -1;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (data[(y * width + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return null;
  x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(width - 1, x1 + pad); y1 = Math.min(height - 1, y1 + pad);
  const out = document.createElement('canvas');
  out.width = x1 - x0 + 1; out.height = y1 - y0 + 1;
  out.getContext('2d')!.drawImage(c, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
  return out;
}

async function typedSignature(name: string, color: string) {
  await document.fonts.load('120px "Dancing Script"');
  const c = document.createElement('canvas');
  const g = c.getContext('2d')!;
  g.font = '120px "Dancing Script"';
  c.width = Math.ceil(g.measureText(name).width) + 60; c.height = 220;
  g.font = '120px "Dancing Script"';
  g.fillStyle = color;
  g.textBaseline = 'middle';
  g.fillText(name, 30, 110);
  return trimCanvas(c);
}

async function uploadedSignature(file: File, dropWhite: boolean) {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 1200 / bmp.width);
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  const g = c.getContext('2d')!;
  g.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  if (dropWhite) {
    const img = g.getImageData(0, 0, c.width, c.height);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const lightest = Math.min(d[i], d[i + 1], d[i + 2]);
      if (lightest > 225) d[i + 3] = 0;
      else if (lightest > 180) d[i + 3] = Math.round(d[i + 3] * (225 - lightest) / 45); // soften the edge
    }
    g.putImageData(img, 0, 0);
  }
  return trimCanvas(c) ?? c;
}

/* ---------- Signature pad ---------- */

type Stroke = [number, number][];

function SignaturePad({ color, strokes, setStrokes }: { color: string; strokes: Stroke[]; setStrokes: (s: Stroke[]) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const live = useRef<Stroke | null>(null);

  const redraw = useCallback((all: Stroke[]) => {
    const c = ref.current!;
    const dpr = window.devicePixelRatio || 1;
    const { width, height } = c.getBoundingClientRect();
    if (c.width !== Math.round(width * dpr)) { c.width = Math.round(width * dpr); c.height = Math.round(height * dpr); }
    const g = c.getContext('2d')!;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, c.width, c.height);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.strokeStyle = color; g.lineWidth = 2.6; g.lineCap = 'round'; g.lineJoin = 'round';
    for (const s of all) {
      g.beginPath();
      g.moveTo(s[0][0], s[0][1]);
      if (s.length === 1) g.lineTo(s[0][0] + 0.1, s[0][1]);
      for (let i = 1; i < s.length - 1; i++) {
        const mx = (s[i][0] + s[i + 1][0]) / 2, my = (s[i][1] + s[i + 1][1]) / 2;
        g.quadraticCurveTo(s[i][0], s[i][1], mx, my);
      }
      if (s.length > 1) g.lineTo(s[s.length - 1][0], s[s.length - 1][1]);
      g.stroke();
    }
  }, [color]);

  useEffect(() => redraw(strokes), [strokes, redraw]);
  useEffect(() => {
    const ro = new ResizeObserver(() => redraw(strokes));
    ro.observe(ref.current!);
    return () => ro.disconnect();
  }, [strokes, redraw]);

  const at = (e: RPointerEvent): [number, number] => {
    const r = ref.current!.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  return (
    <canvas
      ref={ref}
      className="sign-pad"
      aria-label="Signature pad: draw your signature here"
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); live.current = [at(e)]; redraw([...strokes, live.current]); }}
      onPointerMove={(e) => { if (!live.current) return; live.current.push(at(e)); redraw([...strokes, live.current]); }}
      onPointerUp={() => { if (live.current) setStrokes([...strokes, live.current]); live.current = null; }}
      onPointerCancel={() => { live.current = null; redraw(strokes); }}
    />
  );
}

/** Render the pad's strokes at 3× for a crisp image, trimmed to the ink. */
function strokesToCanvas(strokes: Stroke[], color: string, w: number, h: number) {
  const k = 3;
  const c = document.createElement('canvas');
  c.width = w * k; c.height = h * k;
  const g = c.getContext('2d')!;
  g.scale(k, k);
  g.strokeStyle = color; g.lineWidth = 2.6; g.lineCap = 'round'; g.lineJoin = 'round';
  for (const s of strokes) {
    g.beginPath();
    g.moveTo(s[0][0], s[0][1]);
    if (s.length === 1) g.lineTo(s[0][0] + 0.1, s[0][1]);
    for (let i = 1; i < s.length - 1; i++) g.quadraticCurveTo(s[i][0], s[i][1], (s[i][0] + s[i + 1][0]) / 2, (s[i][1] + s[i + 1][1]) / 2);
    if (s.length > 1) g.lineTo(s[s.length - 1][0], s[s.length - 1][1]);
    g.stroke();
  }
  return trimCanvas(c, 12);
}

/* ---------- Form fields ---------- */

async function readFields(doc: PDFDocument): Promise<{ fields: FormField[]; values: Values }> {
  const lib = await import('pdf-lib');
  const fields: FormField[] = [];
  const values: Values = {};
  for (const f of doc.getForm().getFields()) {
    if (f.isReadOnly()) continue;
    const name = f.getName();
    if (f instanceof lib.PDFTextField) { fields.push({ name, kind: 'text', options: [], multiline: f.isMultiline() }); values[name] = f.getText() ?? ''; }
    else if (f instanceof lib.PDFCheckBox) { fields.push({ name, kind: 'checkbox', options: [], multiline: false }); values[name] = f.isChecked(); }
    else if (f instanceof lib.PDFDropdown || f instanceof lib.PDFOptionList) { fields.push({ name, kind: 'dropdown', options: f.getOptions(), multiline: false }); values[name] = f.getSelected()[0] ?? ''; }
    else if (f instanceof lib.PDFRadioGroup) { fields.push({ name, kind: 'radio', options: f.getOptions(), multiline: false }); values[name] = f.getSelected() ?? ''; }
  }
  return { fields, values };
}

async function applyFields(doc: PDFDocument, fields: FormField[], values: Values, flatten: boolean) {
  if (!fields.length) return;
  const lib = await import('pdf-lib');
  const form = doc.getForm();
  const font = await doc.embedFont(lib.StandardFonts.Helvetica);
  for (const f of fields) {
    const v = values[f.name];
    const field = form.getField(f.name);
    if (field instanceof lib.PDFTextField) {
      const text = String(v ?? '');
      const max = field.getMaxLength();
      const value = max !== undefined ? text.slice(0, max) : text;
      // Latin text: Helvetica, drawn by updateFieldAppearances below. Anything else: Noto fonts.
      if (await isPlainLatin(doc, value.replace(/[\r\n]+/g, ' '))) field.setText(value);
      else {
        try { await setUnicodeFieldText(doc, field, value); } catch (e) { throw new Error(`“${f.name}”: ${(e as Error).message}`); }
      }
    } else if (field instanceof lib.PDFCheckBox) (v ? field.check() : field.uncheck());
    else if (field instanceof lib.PDFDropdown || field instanceof lib.PDFOptionList) { if (v) field.select(String(v)); else field.clear(); }
    else if (field instanceof lib.PDFRadioGroup) { if (v) field.select(String(v)); else field.clear(); }
  }
  form.updateFieldAppearances(font);
  if (flatten) form.flatten();
}

/* ---------- Tool ---------- */

const today = () => new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });

export default function SignPdf() {
  const [file, setFile] = useState<File | null>(null);
  const [doc, setDoc] = useState<PDFDocument | null>(null);
  const [viewer, setViewer] = useState<PdfHandle | null>(null);
  const [pageSizes, setPageSizes] = useState<{ w: number; h: number }[]>([]);
  const [pageNo, setPageNo] = useState(0);
  const [pageImg, setPageImg] = useState<Record<number, string>>({});
  const [items, setItems] = useState<Item[]>([]);
  const [sel, setSel] = useState<number | null>(null);
  const [fields, setFields] = useState<FormField[]>([]);
  const [values, setValues] = useState<Values>({});
  const [flatten, setFlatten] = useState(false);

  const [mode, setMode] = useState<'draw' | 'type' | 'upload'>('draw');
  const [ink, setInk] = useState<Ink>('black');
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [typed, setTyped] = useState('');
  const [upload, setUpload] = useState<File | null>(null);
  const [dropWhite, setDropWhite] = useState(true);
  const [dateText, setDateText] = useState(today);
  const [freeText, setFreeText] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sigError, setSigError] = useState('');
  const stage = useRef<HTMLDivElement>(null);
  const [stageW, setStageW] = useState(0);
  const nextId = useRef(1);

  /* Load */
  const load = async (files: File[]) => {
    const f = files.find((x) => x.type === 'application/pdf' || /\.pdf$/i.test(x.name));
    if (!f) return;
    setError('');
    try {
      const buf = await f.arrayBuffer();
      const d = await loadPdfLib(buf);
      const v = await openPdf(buf);
      const { fields: fs, values: vs } = await readFields(d);
      // The old viewer is closed by the effect cleanup once React has swapped it out.
      Object.values(pageImg).forEach((u) => URL.revokeObjectURL(u));
      setFile(f); setDoc(d); setViewer(v);
      setPageSizes(d.getPages().map((p) => visualSize(p)));
      setPageNo(0); setPageImg({}); setItems([]); setSel(null);
      setFields(fs); setValues(vs);
    } catch (e) { setError((e as Error).message); }
  };
  useEffect(() => () => { viewer?.close(); }, [viewer]);

  /* Render the current page */
  useEffect(() => {
    if (!viewer || pageImg[pageNo]) return;
    let live = true;
    (async () => {
      const page = await viewer.getPage(pageNo + 1);
      const vp = page.getViewport({ scale: 1 });
      const canvas = await renderPage(viewer, pageNo + 1, Math.min(3, 1400 / vp.width));
      const blob: Blob = await new Promise((r) => canvas.toBlob((b) => r(b!), 'image/png'));
      if (live) setPageImg((m) => ({ ...m, [pageNo]: URL.createObjectURL(blob) }));
    })().catch((e) => { if (live && (e as Error).name !== 'RenderingCancelledException') setError((e as Error).message); });
    return () => { live = false; };
  }, [viewer, pageNo, pageImg]);

  /* Track displayed width so text items scale with the page */
  useEffect(() => {
    if (!stage.current) return;
    const ro = new ResizeObserver(([e]) => setStageW(e.contentRect.width));
    ro.observe(stage.current);
    return () => ro.disconnect();
  }, [doc]);

  const size = pageSizes[pageNo] ?? { w: 595, h: 842 };
  const pxPerPt = stageW / size.w;

  /* Placing items */
  const add = (item: NewItem) => {
    const id = nextId.current++;
    setItems((cur) => [...cur, { ...item, id, page: pageNo } as Item]);
    setSel(id);
  };

  const placeSignature = async () => {
    setSigError('');
    const color = INKS[ink];
    let c: HTMLCanvasElement | null = null;
    if (mode === 'draw') {
      const pad = document.querySelector<HTMLCanvasElement>('.sign-pad');
      if (pad && strokes.length) { const r = pad.getBoundingClientRect(); c = strokesToCanvas(strokes, color, r.width, r.height); }
    } else if (mode === 'type') { if (typed.trim()) c = await typedSignature(typed.trim(), color); }
    else if (upload) c = await uploadedSignature(upload, dropWhite);
    if (!c) { setSigError(mode === 'draw' ? 'Draw your signature first.' : mode === 'type' ? 'Type your name first.' : 'Choose an image first.'); return; }
    const aspect = c.width / c.height;
    const w = Math.min(0.35, (0.12 * size.h * aspect) / size.w); // about 12% of the page tall, at most 35% wide
    const h = (w * size.w) / aspect / size.h;
    add({ kind: 'image', x: 0.5 - w / 2, y: Math.min(0.75, 1 - h - 0.05), w, src: c.toDataURL('image/png'), aspect });
  };

  /** New text goes under the last signature on this page (or near the bottom), below earlier text. */
  const placeText = (text: string) => {
    if (!text.trim()) return;
    const here = items.filter((it) => it.page === pageNo);
    const sig = [...here].reverse().find((it) => it.kind === 'image');
    const below = sig?.kind === 'image' ? { x: sig.x, y: sig.y + (sig.w * size.w) / sig.aspect / size.h + 0.01 } : { x: 0.1, y: 0.8 };
    const stacked = here.filter((it) => it.kind === 'text' && it.y >= below.y - 0.001).length;
    add({ kind: 'text', x: below.x, y: Math.min(0.95, below.y + stacked * 0.03), text, size: 12, color: INKS[ink] });
  };

  const update = (id: number, patch: Partial<Item>) => setItems((cur) => cur.map((it) => (it.id === id ? ({ ...it, ...patch } as Item) : it)));
  const remove = (id: number) => { setItems((cur) => cur.filter((it) => it.id !== id)); setSel(null); };

  /* Drag to move, handle to resize */
  const drag = (e: RPointerEvent, it: Item, resize: boolean) => {
    e.stopPropagation(); e.preventDefault();
    setSel(it.id);
    const rect = stage.current!.getBoundingClientRect();
    const sx = e.clientX, sy = e.clientY;
    const start = { ...it };
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      const dx = (ev.clientX - sx) / rect.width, dy = (ev.clientY - sy) / rect.height;
      if (!resize) update(it.id, { x: Math.max(0, Math.min(0.98, start.x + dx)), y: Math.max(0, Math.min(0.98, start.y + dy)) });
      else if (start.kind === 'image') update(it.id, { w: Math.max(0.03, Math.min(1 - start.x, start.w + dx)) });
      else update(it.id, { size: Math.max(5, Math.min(72, Math.round(start.size + (dy * size.h) * 0.8))) });
    };
    const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  };

  const nudge = (e: React.KeyboardEvent, it: Item) => {
    const step = e.shiftKey ? 0.02 : 0.005;
    const d: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (d[e.key]) { e.preventDefault(); update(it.id, { x: it.x + d[e.key][0], y: it.y + d[e.key][1] }); }
    else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove(it.id); }
  };

  /* Save */
  const save = async () => {
    if (!file) return;
    setBusy(true); setError('');
    try {
      const out = await loadPdfLib(await file.arrayBuffer());
      await applyFields(out, fields, values, flatten);
      const images = new Map<string, Awaited<ReturnType<PDFDocument['embedPng']>>>();
      const pages = out.getPages();
      for (const it of items) {
        const page = pages[it.page];
        const { w: W, h: H } = visualSize(page);
        if (it.kind === 'image') {
          if (!images.has(it.src)) images.set(it.src, await out.embedPng(it.src));
          const w = it.w * W, h = w / it.aspect;
          await drawImageVisual(page, images.get(it.src)!, { x: it.x * W, y: H - it.y * H - h, w, h });
        } else {
          const lines = it.text.split('\n');
          for (const [i, line] of lines.entries())
            await drawTextVisual(page, await prepareText(out, line), { x: it.x * W, y: H - it.y * H - it.size * (BASELINE + i), size: it.size, color: hexToRgb(it.color) });
        }
      }
      downloadBlob(pdfBlob(await out.save()), `${baseName(file.name)}-signed.pdf`);
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };

  const pageCount = pageSizes.length;
  const onPage = items.filter((it) => it.page === pageNo);

  return (
    <Stack>
      <Dropzone accept="application/pdf,.pdf" multiple={false} onFiles={load}>
        {file ? <><b>{file.name}</b> · {formatBytes(file.size)} · drop another to replace</> : <>Drop a PDF here, or <u>browse</u></>}
      </Dropzone>
      <Note>This adds a visual signature (an image of your signature on the page), not a certificate-based digital signature.</Note>
      {!doc && <ErrorText>{error}</ErrorText>}
      {doc && (
        <Grid2 top className="sign-grid">
          <Stack>
            <Row align="center">
              <Button compact disabled={pageNo === 0} onClick={() => setPageNo(pageNo - 1)} aria-label="Previous page">‹ Prev</Button>
              <span className="muted small">Page {pageNo + 1} of {pageCount}{items.length ? ` · ${items.length} placed` : ''}</span>
              <Button compact disabled={pageNo >= pageCount - 1} onClick={() => setPageNo(pageNo + 1)} aria-label="Next page">Next ›</Button>
            </Row>
            <div
              ref={stage}
              className="sign-stage"
              style={{ aspectRatio: `${size.w} / ${size.h}` }}
              onPointerDown={() => setSel(null)}
            >
              {pageImg[pageNo] && <img src={pageImg[pageNo]} alt={`Page ${pageNo + 1}`} draggable={false} />}
              {onPage.map((it) => (
                <div
                  key={it.id}
                  className={'sign-item' + (sel === it.id ? ' sel' : '')}
                  data-kind={it.kind}
                  tabIndex={0}
                  role="button"
                  aria-label={it.kind === 'image' ? 'Signature (drag to move, arrow keys to nudge, Delete to remove)' : `Text “${it.text}” (drag to move)`}
                  style={it.kind === 'image'
                    ? { left: `${it.x * 100}%`, top: `${it.y * 100}%`, width: `${it.w * 100}%`, aspectRatio: String(it.aspect) }
                    : { left: `${it.x * 100}%`, top: `${it.y * 100}%` }}
                  onPointerDown={(e) => drag(e, it, false)}
                  onKeyDown={(e) => nudge(e, it)}
                  onFocus={() => setSel(it.id)}
                >
                  {it.kind === 'image'
                    ? <img src={it.src} alt="" draggable={false} />
                    : <span className="sign-txt" style={{ fontSize: it.size * pxPerPt, color: it.color }}>{it.text}</span>}
                  <span className="sign-handle" aria-hidden onPointerDown={(e) => drag(e, it, true)} />
                  <button type="button" className="sign-del" aria-label="Remove" onPointerDown={(e) => e.stopPropagation()} onClick={() => remove(it.id)}>×</button>
                </div>
              ))}
            </div>
            <Note>Drag to move. Use the corner dot to resize, arrow keys to nudge, and Delete to remove.</Note>
          </Stack>

          <Stack>
            <Panel>
              <Stack>
                <Row align="center" className="sign-pickers">
                  <Segmented value={mode} onChange={setMode} options={[{ value: 'draw', label: 'Draw' }, { value: 'type', label: 'Type' }, { value: 'upload', label: 'Upload' }]} />
                  <Segmented<Ink> value={ink} onChange={setInk} options={[{ value: 'black', label: 'Black' }, { value: 'blue', label: 'Blue' }]} />
                </Row>
                {mode === 'draw' && (
                  <>
                    <SignaturePad color={INKS[ink]} strokes={strokes} setStrokes={setStrokes} />
                    <Row align="center"><Button compact variant="ghost" disabled={!strokes.length} onClick={() => setStrokes([])}>Clear</Button></Row>
                  </>
                )}
                {mode === 'type' && (
                  <>
                    <Field label="Your name" htmlFor="sp-name"><input id="sp-name" type="text" value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={60} autoComplete="name" /></Field>
                    <div className="sign-typed" style={{ color: INKS[ink] }} aria-hidden>{typed || 'Your name'}</div>
                  </>
                )}
                {mode === 'upload' && (
                  <>
                    <Dropzone accept="image/png,image/jpeg,image/webp" multiple={false} onFiles={(fs) => setUpload(fs[0] ?? null)}>
                      {upload ? <><b>{upload.name}</b> · drop another to replace</> : <>Drop a photo or scan of your signature</>}
                    </Dropzone>
                    <Checkbox label="Make the white background transparent" checked={dropWhite} onChange={(e) => setDropWhite(e.target.checked)} />
                  </>
                )}
                <ErrorText>{sigError}</ErrorText>
                <Button variant="primary" icon="signature" onClick={placeSignature}>Place signature on page {pageNo + 1}</Button>
              </Stack>
            </Panel>

            <Panel>
              <Stack>
                <Row>
                  <Field label="Date" htmlFor="sp-date"><input id="sp-date" type="text" value={dateText} onChange={(e) => setDateText(e.target.value)} /></Field>
                  <Button onClick={() => placeText(dateText)} disabled={!dateText.trim()}>Add date</Button>
                </Row>
                <Row>
                  <Field label="Text" htmlFor="sp-text"><input id="sp-text" type="text" value={freeText} onChange={(e) => setFreeText(e.target.value)} placeholder="Initials, name, title…" /></Field>
                  <Button onClick={() => placeText(freeText)} disabled={!freeText.trim()}>Add text</Button>
                </Row>
              </Stack>
            </Panel>

            {fields.length > 0 && (
              <Panel>
                <Stack>
                  <b>Form fields ({fields.length})</b>
                  {fields.map((f, i) => {
                    const id = `sp-f${i}`;
                    const v = values[f.name];
                    const set = (nv: string | boolean) => setValues((cur) => ({ ...cur, [f.name]: nv }));
                    if (f.kind === 'checkbox') return <Checkbox key={f.name} label={f.name} checked={!!v} onChange={(e) => set(e.target.checked)} />;
                    return (
                      <Field key={f.name} label={f.name} htmlFor={id}>
                        {f.kind === 'text'
                          ? (f.multiline
                            ? <textarea id={id} rows={3} value={String(v ?? '')} onChange={(e) => set(e.target.value)} />
                            : <input id={id} type="text" value={String(v ?? '')} onChange={(e) => set(e.target.value)} />)
                          : (
                            <select id={id} value={String(v ?? '')} onChange={(e) => set(e.target.value)}>
                              <option value="">(none)</option>
                              {f.options.map((o) => <option key={o} value={o}>{o}</option>)}
                            </select>
                          )}
                      </Field>
                    );
                  })}
                  <Checkbox label="Flatten the form (values can no longer be edited)" checked={flatten} onChange={(e) => setFlatten(e.target.checked)} />
                </Stack>
              </Panel>
            )}

            <ErrorText>{error}</ErrorText>
            <Button variant="primary" icon="download" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save signed PDF'}</Button>
          </Stack>
        </Grid2>
      )}
    </Stack>
  );
}
