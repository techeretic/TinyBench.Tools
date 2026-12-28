import { lazy, Suspense, useMemo, useState } from 'react';
import Icon from '../../components/Icon';
import { CopyButton, downloadBlob, DropText, Dropzone, tu } from '../../components/ui';
import { baseName, loadPdfLib, openPdf } from '../../lib/pdf';
import { itemsToText, type TextItem } from '../../lib/pdf-text';
import { countWords } from '../../lib/words';
import { Button, Checkbox, Row, Stack } from '../../components/ds';
import { messages } from '../../i18n';
import { withMessages } from '../../i18n/load';
import en from '../../i18n/en/pdf-to-text';

const t = messages('pdf-to-text', en);

// OCR for scanned pages (TOOL-109), loaded only when a PDF has pages without text.
const OcrFallback = lazy(() => withMessages('ocr', () => import('../../components/OcrFallback')));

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
        setProgress(t('reading', { page: i, total: doc.numPages }));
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

  const text = useMemo(() => pages.map((p, i) => (markers ? `${t('marker', { page: i + 1 })}\n${p}` : p)).join('\n\n'), [pages, markers]);
  const words = countWords(text);
  const empty = pages.length > 0 && pages.every((p) => !p.trim());
  const scanned = pages.map((p, i) => (p.trim() ? 0 : i + 1)).filter(Boolean);
  const hits = useMemo(() => {
    if (!query.trim()) return [];
    const q = query.toLowerCase();
    return pages.map((p, i) => ({ page: i + 1, n: p.toLowerCase().split(q).length - 1 })).filter((h) => h.n);
  }, [pages, query]);

  return (
    <Stack>
      <Dropzone sample="pdf" accept="application/pdf,.pdf" multiple={false} onFiles={load}>
        <DropText file={file} pdf />
      </Dropzone>
      {progress && <p className="muted">{progress}</p>}
      {error && <p className="error">{error}</p>}
      {scanned.length > 0 && data && (
        <Suspense fallback={<p className="muted">{t('loadingOcr')}</p>}>
          <OcrFallback data={data} pages={scanned} onText={(n, found) => setPages((cur) => cur.map((p, i) => (i === n - 1 ? found || ' ' : p)))} />
        </Suspense>
      )}
      {pages.length > 0 && !empty && (
        <>
          <Row align="center">
            <span className="muted small shrink">{tu('pages', { n: pages.length })} · {t('words', { n: words })}</span>
            <Checkbox label={t('markers')} checked={markers} onChange={(e) => setMarkers(e.target.checked)} />
            <div className="u-maxw-260"><input type="search" placeholder={t('find')} value={query} onChange={(e) => setQuery(e.target.value)} aria-label={t('findLabel')} /></div>
            <span className="shrink push inline-group">
              <CopyButton text={text} />
              <Button onClick={() => downloadBlob(new Blob([text], { type: 'text/plain' }), `${baseName(file!.name)}.txt`)}><Icon name="download" size={15} />.txt</Button>
            </span>
          </Row>
          {query.trim() && <p className="small flush">{hits.length ? hits.map((h) => t('found', { page: h.page, count: h.n })).join(' · ') : <span className="muted">{t('noMatches')}</span>}</p>}
          <textarea className="u-minh-420-ff-font-sans-fs-0_92rem" readOnly value={text} />
        </>
      )}
    </Stack>
  );
}
