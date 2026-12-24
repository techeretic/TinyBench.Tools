import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button, Checkbox, CopyButton, downloadBlob, ErrorText, Field, Fixed, Meter, Note, Panel, Row, Segmented, Stack } from '../../components/ds';
import JsonView from '../../components/JsonView';
import KVTable from '../../components/KVTable';
import NetworkNote from '../../components/NetworkNote';
import SchemaForm, { clean, initialValue, missingRequired, type Schema } from '../../components/SchemaForm';
import type { KV } from '../../lib/api-request';
import { McpClient, McpError, explainConnect, expandTemplate, templateVars, type InitResult, type LogEntry, type RpcMessage, type Transport } from '../../lib/mcp';
import { toolsConfig } from '../../config';

const RECENT = 'pa:mcp:recent';
/** Remembered tokens, each under the server it is for. */
const TOKENS = 'pa:mcp:tokens';
/** Before: one token, filled in for every server. */
const OLD_TOKEN = 'pa:mcp:token';
const LEVELS = ['debug', 'info', 'notice', 'warning', 'error', 'critical', 'alert', 'emergency'];

interface Tool { name: string; title?: string; description?: string; inputSchema?: Schema; annotations?: Record<string, unknown> }
interface Resource { uri: string; name?: string; title?: string; description?: string; mimeType?: string }
interface Template { uriTemplate: string; name?: string; title?: string; description?: string; mimeType?: string }
interface Prompt { name: string; title?: string; description?: string; arguments?: { name: string; description?: string; required?: boolean }[] }
interface Content { type: string; text?: string; data?: string; mimeType?: string; resource?: { uri: string; text?: string; blob?: string; mimeType?: string }; uri?: string; name?: string }
type Tab = 'tools' | 'resources' | 'prompts' | 'activity' | 'log';
interface Outcome { busy?: boolean; progress?: { progress: number; total?: number; message?: string }; result?: unknown; error?: string; ms?: number }

const read = <T,>(k: string, d: T): T => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } };

/** The address without what can hold a secret: a user name, a password, and anything after "?" or "#". */
function bare(u: string) {
  try {
    const x = new URL(u);
    if (!x.search && !x.hash && !x.username && !x.password) return u;
    x.search = ''; x.hash = ''; x.username = ''; x.password = '';
    return x.href;
  } catch { return u; }
}
/** Which server a token is for. */
const server = (u: string) => { try { const x = new URL(u.trim()); return x.origin + x.pathname; } catch { return ''; } };
const tokens = () => read<Record<string, string>>(TOKENS, {});
function keepToken(u: string, token: string) {
  const all = tokens();
  if (token) all[server(u)] = token; else delete all[server(u)];
  if (Object.keys(all).length) localStorage.setItem(TOKENS, JSON.stringify(all)); else localStorage.removeItem(TOKENS);
}

