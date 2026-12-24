import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Checkbox, CopyButton, ErrorText, Field, Fixed, IconButton, Note, Output, Panel, Row, Segmented, Stack, downloadBlob, formatBytes } from '../../components/ds';
import JsonView from '../../components/JsonView';
import KVTable from '../../components/KVTable';
import NetworkNote from '../../components/NetworkNote';
import { tu } from '../../components/ui';
import { messages } from '../../i18n';
import en from '../../i18n/en/api-tester';
import { parseExact } from '../../lib/json-exact';
import {
  METHODS, STATUS_TEXT, build, emptyAuth, emptyReq, explainFailure, fromCurl, isForbiddenHeader, isSecret, isSecretName, joinUrl, mask, maskedUrl, splitUrl, stripEnv, stripItem, stripSecrets, toCurl, toFetchCode,
  type ApiReq, type AuthType, type BodyType, type FetchProblem, type HistoryItem, type KV, type Method, type MultipartFile,
} from '../../lib/api-request';

const t = messages('api-tester', en);

const CURL_HINT = "curl -X POST https://… -H 'Content-Type: application/json' -d '{…}'";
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
  if (!req || !built) return <Note>{tu('toolLoading')}</Note>;

  const set = (patch: Partial<ApiReq>) => setReq({ ...req, ...patch });
  const { base, params, hash } = splitUrl(req.url);

  const send = async (r: ApiReq = req, attached: MultipartFile[] = files) => {
    const b = r === req && attached === files ? built : build(r, env, attached);
    if (b.problems.length || busy) return;
    abort.current?.abort();
    const ctrl = new AbortController();
    abort.current = ctrl;
    setBusy(true); setRes(null); setFailure(null); setSearch(''); setAnnounce(t('sending'));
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
        else if (/json/i.test(type) || /^\s*[[{]/.test(text)) { try { json = parseExact(text); isJson = true; } catch { /* not JSON */ } }
      }
      const r2: Res = { status: response.status, statusText: response.statusText || STATUS_TEXT[response.status] || '', ms, size: buf.byteLength, url: response.url, redirected: response.redirected, headers: [...response.headers], type, text, json, isJson, blob, image };
      setRes(r2);
      setView(isJson || text !== undefined || image ? 'pretty' : 'headers');
      setAnnounce(t('said', { status: `${r2.status} ${r2.statusText}`.trim(), ms: String(ms), size: formatBytes(r2.size) }));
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
      setFailure({ title: t('incomplete'), points: [t('incompleteWhy')] });
      setAnnounce(t('incomplete'));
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
    { value: 'params', label: params.length ? t('paramsCount', { n: params.length }) : t('params') },
    { value: 'headers', label: on(req.headers) ? t('headersCount', { n: on(req.headers) }) : t('headers') },
    { value: 'auth', label: req.auth.type === 'none' ? t('auth') : `${t('auth')} •` },
    { value: 'body', label: req.bodyType === 'none' ? t('body') : `${t('body')} •` },
    { value: 'vars', label: on(env) ? t('variablesCount', { n: on(env) }) : t('variables') },
  ];
  const a = req.auth;
  const setAuth = (patch: Partial<typeof a>) => set({ auth: { ...a, ...patch } });

  return (
    <div className="api" onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); send(); } }}>
      <Stack>
        <Row align="end" className="api-bar">
          <Fixed>
            <label htmlFor="api-method" className="sr-only">{t('method')}</label>
            <select id="api-method" className="api-method" value={req.method} onChange={(e) => set({ method: e.target.value as Method })}>
              {METHODS.map((m) => <option key={m}>{m}</option>)}
            </select>
          </Fixed>
          <Field label="URL" htmlFor="api-url" className="api-url">
            <input id="api-url" type="url" inputMode="url" spellCheck={false} autoComplete="off" placeholder={t('urlHint', { example: 'https://api.example.com/items', variable: '{{baseUrl}}/items' })} value={req.url} onChange={(e) => set({ url: e.target.value })} />
          </Field>
          <Fixed>
            {busy
              ? <Button onClick={() => abort.current?.abort()}>{tu('cancel')}</Button>
              : <Button variant="primary" icon="arrowRight" disabled={built.problems.length > 0} onClick={() => send()} title={t('sendTitle', { keys: 'Ctrl+Enter' })}>{t('send')}</Button>}
          </Fixed>
        </Row>
        <NetworkNote />
        <Row align="center">
          <Button compact onClick={() => setCurlOpen(!curlOpen)} aria-expanded={curlOpen}>{t('importCurl')}</Button>
          <Button compact variant="ghost" onClick={() => { setReq(emptyReq()); setFiles([]); setRes(null); setFailure(null); }}>{t('newRequest')}</Button>
        </Row>
        {curlOpen && (
          <Panel>
            <Stack>
              <Field label={t('pasteCurl')} htmlFor="api-curl"><textarea id="api-curl" className="mono" value={curlText} onChange={(e) => setCurlText(e.target.value)} placeholder={CURL_HINT} /></Field>
              <Row align="center"><Button variant="primary" onClick={importCurl} disabled={!curlText.trim()}>{t('import')}</Button></Row>
              <ErrorText>{curlMsg.err}</ErrorText>
              {curlMsg.warn?.map((w) => <Note key={w}>{w}</Note>)}
            </Stack>
          </Panel>
        )}

        <Panel>
          <Stack>
            <div className="api-tabs"><Segmented value={tab} onChange={setTab} options={tabs} /></div>
            {tab === 'params' && (
              <KVTable label={t('queryParameter')} rows={params.map(([k, v]) => ({ on: true, k, v }))} toggles={false}
                onChange={(rows) => set({ url: joinUrl(base, rows.map((r) => [r.k, r.v]), hash) })} />
            )}
            {tab === 'headers' && (
              <KVTable label={t('header')} rows={req.headers} onChange={(headers) => set({ headers })} keyPlaceholder={t('header')} secret={(r) => isSecretName(r.k) || isSecret(r.k, r.v)}
                note={(r) => (r.k && isForbiddenHeader(r.k) ? t('forbidden', { name: r.k.trim() }) : null)} />
            )}
            {tab === 'auth' && (
              <Stack>
                <Segmented value={a.type} onChange={(type: AuthType) => setAuth({ type })} options={[{ value: 'none', label: t('none') }, { value: 'bearer', label: t('bearer') }, { value: 'basic', label: t('basic') }, { value: 'apikey', label: t('apiKey') }]} />
                {a.type === 'bearer' && <Field label={t('token')} htmlFor="api-token"><input id="api-token" type="password" autoComplete="off" value={a.token} onChange={(e) => setAuth({ token: e.target.value })} placeholder={t('tokenHint', { variable: '{{token}}' })} /></Field>}
                {a.type === 'basic' && (
                  <Row>
                    <Field label={t('username')} htmlFor="api-user"><input id="api-user" autoComplete="off" value={a.user} onChange={(e) => setAuth({ user: e.target.value })} /></Field>
                    <Field label={t('password')} htmlFor="api-pass"><input id="api-pass" type="password" autoComplete="off" value={a.pass} onChange={(e) => setAuth({ pass: e.target.value })} /></Field>
                  </Row>
                )}
                {a.type === 'apikey' && (
                  <Row>
                    <Field label={t('headerName')} htmlFor="api-kn"><input id="api-kn" value={a.keyName} onChange={(e) => setAuth({ keyName: e.target.value })} /></Field>
                    <Field label={t('key')} htmlFor="api-kv"><input id="api-kv" type="password" autoComplete="off" value={a.keyValue} onChange={(e) => setAuth({ keyValue: e.target.value })} /></Field>
                  </Row>
                )}
                <Note>{t(a.type === 'none' ? 'authNote' : saveSecrets ? 'authSaved' : 'authNotSaved')}</Note>
              </Stack>
            )}
            {tab === 'body' && (
              <Stack>
                <Segmented value={req.bodyType} onChange={(bodyType: BodyType) => set({ bodyType })} options={[{ value: 'none', label: t('none') }, { value: 'json', label: 'JSON' }, { value: 'text', label: t('text') }, { value: 'xml', label: 'XML' }, { value: 'form', label: t('form') }, { value: 'multipart', label: t('multipart') }]} />
                {(req.bodyType === 'json' || req.bodyType === 'text' || req.bodyType === 'xml') && (
                  <>
                    <Field label={req.bodyType === 'text' ? t('textBody') : t('bodyOf', { format: req.bodyType.toUpperCase() })} htmlFor="api-body"><textarea id="api-body" className="mono" spellCheck={false} value={req.body} onChange={(e) => set({ body: e.target.value })} /></Field>
                    {req.bodyType === 'json' && (
                      <Row align="center">
                        <Button compact onClick={() => { try { set({ body: JSON.stringify(parseExact(req.body), null, 2) }); } catch { /* shown below */ } }}>{t('formatJson')}</Button>
                        {req.body.trim() && !built.badJson && <span className="ok">✓ {t('validJson')}</span>}
                      </Row>
                    )}
                  </>
                )}
                {req.bodyType === 'form' && <KVTable label={t('formField')} rows={req.form} onChange={(form) => set({ form })} secret={(r) => isSecretName(r.k)} />}
                {req.bodyType === 'multipart' && (
                  <>
                    <KVTable label={t('multipartField')} rows={req.multipart} onChange={(multipart) => set({ multipart })} secret={(r) => isSecretName(r.k)} />
                    {files.map((f, i) => (
                      <Row key={i} align="center">
                        <input aria-label={t('fileName', { n: i + 1 })} value={f.k} onChange={(e) => setFiles(files.map((x, j) => (j === i ? { ...x, k: e.target.value } : x)))} />
                        <Note>{f.file.name} · {formatBytes(f.file.size)}</Note>
                        <IconButton icon="trash" label={t('removeFile', { name: f.file.name })} onClick={() => setFiles(files.filter((_, j) => j !== i))} />
                      </Row>
                    ))}
                    <Row align="center">
                      <label className="btn compact">{t('addFile')}<input type="file" hidden multiple onChange={(e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ''; setFiles([...files, ...fs.map((file) => ({ k: 'file', file }))]); }} /></label>
                      <Note>{t('filesNote')}</Note>
                    </Row>
                  </>
                )}
                {req.bodyType !== 'none' && !saveSecrets && <Note>{t('bodyNotSaved')}</Note>}
                {req.method === 'GET' || req.method === 'HEAD' ? req.bodyType !== 'none' && <Note>{t('noBody', { method: req.method })}</Note> : null}
              </Stack>
            )}
            {tab === 'vars' && (
              <Stack>
                <Note>{t.rich('variablesNote', { code: (c) => <code>{c}</code> }, { variable: '{{name}}' })}</Note>
                <KVTable label={t('variable')} rows={env} onChange={setEnv} secret={(r) => isSecretName(r.k) || isSecret(r.k, r.v)} />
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
                <span className="note">{t('ms', { time: String(res.ms) })} · {formatBytes(res.size)}{res.type ? ` · ${res.type.split(';')[0]}` : ''}</span>
              </Row>
              {res.redirected && <Note className="break">{t('redirected', { address: res.url })}</Note>}
              <Row align="center">
                <Fixed><Segmented value={view} onChange={setView} options={[{ value: 'pretty', label: t('pretty') }, { value: 'raw', label: t('raw') }, { value: 'headers', label: t('responseHeaders', { n: res.headers.length }) }]} /></Fixed>
                {view === 'pretty' && res.isJson && <Field label={t('search')} htmlFor="api-search" className="api-search"><input id="api-search" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('searchHint')} /></Field>}
              </Row>
              {view === 'headers' && (
                <>
                  <dl className="kv api-headers">{res.headers.map(([k, v]) => <div className="u-d-contents" key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
                  <Note>{t('exposed', { header: 'Access-Control-Expose-Headers' })}</Note>
                </>
              )}
              {view !== 'headers' && (
                res.image ? <img className="api-img checker" src={res.image} alt={t('imageAlt')} />
                : res.text === undefined ? <Row align="center"><Note>{t('binary', { size: formatBytes(res.size) })}</Note><Button icon="download" onClick={() => downloadBlob(res.blob, `${t('responseFile')}.bin`)}>{tu('download')}</Button></Row>
                : view === 'pretty' && res.isJson ? <JsonView value={res.json} query={search} />
                : res.text === '' ? <Note>{t('emptyBody')}</Note>
                : <Output className="api-raw">{view === 'pretty' && res.isJson ? JSON.stringify(res.json, null, 2) : res.text}</Output>
              )}
              {res.text !== undefined && <Row align="center"><CopyButton text={res.isJson && view === 'pretty' ? JSON.stringify(res.json, null, 2) : res.text} label={t('copyBody')} /></Row>}
            </Stack>
          </Panel>
        )}

        <details className="panel api-code-export">
          <summary>{t('copyAs')}</summary>
          <Stack>
            <Output>{toCurl(built, req, files)}</Output>
            <Row align="center"><CopyButton text={toCurl(built, req, files)} label={t('copyCurl')} /><CopyButton text={toFetchCode(built, req, files)} label={t('copyFetch')} /></Row>
          </Stack>
        </details>

        <Panel>
          <Stack>
            <Row align="center">
              <h2 className="api-h">{t('history')}</h2>
              {history.length > 0 && <Fixed push><Button compact icon="trash" onClick={clearHistory}>{t('clearAll')}</Button></Fixed>}
            </Row>
            <Checkbox label={t('saveSecrets')} checked={saveSecrets} onChange={(e) => toggleSecrets(e.target.checked)} />
            {history.length === 0 ? <Note>{t('noHistory')}</Note> : (
              <ul className="api-history">
                {history.map((h) => (
                  <li key={h.id}>
                    <span className={`api-m m-${h.req.method}`}>{h.req.method}</span>
                    <span className="api-hurl" title={maskedUrl(h.req.url)}>{maskedUrl(h.req.url)}</span>
                    <span className="note">{h.error ? t('failed') : `${h.status} · ${t('ms', { time: String(h.ms) })}`}</span>
                    {h.req.headers.filter((x) => x.on && x.k).length > 0 && (
                      <span className="api-hh">{h.req.headers.filter((x) => x.on && x.k).map((x) => `${x.k}: ${!x.v && isSecretName(x.k) ? `•••• ${t('notSaved')}` : mask(x.k, x.v)}`).join(' · ')}</span>
                    )}
                    <span className="api-hact">
                      <Button compact onClick={() => load(h, false)}>{t('load')}</Button>
                      <Button compact onClick={() => load(h, true)} aria-label={t('runAgainThis', { request: `${h.req.method} ${maskedUrl(h.req.url)}` })}>{t('runAgain')}</Button>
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
