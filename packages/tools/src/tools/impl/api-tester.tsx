import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Checkbox, CopyButton, ErrorText, Field, Fixed, IconButton, Note, Output, Panel, Row, Segmented, Stack, downloadBlob, formatBytes } from '../../components/ds';
import JsonView from '../../components/JsonView';
import KVTable from '../../components/KVTable';
import NetworkNote from '../../components/NetworkNote';
import {
  METHODS, STATUS_TEXT, build, emptyAuth, emptyReq, explainFailure, fromCurl, isForbiddenHeader, isSecret, isSecretName, joinUrl, mask, maskedUrl, splitUrl, stripEnv, stripItem, stripSecrets, toCurl, toFetchCode,
  type ApiReq, type AuthType, type BodyType, type FetchProblem, type HistoryItem, type KV, type Method, type MultipartFile,
} from '../../lib/api-request';

const DRAFT = 'pa:api:draft';
const HISTORY = 'pa:api:history';
const ENV = 'pa:api:env';
const SAVE_SECRETS = 'pa:api:save-secrets';
const MAX_HISTORY = 40;

type Tab = 'params' | 'headers' | 'auth' | 'body' | 'vars';
type View = 'pretty' | 'raw' | 'headers';

interface Res {
  status: number; statusText: string; ms: number; size: number; url: string; redirected: boolean;
  headers: [string, string][]; type: string; text?: string; json?: unknown; isJson: boolean; blob: Blob; image?: string;
}

const read = <T,>(k: string, fallback: T): T => { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : fallback; } catch { return fallback; } };
const SAMPLE: ApiReq = { ...emptyReq(), url: 'https://httpbin.org/get?hello=world' };