export default function McpTester() {
  const [url, setUrl] = useState('');
  const [transport, setTransport] = useState<Transport>('http');
  const [headers, setHeaders] = useState<KV[]>([]);
  const [token, setToken] = useState('');
  const [remember, setRemember] = useState(false);
  const [recent, setRecent] = useState<string[]>([]);
  const [state, setState] = useState<'idle' | 'connecting' | 'connected'>('idle');
  const [info, setInfo] = useState<InitResult | null>(null);
  const [connectErr, setConnectErr] = useState<string[]>([]);
  const [tab, setTab] = useState<Tab>('tools');
  const [tools, setTools] = useState<Tool[]>([]);
  const [resources, setResources] = useState<Resource[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [prompts, setPrompts] = useState<Prompt[]>([]);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [activity, setActivity] = useState<RpcMessage[]>([]);
  const [level, setLevel] = useState('info');
  const [announce, setAnnounce] = useState('');
  const client = useRef<McpClient | null>(null);

  useEffect(() => {
    const before = read<string[]>(RECENT, []);
    const r = [...new Set(before.map(bare))];
    if (r.join() !== before.join()) localStorage.setItem(RECENT, JSON.stringify(r));
    setRecent(r);
    // The old single token was saved together with the server at the top of the list, so it is that one's.
    const old = localStorage.getItem(OLD_TOKEN);
    if (old && r[0]) keepToken(r[0], old);
    localStorage.removeItem(OLD_TOKEN);
    if (r[0]) changeUrl(r[0]);
    return () => client.current?.close();
  }, []);

  /** The token that was filled in from storage, as opposed to typed. */
  const filled = useRef('');
  /** A remembered token follows its server: it is filled in for that one and cleared for any other. */
  function changeUrl(u: string) {
    setUrl(u);
    if (token && token !== filled.current) return; // typed by the user
    const t = tokens()[server(u)] ?? '';
    if (!t && !filled.current) return;
    filled.current = t;
    setToken(t); setRemember(!!t);
  }

  const caps = (info?.capabilities ?? {}) as Record<string, Record<string, unknown> | undefined>;

  const refresh = async (c: McpClient, which: ('tools' | 'resources' | 'prompts')[] = ['tools', 'resources', 'prompts']) => {
    const cap = (c.init?.capabilities ?? {}) as Record<string, unknown>;
    const jobs: Promise<unknown>[] = [];
    if (which.includes('tools') && cap.tools) jobs.push(c.listAll<Tool>('tools/list', 'tools').then(setTools));
    if (which.includes('resources') && cap.resources) {
      jobs.push(c.listAll<Resource>('resources/list', 'resources').then(setResources));
      jobs.push(c.listAll<Template>('resources/templates/list', 'resourceTemplates').then(setTemplates).catch(() => setTemplates([])));
    }
    if (which.includes('prompts') && cap.prompts) jobs.push(c.listAll<Prompt>('prompts/list', 'prompts').then(setPrompts));
    await Promise.allSettled(jobs);
  };

  const connect = async () => {
    client.current?.close();
    setState('connecting'); setConnectErr([]); setInfo(null); setTools([]); setResources([]); setTemplates([]); setPrompts([]); setLog([]); setActivity([]);
    const hs: [string, string][] = headers.filter((h) => h.on && h.k.trim()).map((h) => [h.k.trim(), h.v]);
    if (token.trim()) hs.push(['Authorization', `Bearer ${token.trim()}`]);
    const c = new McpClient({
      url: url.trim(), transport, headers: hs,
      onLog: (e) => setLog((l) => (l.length > 2000 ? [...l.slice(-1500), e] : [...l, e])),
      onNotification: (m) => {
        setActivity((a) => [m, ...a].slice(0, 500));
        const kind = m.method?.match(/^notifications\/(tools|resources|prompts)\/list_changed$/)?.[1] as 'tools' | 'resources' | 'prompts' | undefined;
        if (kind && client.current) refresh(client.current, [kind]);
      },
      onClose: (reason) => { setState('idle'); setConnectErr([reason]); },
    });
    client.current = c;
    try {
      const init = await c.connect();
      setInfo(init); setState('connected');
      setAnnounce(`Connected to ${init.serverInfo?.title || init.serverInfo?.name || 'the server'}.`);
      const r = [bare(url.trim()), ...recent.filter((u) => u !== bare(url.trim()))].slice(0, 8);
      setRecent(r); localStorage.setItem(RECENT, JSON.stringify(r));
      keepToken(url, remember ? token : '');
      filled.current = remember ? token : '';
      await refresh(c);
      const cap = init.capabilities ?? {};
      setTab(cap.tools ? 'tools' : cap.resources ? 'resources' : cap.prompts ? 'prompts' : 'log');
    } catch (e) {
      c.close();
      setState('idle');
      setConnectErr(explainConnect(e, url.trim()));
      setAnnounce('Could not connect.');
    }
  };

  const disconnect = () => { client.current?.close(); client.current = null; setState('idle'); setInfo(null); setAnnounce('Disconnected.'); };

  const setLogLevel = async (l: string) => {
    setLevel(l);
    try { await client.current?.request('logging/setLevel', { level: l }); } catch (e) { setAnnounce((e as Error).message); }
  };

  const tabs: { value: Tab; label: string }[] = [
    ...(caps.tools ? [{ value: 'tools' as Tab, label: `Tools (${tools.length})` }] : []),
    ...(caps.resources ? [{ value: 'resources' as Tab, label: `Resources (${resources.length + templates.length})` }] : []),
    ...(caps.prompts ? [{ value: 'prompts' as Tab, label: `Prompts (${prompts.length})` }] : []),
    { value: 'activity', label: `Activity${activity.length ? ` (${activity.length})` : ''}` },
    { value: 'log', label: `Protocol log (${log.length})` },
  ];

  return (
    <Stack>
      <Panel>
        <Stack>
          <Row align="end">
            <Field label="Server URL" htmlFor="mcp-url" className="mcp-url">
              <input id="mcp-url" type="url" list="mcp-recent" spellCheck={false} autoComplete="off" placeholder="http://localhost:3000/mcp" value={url} disabled={state !== 'idle'} onChange={(e) => changeUrl(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && state === 'idle' && url.trim() && connect()} />
              <datalist id="mcp-recent">{recent.map((u) => <option key={u} value={u} />)}</datalist>
            </Field>
            <Fixed>
              {state === 'connected' ? <Button onClick={disconnect}>Disconnect</Button>
                : <Button variant="primary" disabled={!url.trim() || state === 'connecting'} onClick={connect}>{state === 'connecting' ? 'Connecting…' : 'Connect'}</Button>}
            </Fixed>
          </Row>
          <NetworkNote what="your messages, token and custom headers" />
          {state === 'idle' && (
            <>
              <Row align="center">
                <Fixed><Segmented value={transport} onChange={setTransport} options={[{ value: 'http', label: 'Streamable HTTP' }, { value: 'sse', label: 'HTTP + SSE (legacy)' }]} /></Fixed>
              </Row>
              <Row>
                <Field label="Bearer token (optional)" htmlFor="mcp-token"><input id="mcp-token" type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} /></Field>
                <Checkbox atInput label="Remember the token for this server" checked={remember} onChange={(e) => { setRemember(e.target.checked); if (!e.target.checked) keepToken(url, ''); }} />
              </Row>
              <details className="mcp-more">
                <summary>Custom headers</summary>
                <KVTable label="Header" rows={headers} onChange={setHeaders} />
              </details>
              <Note>Servers that run over stdio can’t be reached from a browser. Put them behind a local HTTP bridge that speaks Streamable HTTP, then connect to its URL.</Note>
              <SandyHelp />
            </>
          )}
        </Stack>
      </Panel>
      <p className="sr-only" role="status" aria-live="polite">{announce}</p>

      {connectErr.length > 0 && (
        <Panel result className="api-fail">
          <p className="error">Could not connect.</p>
          <ul>{connectErr.map((p) => <li key={p}>{p}</li>)}</ul>
        </Panel>
      )}

      {info && (
        <Panel result>
          <Stack>
            <div className="mcp-head">
              <b className="mcp-server">{info.serverInfo?.title || info.serverInfo?.name || 'Server'}</b>
              {info.serverInfo?.version && <span className="note">v{info.serverInfo.version}</span>}
              <span className="note">protocol {info.protocolVersion}</span>
            </div>
            <div className="chips flush">{Object.keys(info.capabilities ?? {}).map((c) => <span key={c} className="chip static">{c}</span>)}</div>
            {info.instructions && <details><summary>Server instructions</summary><p className="mcp-instr">{info.instructions}</p></details>}
          </Stack>
        </Panel>
      )}

      {state === 'connected' && client.current && (
        <Stack>
          <div className="api-tabs"><Segmented value={tab} onChange={setTab} options={tabs} /></div>
          {tab === 'tools' && <ToolsPane tools={tools} client={client.current} />}
          {tab === 'resources' && <ResourcesPane resources={resources} templates={templates} client={client.current} />}
          {tab === 'prompts' && <PromptsPane prompts={prompts} client={client.current} />}
          {tab === 'activity' && (
            <Panel>
              <Stack>
                {caps.logging && (
                  <Field label="Server log level" htmlFor="mcp-level">
                    <select id="mcp-level" value={level} onChange={(e) => setLogLevel(e.target.value)}>{LEVELS.map((l) => <option key={l}>{l}</option>)}</select>
                  </Field>
                )}
                {activity.length === 0 ? <Note>Notifications from the server (log messages, progress, list changes) show up here.</Note> : (
                  <ul className="mcp-activity">
                    {activity.map((m, i) => (
                      <li key={i}>
                        <code>{m.method?.replace(/^notifications\//, '')}</code>
                        {m.method === 'notifications/message'
                          ? <span><b className={`lvl-${String(m.params?.level)}`}>{String(m.params?.level)}</b>{m.params?.logger ? ` [${String(m.params.logger)}]` : ''} {typeof m.params?.data === 'string' ? m.params.data : JSON.stringify(m.params?.data)}</span>
                          : <span className="note">{JSON.stringify(m.params ?? {})}</span>}
                      </li>
                    ))}
                  </ul>
                )}
              </Stack>
            </Panel>
          )}
          {tab === 'log' && <LogPane log={log} />}
        </Stack>
      )}
      {state !== 'connected' && log.length > 0 && <LogPane log={log} />}
    </Stack>
  );
}

/* ---------- Tools ---------- */

function ToolsPane({ tools, client }: { tools: Tool[]; client: McpClient }) {
  const [sel, setSel] = useState(tools[0]?.name ?? '');
  const tool = tools.find((t) => t.name === sel) ?? tools[0];
  if (!tools.length) return <Note>The server lists no tools.</Note>;
  return (
    <div className="mcp-split">
      <ul className="mcp-list" aria-label="Tools">
        {tools.map((t) => (
          <li key={t.name}><button type="button" className={t.name === tool?.name ? 'on' : ''} aria-current={t.name === tool?.name} onClick={() => setSel(t.name)}>
            <b>{t.title || t.name}</b>{t.description && <span>{t.description}</span>}
          </button></li>
        ))}
      </ul>
      {tool && <ToolCall key={tool.name} tool={tool} client={client} />}
    </div>
  );
}

function ToolCall({ tool, client }: { tool: Tool; client: McpClient }) {
  const schema = tool.inputSchema ?? { type: 'object', properties: {} };
  const [args, setArgs] = useState<unknown>(() => initialValue(schema) ?? {});
  const [raw, setRaw] = useState(false);
  const [rawText, setRawText] = useState('{}');
  const [rawErr, setRawErr] = useState('');
  const [out, setOut] = useState<Outcome>({});
  const abort = useRef<AbortController | null>(null);
  const missing = raw ? [] : missingRequired(schema, args);
  const ann = tool.annotations ?? {};

  const call = async () => {
    let a: unknown;
    if (raw) { try { a = JSON.parse(rawText || '{}'); setRawErr(''); } catch (e) { setRawErr((e as Error).message); return; } }
    else a = clean(schema, args);
    const ctrl = new AbortController();
    abort.current = ctrl;
    const t0 = performance.now();
    setOut({ busy: true });
    try {
      const result = await client.request('tools/call', { name: tool.name, arguments: a }, { signal: ctrl.signal, onProgress: (p) => setOut((o) => ({ ...o, progress: p })) });
      setOut({ result, ms: Math.round(performance.now() - t0) });
    } catch (e) {
      setOut({ error: e instanceof McpError && e.code !== undefined ? `${e.message} (code ${e.code})` : (e as Error).message, ms: Math.round(performance.now() - t0) });
    }
  };

  return (
    <Panel>
      <Stack>
        <div>
          <h3 className="mcp-h">{tool.title || tool.name}</h3>
          {tool.title && <code className="note">{tool.name}</code>}
          {tool.description && <p className="mcp-desc">{tool.description}</p>}
          {Object.keys(ann).length > 0 && (
            <div className="chips flush">{Object.entries(ann).filter(([k]) => k !== 'title').map(([k, v]) => <span key={k} className="chip static">{k.replace(/Hint$/, '')}{v === true ? '' : `: ${String(v)}`}</span>)}</div>
          )}
        </div>
        <Row align="center">
          <Fixed><Segmented value={raw ? 'raw' : 'form'} onChange={(v) => { if (v === 'raw') setRawText(JSON.stringify(clean(schema, args) ?? {}, null, 2)); setRaw(v === 'raw'); }} options={[{ value: 'form', label: 'Form' }, { value: 'raw', label: 'Raw JSON' }]} /></Fixed>
        </Row>
        {raw
          ? <Field label="Arguments (JSON)" htmlFor="mcp-raw"><textarea id="mcp-raw" className="mono" value={rawText} onChange={(e) => setRawText(e.target.value)} /></Field>
          : <SchemaForm schema={schema} value={args} onChange={setArgs} idPrefix={`arg-${tool.name}`} />}
        <ErrorText>{rawErr}</ErrorText>
        {missing.length > 0 && <Note>Required: {missing.join(', ')}</Note>}
        <Row align="center">
          {out.busy
            ? <Button onClick={() => abort.current?.abort()}>Cancel</Button>
            : <Button variant="primary" icon="play" disabled={missing.length > 0} onClick={call}>Call {tool.name}</Button>}
          {out.busy && out.progress && (
            <div className="vg-progress"><Meter value={out.progress.total ? out.progress.progress / out.progress.total : 0} label="Progress" /><Note>{out.progress.message ?? `Progress: ${out.progress.progress}${out.progress.total ? ` of ${out.progress.total}` : ''}`}</Note></div>
          )}
          {out.busy && !out.progress && <Note>Waiting for the server…</Note>}
        </Row>
        {out.error && <div className="mcp-result is-error" role="alert"><b>Request failed</b> · {out.ms} ms<p>{out.error}</p></div>}
        {out.result !== undefined && <ToolResult result={out.result as Record<string, unknown>} ms={out.ms} />}
      </Stack>
    </Panel>
  );
}

function ToolResult({ result, ms }: { result: Record<string, unknown>; ms?: number }) {
  const isError = result.isError === true;
  const content = (result.content as Content[]) ?? [];
  return (
    <div className={`mcp-result${isError ? ' is-error' : ''}`} role={isError ? 'alert' : 'status'}>
      <p className="mcp-rhead"><b>{isError ? 'The tool reported an error' : 'Result'}</b> · {ms} ms · {content.length} content block{content.length === 1 ? '' : 's'}</p>
      <Blocks content={content} />
      {result.structuredContent !== undefined && (<><Note>Structured content</Note><JsonView value={result.structuredContent} /></>)}
      <details><summary>Raw result</summary><JsonView value={result} /></details>
    </div>
  );
}

function dataUrl(mime = 'application/octet-stream', b64 = '') { return `data:${mime};base64,${b64}`; }
function b64Blob(b64: string, mime = 'application/octet-stream') { const bin = atob(b64); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new Blob([u], { type: mime }); }

function Blocks({ content }: { content: Content[] }) {
  return (
    <div className="mcp-blocks">
      {content.map((c, i) => {
        let body: ReactNode;
        if (c.type === 'text') body = <TextBlock text={c.text ?? ''} />;
        else if (c.type === 'image') body = <img className="api-img checker" src={dataUrl(c.mimeType, c.data)} alt={`Image from the server (${c.mimeType})`} />;
        else if (c.type === 'audio') body = <audio controls src={dataUrl(c.mimeType, c.data)} />;
        else if (c.type === 'resource' && c.resource) body = <ResourceContents items={[c.resource]} />;
        else if (c.type === 'resource_link') body = <p><code>{c.uri}</code>{c.name ? ` · ${c.name}` : ''}{c.mimeType ? ` · ${c.mimeType}` : ''}</p>;
        else body = <JsonView value={c} />;
        return <div key={i} className="mcp-block"><span className="mcp-btype">{c.type}</span>{body}</div>;
      })}
    </div>
  );
}

function TextBlock({ text }: { text: string }) {
  let json: unknown;
  if (/^\s*[[{]/.test(text)) { try { json = JSON.parse(text); } catch { /* plain text */ } }
  return json !== undefined ? <JsonView value={json} /> : <pre className="output mcp-text">{text}</pre>;
}

function ResourceContents({ items }: { items: { uri: string; text?: string; blob?: string; mimeType?: string }[] }) {
  return (
    <>
      {items.map((r, i) => (
        <div key={i} className="mcp-res">
          <Note><code>{r.uri}</code>{r.mimeType ? ` · ${r.mimeType}` : ''}</Note>
          {r.text !== undefined ? <TextBlock text={r.text} />
            : r.blob && /^image\//.test(r.mimeType ?? '') ? <img className="api-img checker" src={dataUrl(r.mimeType, r.blob)} alt={`Resource ${r.uri}`} />
            : r.blob ? <Button compact icon="download" onClick={() => downloadBlob(b64Blob(r.blob!, r.mimeType), r.uri.split('/').pop() || 'resource.bin')}>Download ({Math.round((r.blob.length * 3) / 4)} bytes)</Button>
            : <Note>Empty.</Note>}
        </div>
      ))}
    </>
  );
}

/* ---------- Resources ---------- */

function ResourcesPane({ resources, templates, client }: { resources: Resource[]; templates: Template[]; client: McpClient }) {
  const [out, setOut] = useState<Outcome & { uri?: string }>({});
  const [vars, setVars] = useState<Record<string, Record<string, string>>>({});
  const readUri = async (uri: string) => {
    const t0 = performance.now();
    setOut({ busy: true, uri });
    try { setOut({ uri, result: await client.request('resources/read', { uri }), ms: Math.round(performance.now() - t0) }); }
    catch (e) { setOut({ uri, error: (e as Error).message }); }
  };
  return (
    <Stack>
      <Panel>
        <Stack>
          {resources.length === 0 && templates.length === 0 && <Note>The server lists no resources.</Note>}
          {resources.length > 0 && (
            <ul className="mcp-rlist" aria-label="Resources">
              {resources.map((r) => (
                <li key={r.uri}>
                  <div><b>{r.title || r.name || r.uri}</b> <code className="note">{r.uri}</code>{r.mimeType && <span className="note"> · {r.mimeType}</span>}{r.description && <Note>{r.description}</Note>}</div>
                  <Button compact onClick={() => readUri(r.uri)} aria-label={`Read ${r.uri}`}>Read</Button>
                </li>
              ))}
            </ul>
          )}
          {templates.map((t) => {
            const names = templateVars(t.uriTemplate);
            const v = vars[t.uriTemplate] ?? {};
            return (
              <fieldset key={t.uriTemplate} className="sf-object">
                <legend>{t.title || t.name || 'Template'} <code className="note">{t.uriTemplate}</code></legend>
                {t.description && <Note>{t.description}</Note>}
                <Row>
                  {names.map((n) => <Field key={n} label={n} htmlFor={`tpl-${t.uriTemplate}-${n}`}><input id={`tpl-${t.uriTemplate}-${n}`} value={v[n] ?? ''} onChange={(e) => setVars({ ...vars, [t.uriTemplate]: { ...v, [n]: e.target.value } })} /></Field>)}
                  <Fixed><Button onClick={() => readUri(expandTemplate(t.uriTemplate, v))} disabled={names.some((n) => !v[n])}>Read</Button></Fixed>
                </Row>
              </fieldset>
            );
          })}
        </Stack>
      </Panel>
      {out.busy && <Note>Reading {out.uri}…</Note>}
      {out.error && <ErrorText>{out.error}</ErrorText>}
      {out.result !== undefined && (
        <Panel result>
          <Stack>
            <p className="mcp-rhead"><b>{out.uri}</b> · {out.ms} ms</p>
            <ResourceContents items={((out.result as { contents?: [] }).contents ?? [])} />
          </Stack>
        </Panel>
      )}
    </Stack>
  );
}

/* ---------- Prompts ---------- */

function PromptsPane({ prompts, client }: { prompts: Prompt[]; client: McpClient }) {
  const [sel, setSel] = useState(prompts[0]?.name ?? '');
  const [args, setArgs] = useState<Record<string, string>>({});
  const [out, setOut] = useState<Outcome>({});
  const p = prompts.find((x) => x.name === sel) ?? prompts[0];
  if (!prompts.length) return <Note>The server lists no prompts.</Note>;
  const missing = (p?.arguments ?? []).filter((a) => a.required && !args[a.name]);
  const get = async () => {
    const t0 = performance.now();
    setOut({ busy: true });
    const a = Object.fromEntries(Object.entries(args).filter(([k, v]) => v !== '' && p.arguments?.some((x) => x.name === k)));
    try { setOut({ result: await client.request('prompts/get', { name: p.name, arguments: a }), ms: Math.round(performance.now() - t0) }); }
    catch (e) { setOut({ error: (e as Error).message }); }
  };
  const messages = ((out.result as { messages?: { role: string; content: Content }[] })?.messages) ?? [];
  return (
    <div className="mcp-split">
      <ul className="mcp-list" aria-label="Prompts">
        {prompts.map((x) => <li key={x.name}><button type="button" className={x.name === p?.name ? 'on' : ''} aria-current={x.name === p?.name} onClick={() => { setSel(x.name); setOut({}); }}><b>{x.title || x.name}</b>{x.description && <span>{x.description}</span>}</button></li>)}
      </ul>
      {p && (
        <Panel>
          <Stack>
            <h3 className="mcp-h">{p.title || p.name}</h3>
            {p.description && <p className="mcp-desc">{p.description}</p>}
            {(p.arguments ?? []).map((a) => (
              <Field key={a.name} label={<>{a.name}{a.required && <span className="sf-req"> *</span>}</>} htmlFor={`pa-${p.name}-${a.name}`} hint={a.description}>
                <input id={`pa-${p.name}-${a.name}`} value={args[a.name] ?? ''} onChange={(e) => setArgs({ ...args, [a.name]: e.target.value })} />
              </Field>
            ))}
            <Row align="center"><Button variant="primary" disabled={missing.length > 0 || out.busy} onClick={get}>Get prompt</Button></Row>
            {out.error && <ErrorText>{out.error}</ErrorText>}
            {messages.length > 0 && (
              <ol className="mcp-msgs">
                {messages.map((m, i) => <li key={i}><span className="mcp-btype">{m.role}</span><Blocks content={[m.content]} /></li>)}
              </ol>
            )}
          </Stack>
        </Panel>
      )}
    </div>
  );
}

/* ---------- Protocol log ---------- */

function LogPane({ log }: { log: LogEntry[] }) {
  const t0 = log[0]?.at ?? 0;
  const label = (e: LogEntry) => e.note ? e.note : e.msg.method ? `${e.msg.method}${e.msg.id !== undefined ? ` #${e.msg.id}` : ''}` : `${e.msg.error ? 'error' : 'result'} #${e.msg.id}`;
  return (
    <Panel>
      <Stack>
        <Row align="center">
          <Note>Every JSON-RPC message, in order. Expand one to see it in full.</Note>
          <Fixed push><Button compact icon="download" disabled={!log.length} onClick={() => downloadBlob(new Blob([JSON.stringify(log, null, 2)], { type: 'application/json' }), `mcp-log-${new Date().toISOString().slice(0, 19).replace(/:/g, '')}.json`)}>Export JSON</Button></Fixed>
        </Row>
        <ol className="mcp-log" aria-label="Protocol log">
          {log.map((e) => (
            <li key={e.n} className={`dir-${e.dir}${e.msg.error ? ' err' : ''}`}>
              <details>
                <summary>
                  <span className="mcp-dir" aria-label={e.dir === 'out' ? 'sent' : 'received'}>{e.dir === 'out' ? '→' : '←'}</span>
                  <span className="mcp-lbl">{label(e)}</span>
                  <span className="note">+{((e.at - t0) / 1000).toFixed(2)}s{e.ms !== undefined ? ` · ${e.ms} ms` : ''}</span>
                </summary>
                <JsonView value={e.msg} />
                <CopyButton text={JSON.stringify(e.msg, null, 2)} />
              </details>
            </li>
          ))}
        </ol>
      </Stack>
    </Panel>
  );
}

/* ---------- Sandy ---------- */

const SANDY_URL = 'https://sandy.prathamesh.dev/';

/** How to try the tester against Sandy, a sandboxed assistant that runs as a stdio MCP server. */
function SandyHelp() {
  return (
    <details className="mcp-more mcp-sandy">
      <summary>Testing Sandy, or another stdio server</summary>
      <div className="mcp-sandy-body">
        <p>
          <a href={SANDY_URL} target="_blank" rel="noopener noreferrer">Sandy</a> is a sandboxed AI assistant that gathers data only through the MCP servers you declare, and it is itself an MCP server: its <code>sandy.*</code> tools (gather, report, status, files…) are what a host model calls.
          This tester is useful in both directions. Sandy gives you a real server with typed tools to try the tester on, and the tester shows you exactly which tools Sandy exposes and every message it sends back, which helps when you are writing or debugging a Sandy configuration.
        </p>
        <ol>
          <li>Install Sandy: <code>npm install -g @pshetye/sandy</code>. That gives you the <code>sandy</code> and <code>sandy-mcp</code> commands, and <code>sandy init</code> writes a starter <code>sandy.json</code> with a demo server. (In Claude Code, Sandy also installs as a plugin that runs in Docker; this tester needs the HTTP mode below.)</li>
          <li>Inside your sandbox, with <code>sandy.json</code> in the working directory, start its MCP server over HTTP and let this site connect: <code>sandy-mcp sandy.json --http 127.0.0.1:7801 --allow-origin {toolsConfig().origin}</code>. Sandy refuses to start outside a sandbox, so run <code>sandy check --config sandy.json</code> first if it exits straight away.</li>
          <li>Connect here to <code>http://127.0.0.1:7801/mcp</code>. If your browser asks whether this site may access devices on your local network, allow it: without that, the browser blocks the connection. Call <code>sandy.status</code> first to see the sandbox and server health, then try <code>sandy.gather</code> or <code>sandy.report</code>. Writes stay refused unless an approval is granted in Sandy.</li>
        </ol>
        <p className="note">Sandy listens only on loopback, so run it on the same machine as this browser. A sandbox that shares the machine’s network works as is; in a container, use host networking, because a published port does not reach the container’s loopback. Add <code>--token-env VAR</code> to require a token, then paste the token above. Other stdio servers still need a stdio-to-Streamable-HTTP bridge: start the server through the bridge and connect to the bridge.</p>
      </div>
    </details>
  );
}
