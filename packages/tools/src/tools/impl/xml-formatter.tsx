// XML Formatter & XPath (TOOL-133): format, minify and check XML, run XPath queries with the
// browser's own engine, and convert XML ⇄ JSON. See lib/xml.ts.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { CopyButton, downloadBlob, Dropzone, Segmented } from '../../components/ui';
import { Button, Checkbox, ErrorText, Field, Note, OkText, Panel, Row, Stack } from '../../components/ds';
import { readText } from '../../lib/decode-text';
import { takeHandOff } from '../../lib/handoff';
import { useToolSlug } from '../../lib/tool-context';
import {
  declaration, declaredEncoding, doctype, FORMAT_DEFAULTS, formatXml, jsonToXml, parseXml, pathOf, TO_JSON_DEFAULTS, xmlToJson, xpath,
  type FormatOptions, type Spans, type ToJsonOptions, type XPathOut,
} from '../../lib/xml';
import { number } from '../../i18n';

type Mode = 'format' | 'xpath' | 'to-json' | 'from-json';
type Indent = '2' | '4' | 'tab' | 'min';
const INDENT: Record<Indent, string> = { '2': '  ', '4': '    ', tab: '\t', min: '' };
/** Above this, results are listed but the highlighted copy of the document isn't drawn. */
const HIGHLIGHT_MAX = 1_000_000;
const LIST_MAX = 500;

const SAMPLE = `<?xml version="1.0" encoding="UTF-8"?>
<catalog xmlns:dc="http://purl.org/dc/elements/1.1/"><book id="bk101" lang="en"><dc:title>XML Developer's Guide</dc:title><author>Gambardella, Matthew</author><price currency="USD">44.95</price><tags><tag>xml</tag><tag>reference</tag></tags></book>
<!-- a second book -->
<book id="bk102" lang="fr"><dc:title>Midnight Rain</dc:title><author>Ralls, Kim</author><price currency="EUR">5.95</price><note>A <em>dark</em> fantasy.</note></book></catalog>`;
const SAMPLE_JSON = `{
  "order": {
    "@id": "A-17",
    "customer": "Ada",
    "item": [
      { "@sku": "X1", "#text": "Pencil" },
      { "@sku": "X2", "#text": "Notebook" }
    ],
    "paid": true
  }
}`;

/** Byte offset → line and column in a text, for jumping to an error. */
function offsetOf(text: string, line: number, col: number) {
  let at = 0;
  for (let l = 1; l < line; l++) { const n = text.indexOf('\n', at); if (n < 0) break; at = n + 1; }
  return Math.min(text.length, at + Math.max(0, col - 1));
}

const preview = (n: Node) => {
  const s = n.nodeType === 2 ? (n as Attr).value : n.nodeType === 1 ? new XMLSerializer().serializeToString(n) : n.nodeValue ?? '';
  return s.length > 160 ? s.slice(0, 160) + '…' : s;
};