export default function ApiTester() {
  const [req, setReq] = useState<ApiReq | null>(null);
  const [env, setEnv] = useState<KV[]>([]);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [saveSecrets, setSaveSecrets] = useState(false);
  const [files, setFiles] = useState<MultipartFile[]>([]);
  const [tab, setTab] = useState<Tab>('params');
  const [res, setRes] = useState<Res | null>(null);
  const [failure, setFailure] = useState<FetchProblem | null>(null);
  const [view, setView] = useState<View>('pretty');
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [announce, setAnnounce] = useState('');
  const [curlOpen, setCurlOpen] = useState(false);
  const [curlText, setCurlText] = useState('');
  const [curlMsg, setCurlMsg] = useState<{ err?: string; warn?: string[] }>({});
  const abort = useRef<AbortController | null>(null);
  const imageUrl = useRef('');

  useEffect(() => {
    // Earlier versions kept some credentials with saving turned off: they are taken out here.
    const keep = localStorage.getItem(SAVE_SECRETS) === 'on';
    const draft = { ...emptyReq(), ...read<Partial<ApiReq>>(DRAFT, SAMPLE) };
    const vars = read<KV[]>(ENV, [{ on: true, k: 'baseUrl', v: 'https://httpbin.org' }]);
    const past = read<HistoryItem[]>(HISTORY, []);
    const kept = keep ? past : past.map(stripItem);
    if (kept.length && !keep) localStorage.setItem(HISTORY, JSON.stringify(kept));
    setReq(keep ? draft : stripSecrets(draft));
    setEnv(keep ? vars : stripEnv(vars));
    setHistory(kept);
    setSaveSecrets(keep);
  }, []);
  useEffect(() => { if (req) localStorage.setItem(DRAFT, JSON.stringify(saveSecrets ? req : stripSecrets(req))); }, [req, saveSecrets]);
  useEffect(() => { if (req) localStorage.setItem(ENV, JSON.stringify(saveSecrets ? env : stripEnv(env))); }, [env, saveSecrets, req]);
  useEffect(() => () => { abort.current?.abort(); if (imageUrl.current) URL.revokeObjectURL(imageUrl.current); }, []);

  const built = useMemo(() => (req ? build(req, env, files) : null), [req, env, files]);
  if (!req || !built) return <Note>Loading…</Note>;

  const set = (patch: Partial<ApiReq>) => setReq({ ...req, ...patch });
  const { base, params, hash } = splitUrl(req.url);

  const send = async (r: ApiReq = req, attached: MultipartFile[] = files) => {
    const b = r === req && attached === files ? built : build(r, env, attached);
    if (b.problems.length || busy) return;
    abort.current?.abort();
    const ctrl = new AbortController();
    abort.current = ctrl;
    setBusy(true); setRes(null); setFailure(null); setSearch(''); setAnnounce('Sending…');
    if (imageUrl.current) { URL.revokeObjectURL(imageUrl.current); imageUrl.current = ''; }
    const t0 = performance.now();
    const sent: HistoryItem = { id: Date.now(), at: Date.now(), req: r, partial: r.bodyType === 'multipart' && attached.length > 0 };
    const item = saveSecrets ? sent : stripItem(sent);
    try {
      const response = await fetch(b.url, { method: b.method, headers: b.headers, body: b.body, signal: ctrl.signal, credentials: 'omit', cache: 'no-store', redirect: 'follow' });
      const buf = await response.arrayBuffer();
      const ms = Math.round(performance.now() - t0);
      const type = response.headers.get('content-type') ?? '';
      const blob = new Blob([buf], { type });
      let text: string | undefined, json: unknown, isJson = false, image: string | undefined;
      if (/^image\//i.test(type)) { image = imageUrl.current = URL.createObjectURL(blob); }
      else if (!type || /json|text|xml|javascript|html|csv|yaml|x-www-form-urlencoded|graphql/i.test(type) || buf.byteLength < 200_000) {
        text = new TextDecoder().decode(buf);
        const looksBinary = /[\x00-\x08\x0e-\x1f]/.test(text.slice(0, 2000)) && !/json|text|xml/i.test(type);
        if (looksBinary) text = undefined;
        else if (/json/i.test(type) || /^\s*[[{]/.test(text)) { try { json = JSON.parse(text); isJson = true; } catch { /* not JSON */ } }
      }
      const r2: Res = { status: response.status, statusText: response.statusText || STATUS_TEXT[response.status] || '', ms, size: buf.byteLength, url: response.url, redirected: response.redirected, headers: [...response.headers], type, text, json, isJson, blob, image };
      setRes(r2);
      setView(isJson || text !== undefined || image ? 'pretty' : 'headers');
      setAnnounce(`${r2.status} ${r2.statusText} in ${ms} milliseconds, ${formatBytes(r2.size)}.`);
      item.status = r2.status; item.ms = ms;
    } catch (e) {
      const f = explainFailure(e, b.url);
      setFailure(f); setAnnounce(f.title);
      item.error = (e as DOMException)?.name !== 'AbortError';
      if (!item.error) { setBusy(false); return; }
    }
    setBusy(false);
    setHistory((h) => {
      const next = [item, ...h].slice(0, MAX_HISTORY);
      localStorage.setItem(HISTORY, JSON.stringify(next));
      return next;
    });
  };

  /** A request from the history. The files attached now belong to another request, so they never go with it. */
  const load = (h: HistoryItem, again: boolean) => {
    const r: ApiReq = { ...emptyReq(), ...h.req, auth: { ...emptyAuth(), ...h.req.auth } };
    setReq(r); setFiles([]);
    if (h.partial) {
      // Not sent: an empty password or a missing file could overwrite something on the server.
      setRes(null); setTab('body');
      setFailure({ title: 'This request isn’t complete.', points: ['Files, and secret-looking values in the body, aren’t saved. Add them again under Body, then press Send.'] });
      setAnnounce('This request isn’t complete.');
    } else if (again) send(r, []);
  };

  const importCurl = () => {
    try {
      const { req: r, warnings } = fromCurl(curlText);
      setReq(r); setFiles([]); setCurlMsg({ warn: warnings });
      if (!warnings.length) { setCurlOpen(false); setCurlText(''); }
      setTab(r.bodyType !== 'none' ? 'body' : r.headers.length ? 'headers' : 'params');
    } catch (e) { setCurlMsg({ err: (e as Error).message }); }
  };

  const clearHistory = () => { setHistory([]); localStorage.removeItem(HISTORY); };
  const toggleSecrets = (on: boolean) => { setSaveSecrets(on); localStorage.setItem(SAVE_SECRETS, on ? 'on' : 'off'); if (!on) { const h = history.map(stripItem); setHistory(h); localStorage.setItem(HISTORY, JSON.stringify(h)); } };

  const on = (rows: KV[]) => rows.filter((r) => r.on && r.k).length;
  const tabs: { value: Tab; label: string }[] = [
    { value: 'params', label: `Params${params.length ? ` (${params.length})` : ''}` },
    { value: 'headers', label: `Headers${on(req.headers) ? ` (${on(req.headers)})` : ''}` },
    { value: 'auth', label: req.auth.type === 'none' ? 'Auth' : 'Auth •' },
    { value: 'body', label: req.bodyType === 'none' ? 'Body' : 'Body •' },
    { value: 'vars', label: `Variables${on(env) ? ` (${on(env)})` : ''}` },
  ];
  const a = req.auth;
  const setAuth = (patch: Partial<typeof a>) => set({ auth: { ...a, ...patch } });

  return (
    <div className="api" onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); send(); } }}>
      <Stack>
        <Row align="end" className="api-bar">
          <Fixed>
            <label htmlFor="api-method" className="sr-only">Method</label>
            <select id="api-method" className="api-method" value={req.method} onChange={(e) => set({ method: e.target.value as Method })}>
              {METHODS.map((m) => <option key={m}>{m}</option>)}
            </select>
          </Fixed>
          <Field label="URL" htmlFor="api-url" className="api-url">
            <input id="api-url" type="url" inputMode="url" spellCheck={false} autoComplete="off" placeholder="https://api.example.com/items or {{baseUrl}}/items" value={req.url} onChange={(e) => set({ url: e.target.value })} />
          </Field>
          <Fixed>
            {busy
              ? <Button onClick={() => abort.current?.abort()}>Cancel</Button>
              : <Button variant="primary" icon="arrowRight" disabled={built.problems.length > 0} onClick={() => send()} title="Send (Ctrl+Enter)">Send</Button>}
          </Fixed>
        </Row>
        <NetworkNote />
        <Row align="center">
          <Button compact onClick={() => setCurlOpen(!curlOpen)} aria-expanded={curlOpen}>Import curl</Button>
          <Button compact variant="ghost" onClick={() => { setReq(emptyReq()); setFiles([]); setRes(null); setFailure(null); }}>New request</Button>
        </Row>
        {curlOpen && (
          <Panel>
            <Stack>
              <Field label="Paste a curl command" htmlFor="api-curl"><textarea id="api-curl" className="mono" value={curlText} onChange={(e) => setCurlText(e.target.value)} placeholder="curl -X POST https://… -H 'Content-Type: application/json' -d '{…}'" /></Field>
              <Row align="center"><Button variant="primary" onClick={importCurl} disabled={!curlText.trim()}>Import</Button></Row>
              <ErrorText>{curlMsg.err}</ErrorText>
              {curlMsg.warn?.map((w) => <Note key={w}>{w}</Note>)}
            </Stack>
          </Panel>
        )}

        <Panel>
          <Stack>
            <div className="api-tabs"><Segmented value={tab} onChange={setTab} options={tabs} /></div>
            {tab === 'params' && (
              <KVTable label="Query parameter" rows={params.map(([k, v]) => ({ on: true, k, v }))} toggles={false}
                onChange={(rows) => set({ url: joinUrl(base, rows.map((r) => [r.k, r.v]), hash) })} />
            )}
            {tab === 'headers' && (
              <KVTable label="Header" rows={req.headers} onChange={(headers) => set({ headers })} keyPlaceholder="Header" secret={(r) => isSecretName(r.k) || isSecret(r.k, r.v)}
                note={(r) => (r.k && isForbiddenHeader(r.k) ? `Browsers don’t let web pages set ${r.k}; it won’t be sent.` : null)} />
            )}
            {tab === 'auth' && (
              <Stack>
                <Segmented value={a.type} onChange={(t: AuthType) => setAuth({ type: t })} options={[{ value: 'none', label: 'None' }, { value: 'bearer', label: 'Bearer token' }, { value: 'basic', label: 'Basic' }, { value: 'apikey', label: 'API key' }]} />
                {a.type === 'bearer' && <Field label="Token" htmlFor="api-token"><input id="api-token" type="password" autoComplete="off" value={a.token} onChange={(e) => setAuth({ token: e.target.value })} placeholder="{{token}} or paste one" /></Field>}
                {a.type === 'basic' && (
                  <Row>
                    <Field label="Username" htmlFor="api-user"><input id="api-user" autoComplete="off" value={a.user} onChange={(e) => setAuth({ user: e.target.value })} /></Field>
                    <Field label="Password" htmlFor="api-pass"><input id="api-pass" type="password" autoComplete="off" value={a.pass} onChange={(e) => setAuth({ pass: e.target.value })} /></Field>
                  </Row>
                )}
                {a.type === 'apikey' && (
                  <Row>
                    <Field label="Header name" htmlFor="api-kn"><input id="api-kn" value={a.keyName} onChange={(e) => setAuth({ keyName: e.target.value })} /></Field>
                    <Field label="Key" htmlFor="api-kv"><input id="api-kv" type="password" autoComplete="off" value={a.keyValue} onChange={(e) => setAuth({ keyValue: e.target.value })} /></Field>
                  </Row>
                )}
                <Note>Auth only adds a header to the request. {a.type === 'none' ? '' : saveSecrets ? 'It is saved in this browser because you turned on saving credentials.' : 'It isn’t saved: it is gone after a reload unless you turn on saving credentials below.'}</Note>
              </Stack>
            )}
            {tab === 'body' && (
              <Stack>
                <Segmented value={req.bodyType} onChange={(t: BodyType) => set({ bodyType: t })} options={[{ value: 'none', label: 'None' }, { value: 'json', label: 'JSON' }, { value: 'text', label: 'Text' }, { value: 'xml', label: 'XML' }, { value: 'form', label: 'Form' }, { value: 'multipart', label: 'Multipart' }]} />
                {(req.bodyType === 'json' || req.bodyType === 'text' || req.bodyType === 'xml') && (
                  <>
                    <Field label={`${req.bodyType.toUpperCase()} body`} htmlFor="api-body"><textarea id="api-body" className="mono" spellCheck={false} value={req.body} onChange={(e) => set({ body: e.target.value })} /></Field>
                    {req.bodyType === 'json' && (
                      <Row align="center">
                        <Button compact onClick={() => { try { set({ body: JSON.stringify(JSON.parse(req.body), null, 2) }); } catch { /* shown below */ } }}>Format JSON</Button>
                        {req.body.trim() && !built.problems.some((p) => p.startsWith('The JSON')) && <span className="ok">✓ Valid JSON</span>}
                      </Row>
                    )}
                  </>
                )}
                {req.bodyType === 'form' && <KVTable label="Form field" rows={req.form} onChange={(form) => set({ form })} secret={(r) => isSecretName(r.k)} />}
                {req.bodyType === 'multipart' && (
                  <>
                    <KVTable label="Multipart field" rows={req.multipart} onChange={(multipart) => set({ multipart })} secret={(r) => isSecretName(r.k)} />
                    {files.map((f, i) => (
                      <Row key={i} align="center">
                        <input aria-label={`File field ${i + 1} name`} value={f.k} onChange={(e) => setFiles(files.map((x, j) => (j === i ? { ...x, k: e.target.value } : x)))} />
                        <Note>{f.file.name} · {formatBytes(f.file.size)}</Note>
                        <IconButton icon="trash" label={`Remove file ${f.file.name}`} onClick={() => setFiles(files.filter((_, j) => j !== i))} />
                      </Row>
                    ))}
                    <Row align="center">
                      <label className="btn compact">+ Add a file<input type="file" hidden multiple onChange={(e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ''; setFiles([...files, ...fs.map((file) => ({ k: 'file', file }))]); }} /></label>
                      <Note>Files are sent as picked and never saved.</Note>
                    </Row>
                  </>
                )}
                {req.bodyType !== 'none' && !saveSecrets && <Note>Values that look secret, like a password or a token, aren’t saved: they are gone after a reload unless you turn on saving credentials below.</Note>}
                {req.method === 'GET' || req.method === 'HEAD' ? req.bodyType !== 'none' && <Note>{req.method} requests can’t carry a body in a browser. Switch the method to send it.</Note> : null}
              </Stack>
            )}
            {tab === 'vars' && (
              <Stack>
                <Note>Use <code>{'{{name}}'}</code> in the URL, headers, auth or body. Values are swapped in when you send.</Note>
                <KVTable label="Variable" rows={env} onChange={setEnv} secret={(r) => isSecretName(r.k) || isSecret(r.k, r.v)} />
              </Stack>
            )}
            {built.problems.map((p) => <ErrorText key={p}>{p}</ErrorText>)}
            {built.warnings.map((w) => <p key={w} className="note api-warn">{w}</p>)}
          </Stack>
        </Panel>

        <p className="sr-only" role="status" aria-live="polite">{announce}</p>

        {failure && (
          <Panel result className="api-fail">
            <p className="error">{failure.title}</p>
            {failure.points.length > 0 && <ul>{failure.points.map((p) => <li key={p}>{p}</li>)}</ul>}
          </Panel>
        )}
        {res && (
          <Panel result>
            <Stack>
              <Row align="center" className="api-status">
                <span className={`api-code s${String(res.status)[0]}`}>{res.status} {res.statusText}</span>
                <span className="note">{res.ms} ms · {formatBytes(res.size)}{res.type ? ` · ${res.type.split(';')[0]}` : ''}</span>
              </Row>
              {res.redirected && <Note>Followed a redirect to {res.url}.</Note>}
              <Row align="center">
                <Fixed><Segmented value={view} onChange={setView} options={[{ value: 'pretty', label: 'Pretty' }, { value: 'raw', label: 'Raw' }, { value: 'headers', label: `Response headers (${res.headers.length})` }]} /></Fixed>
                {view === 'pretty' && res.isJson && <Field label="Search" htmlFor="api-search" className="api-search"><input id="api-search" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Find in the response" /></Field>}
              </Row>
              {view === 'headers' && (
                <>
                  <dl className="kv api-headers">{res.headers.map(([k, v]) => <div className="u-d-contents" key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
                  <Note>Browsers only show the headers a server exposes to web pages (Access-Control-Expose-Headers).</Note>
                </>
              )}
              {view !== 'headers' && (
                res.image ? <img className="api-img checker" src={res.image} alt="Image returned by the server" />
                : res.text === undefined ? <Row align="center"><Note>Binary response ({formatBytes(res.size)}).</Note><Button icon="download" onClick={() => downloadBlob(res.blob, 'response.bin')}>Download</Button></Row>
                : view === 'pretty' && res.isJson ? <JsonView value={res.json} query={search} />
                : res.text === '' ? <Note>Empty body.</Note>
                : <Output className="api-raw">{view === 'pretty' && res.isJson ? JSON.stringify(res.json, null, 2) : res.text}</Output>
              )}
              {res.text !== undefined && <Row align="center"><CopyButton text={res.isJson && view === 'pretty' ? JSON.stringify(res.json, null, 2) : res.text} label="Copy body" /></Row>}
            </Stack>
          </Panel>
        )}

        <details className="panel api-code-export">
          <summary>Copy as curl or fetch</summary>
          <Stack>
            <Output>{toCurl(built, req, files)}</Output>
            <Row align="center"><CopyButton text={toCurl(built, req, files)} label="Copy curl" /><CopyButton text={toFetchCode(built, req, files)} label="Copy fetch" /></Row>
          </Stack>
        </details>

        <Panel>
          <Stack>
            <Row align="center">
              <h2 className="api-h">History</h2>
              {history.length > 0 && <Fixed push><Button compact icon="trash" onClick={clearHistory}>Clear all</Button></Fixed>}
            </Row>
            <Checkbox label="Save credentials (auth, and values that look secret) in this browser" checked={saveSecrets} onChange={(e) => toggleSecrets(e.target.checked)} />
            {history.length === 0 ? <Note>Requests you send show up here. They are kept in this browser only.</Note> : (
              <ul className="api-history">
                {history.map((h) => (
                  <li key={h.id}>
                    <span className={`api-m m-${h.req.method}`}>{h.req.method}</span>
                    <span className="api-hurl" title={maskedUrl(h.req.url)}>{maskedUrl(h.req.url)}</span>
                    <span className="note">{h.error ? 'failed' : `${h.status} · ${h.ms} ms`}</span>
                    {h.req.headers.filter((x) => x.on && x.k).length > 0 && (
                      <span className="api-hh">{h.req.headers.filter((x) => x.on && x.k).map((x) => `${x.k}: ${!x.v && isSecretName(x.k) ? '•••• (not saved)' : mask(x.k, x.v)}`).join(' · ')}</span>
                    )}
                    <span className="api-hact">
                      <Button compact onClick={() => load(h, false)}>Load</Button>
                      <Button compact onClick={() => load(h, true)} aria-label={`Run again: ${h.req.method} ${maskedUrl(h.req.url)}`}>Run again</Button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Stack>
        </Panel>
      </Stack>
    </div>
  );
}
