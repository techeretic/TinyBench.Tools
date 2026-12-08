import { lazy, Suspense, useMemo, useState } from 'react';
import Icon from '../../components/Icon';
import { CopyButton, downloadBlob, Dropzone, formatBytes } from '../../components/ui';
import { baseName, loadPdfLib, openPdf } from '../../lib/pdf';
import { Button, Checkbox, Row, Stack } from '../../components/ds';

// OCR for scanned pages (TOOL-109), loaded only when a PDF has pages without text.
const OcrFallback = lazy(() => import('../../components/OcrFallback'));

interface TextItem { str: string; hasEOL?: boolean; transform: number[] }

/**
 * Join pdf.js text items into lines, inserting breaks when the baseline moves. The baseline's
 * position is measured across the text's own direction, so text running up or down a turned
 * page (such as a searchable scan on a page with /Rotate 90) still reads as lines.
 */
function itemsToText(items: TextItem[]) {
  let out = '';
  let lastY: number | null = null;
  for (const it of items) {
    const [a, b, , , e, f] = it.transform;
    const y = (a * f - b * e) / (Math.hypot(a, b) || 1);
    if (lastY !== null && Math.abs(y - lastY) > 2 && !out.endsWith('\n')) out += '\n';
    out += it.str;
    if (it.hasEOL) out += '\n';
    lastY = y;
  }
  return out.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

export default function PdfToText() {
  const [file, setFile] = useState<File | null>(null);
  const [data, setData] = useState<ArrayBuffer | null>(null);
  const [pages, setPages] = useState<string[]>([]);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const [markers, setMarkers] = useState(true);
  const [query, setQuery] = useState('');

  const load = async (files: File[]) => {
    const f = files.find((x) => x.type === 'application/pdf' || /\.pdf$/i.test(x.name));
    if (!f) return;
    setError(''); setPages([]); setFile(f); setData(null);
    try {
      const data = await f.arrayBuffer();
      await loadPdfLib(data);
      const doc = await openPdf(data);
      const out: string[] = [];
      for (let i = 1; i <= doc.numPages; i++) {
        setProgress(`Reading page ${i} of ${doc.numPages}…`);
        const page = await doc.getPage(i);
        const tc = await page.getTextContent();
        out.push(itemsToText(tc.items.filter((x) => 'str' in x) as TextItem[]));
        page.cleanup();
      }
      await doc.close();
      setPages(out);
      setData(data);
    } catch (e) { setError((e as Error).message); setFile(null); }
    setProgress('');
  };

  const text = useMemo(() => pages.map((p, i) => (markers ? `--- Page ${i + 1} ---\n${p}` : p)).join('\n\n'), [pages, markers]);
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const empty = pages.length > 0 && pages.every((p) => !p.trim());
  const scanned = pages.map((p, i) => (p.trim() ? 0 : i + 1)).filter(Boolean);
  const hits = useMemo(() => {
    if (!query.trim()) return [];
    const q = query.toLowerCase();
    return pages.map((p, i) => ({ page: i + 1, n: p.toLowerCase().split(q).length - 1 })).filter((h) => h.n);
  }, [pages, query]);

  return (
    <Stack>
      <Dropzone accept="application/pdf,.pdf" multiple={false} onFiles={load}>
        {file ? <><b>{file.name}</b> · {formatBytes(file.size)} — drop another to replace</> : <>Drop a PDF here, or <u>browse</u></>}
      </Dropzone>
      {progress && <p className="muted">{progress}</p>}
      {error && <p className="error">{error}</p>}
      {scanned.length > 0 && data && (
        <Suspense fallback={<p className="muted">Loading OCR…</p>}>
          <OcrFallback data={data} pages={scanned} onText={(n, t) => setPages((cur) => cur.map((p, i) => (i === n - 1 ? t || ' ' : p)))} />
        </Suspense>
      )}
      {pages.length > 0 && !empty && (
        <>
          <Row align="center">
            <span className="muted small shrink">{pages.length} pages · {words.toLocaleString()} words</span>
            <Checkbox label="Page markers" checked={markers} onChange={(e) => setMarkers(e.target.checked)} />
            <div className="u-maxw-260"><input type="search" placeholder="Find in text…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Find in text" /></div>
            <span className="shrink push inline-group">
              <CopyButton text={text} />
              <Button onClick={() => downloadBlob(new Blob([text], { type: 'text/plain' }), `${baseName(file!.name)}.txt`)}><Icon name="download" size={15} />.txt</Button>
            </span>
          </Row>
          {query.trim() && <p className="small flush">{hits.length ? hits.map((h) => `page ${h.page} (${h.n})`).join(' · ') : <span className="muted">No matches.</span>}</p>}
          <textarea className="u-minh-420-ff-font-sans-fs-0_92rem" readOnly value={text} />
        </>
      )}
    </Stack>
  );
}