export default function XmlFormatter() {
  const [mode, setMode] = useState<Mode>('format');
  const [xml, setXml] = useState(SAMPLE);
  const [json, setJson] = useState(SAMPLE_JSON);
  const [indent, setIndent] = useState<Indent>('2');
  const [opts, setOpts] = useState<FormatOptions>(FORMAT_DEFAULTS);
  const [jopts, setJopts] = useState<ToJsonOptions>(TO_JSON_DEFAULTS);
  const [root, setRoot] = useState('root');
  const [expr, setExpr] = useState('//book[price > 10]/dc:title');
  const [name, setName] = useState('formatted');
  const box = useRef<HTMLTextAreaElement>(null);
  const slug = useToolSlug();

  const load = async (f: File) => {
    const text = await readText(f, declaredEncoding);
    setName(f.name.replace(/\.[^.]+$/, ''));
    if (/\.json$/i.test(f.name) || /json$/i.test(f.type)) { setJson(text); setMode('from-json'); }
    else { setXml(text); if (mode === 'from-json') setMode('format'); }
  };

  // A file sent here by another tool, or dropped on the home page.
  useEffect(() => {
    if (!slug) return;
    let live = true;
    takeHandOff(slug).then((files) => { if (live && files?.[0]) void load(files[0]); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);

  const parsed = useMemo(() => (mode === 'from-json' ? null : parseXml(xml)), [xml, mode]);
  const doc = parsed?.ok ? parsed.doc : null;

  const formatted = useMemo(() => {
    if (!doc || mode !== 'format') return '';
    const o = { ...opts, indent: INDENT[indent], doctype: doctype(xml) };
    const decl = declaration(xml);
    return (decl ? decl + (o.indent ? '\n' : '') : '') + formatXml(doc, o);
  }, [doc, mode, opts, indent, xml]);

  const query = useMemo((): { out?: XPathOut; error?: string; text?: string; spans?: Spans } => {
    if (!doc || mode !== 'xpath' || !expr.trim()) return {};
    try {
      const out = xpath(doc, expr.trim());
      if (out.kind !== 'nodes') return { out };
      const spans: Spans = new Map();
      const text = formatXml(doc, FORMAT_DEFAULTS, spans);
      return { out, text, spans };
    } catch (e) { return { error: (e as Error).message }; }
  }, [doc, mode, expr]);

  const toJson = useMemo(() => (doc && mode === 'to-json' ? xmlToJson(doc, jopts) : ''), [doc, mode, jopts]);
  const fromJson = useMemo(() => {
    if (mode !== 'from-json') return { out: '' };
    try { return { out: jsonToXml(json, { ...jopts, root: root.trim() || 'root', indent: INDENT[indent] || '  ' }) }; }
    catch (e) { return { out: '', error: `That isn’t valid JSON: ${(e as Error).message}` }; }
  }, [json, mode, jopts, root, indent]);

  const jumpToError = () => {
    if (!parsed || parsed.ok || parsed.line == null || !box.current) return;
    const at = offsetOf(xml, parsed.line, parsed.col ?? 1);
    box.current.focus();
    box.current.setSelectionRange(at, Math.min(xml.length, at + 1));
  };

  const nodes = query.out?.kind === 'nodes' ? query.out.nodes : [];
  const highlighted = useMemo(() => {
    if (!query.text || !query.spans || query.text.length > HIGHLIGHT_MAX) return null;
    const ranges = nodes.map((n) => query.spans!.get(n)).filter((r): r is [number, number] => !!r).sort((a, b) => a[0] - b[0]);
    const parts: ReactNode[] = [];
    let at = 0;
    ranges.forEach(([s, e], i) => {
      if (s < at) return; // inside an earlier match
      parts.push(query.text!.slice(at, s), <mark key={i}>{query.text!.slice(s, e)}</mark>);
      at = e;
    });
    parts.push(query.text.slice(at));
    return parts;
  }, [query, nodes]);

  const output = mode === 'format' ? formatted : mode === 'to-json' ? toJson : mode === 'from-json' ? fromJson.out : '';
  const ext = mode === 'to-json' ? 'json' : 'xml';

  return (
    <Stack>
      <Segmented<Mode> label="Mode" value={mode} onChange={setMode} options={[
        { value: 'format', label: 'Format' }, { value: 'xpath', label: 'XPath' },
        { value: 'to-json', label: 'XML → JSON' }, { value: 'from-json', label: 'JSON → XML' },
      ]} />

      <Dropzone accept=".xml,.xsd,.xsl,.xslt,.rss,.atom,.svg,.gpx,.kml,.plist,.xhtml,.json,application/xml,text/xml,application/json" multiple={false} onFiles={(fs) => fs[0] && void load(fs[0])}>
        Drop an XML or JSON file here, or <u>browse</u>
      </Dropzone>

      {mode === 'from-json' ? (
        <Field label="JSON" htmlFor="xf-json">
          <textarea id="xf-json" className="mono xf-box" spellCheck={false} value={json} onChange={(e) => setJson(e.target.value)} aria-invalid={!!fromJson.error} />
        </Field>
      ) : (
        <Field label="XML" htmlFor="xf-in">
          <textarea id="xf-in" ref={box} className="mono xf-box" spellCheck={false} value={xml}
            onChange={(e) => setXml(e.target.value)} aria-invalid={!!parsed && !parsed.ok} aria-describedby="xf-status" />
        </Field>
      )}

      {parsed && (
        <div id="xf-status" role="status" aria-live="polite" data-testid="xf-status">
          {parsed.ok ? <OkText>Well-formed XML.</OkText> : (
            <Row>
              <ErrorText>Not well-formed{parsed.line != null ? ` (line ${parsed.line}, column ${parsed.col})` : ''}: {parsed.error}</ErrorText>
              {parsed.line != null && <Button compact onClick={jumpToError}>Show it</Button>}
            </Row>
          )}
        </div>
      )}

      {mode === 'format' && (
        <Row>
          <Field label="Indent">
            <Segmented<Indent> label="Indent" value={indent} onChange={setIndent} options={[
              { value: '2', label: '2 spaces' }, { value: '4', label: '4 spaces' }, { value: 'tab', label: 'Tab' }, { value: 'min', label: 'Minify' },
            ]} />
          </Field>
          <Checkbox label="Keep comments" checked={opts.comments} onChange={(e) => setOpts({ ...opts, comments: e.target.checked })} />
          <Checkbox label="One attribute per line (3 or more)" checked={opts.wrapAttrs > 0} disabled={indent === 'min'} onChange={(e) => setOpts({ ...opts, wrapAttrs: e.target.checked ? 2 : 0 })} />
        </Row>
      )}

      {mode === 'xpath' && (
        <>
          <Field label="XPath expression" htmlFor="xf-expr" hint="XPath 1.0, run by your browser. Namespace prefixes declared in the document work; the default namespace is d:.">
            <input id="xf-expr" className="mono" spellCheck={false} value={expr} onChange={(e) => setExpr(e.target.value)} aria-invalid={!!query.error} />
          </Field>
          <div role="status" aria-live="polite" data-testid="xf-xpath">
            {query.error && <ErrorText>{query.error}</ErrorText>}
            {query.out && query.out.kind !== 'nodes' && <OkText>Result ({query.out.kind}): <code>{String(query.out.value)}</code></OkText>}
            {query.out?.kind === 'nodes' && <p><b>{nodes.length === 1 ? '1 match' : `${number(nodes.length)} matches`}</b></p>}
          </div>
          {nodes.length > 0 && (
            <Panel className="stack">
              <ol className="xf-matches" data-testid="xf-matches">
                {nodes.slice(0, LIST_MAX).map((n, i) => (
                  <li key={i}><code className="xf-path">{pathOf(n)}</code> <span className="mono small">{preview(n)}</span></li>
                ))}
              </ol>
              {nodes.length > LIST_MAX && <Note>Showing the first {number(LIST_MAX)}.</Note>}
            </Panel>
          )}
          {highlighted && nodes.length > 0 && (
            <Field label="Matches in the document">
              <pre className="mono xf-pre" tabIndex={0} data-testid="xf-highlight">{highlighted}</pre>
            </Field>
          )}
        </>
      )}

      {(mode === 'to-json' || mode === 'from-json') && (
        <Row>
          <Field label="Attribute prefix" htmlFor="xf-ap"><input id="xf-ap" className="mono xf-short" value={jopts.attrPrefix} onChange={(e) => setJopts({ ...jopts, attrPrefix: e.target.value })} /></Field>
          <Field label="Text key" htmlFor="xf-tk"><input id="xf-tk" className="mono xf-short" value={jopts.textKey} onChange={(e) => setJopts({ ...jopts, textKey: e.target.value || '#text' })} /></Field>
          {mode === 'to-json' ? (
            <>
              <Checkbox label="Keep namespace prefixes" checked={jopts.prefixes} onChange={(e) => setJopts({ ...jopts, prefixes: e.target.checked })} />
              <Checkbox label="Numbers and true/false as JSON values" checked={jopts.typed} onChange={(e) => setJopts({ ...jopts, typed: e.target.checked })} />
            </>
          ) : (
            <Field label="Root element (when needed)" htmlFor="xf-root"><input id="xf-root" className="mono xf-short" value={root} onChange={(e) => setRoot(e.target.value)} /></Field>
          )}
        </Row>
      )}
      {fromJson.error && <ErrorText>{fromJson.error}</ErrorText>}

      {output && (
        <>
          <Field label={mode === 'to-json' ? 'JSON' : 'Result'} htmlFor="xf-out">
            <textarea id="xf-out" className="mono xf-box" readOnly value={output} data-testid="xf-out" />
          </Field>
          <Row>
            {output.length < 2_000_000 && <CopyButton text={output} />}
            <Button onClick={() => downloadBlob(new Blob([output], { type: ext === 'json' ? 'application/json' : 'application/xml' }), `${name || 'result'}.${ext}`)}>Download .{ext}</Button>
          </Row>
        </>
      )}
      <Note>Uses your browser’s own XML parser and XPath engine; nothing is uploaded. External entities and DTDs aren’t loaded.</Note>
    </Stack>
  );
}
