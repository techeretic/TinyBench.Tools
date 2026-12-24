// A small Model Context Protocol client for the browser (TOOL-57). Hand-written rather than the
// official SDK (decision TOOL-60): it is a few hundred lines, adds no dependency, and every
// JSON-RPC message passes through one place, which the protocol log needs.
//
// Transports:
//   - Streamable HTTP (current spec): POST each message; the reply is JSON or an SSE stream.
//     Session id from the Mcp-Session-Id header; a 404 for that session means re-initialize.
//   - HTTP + SSE (legacy, 2024-11-05): GET opens an event stream whose first "endpoint" event
//     names the URL to POST to; replies arrive on the stream.
import { toolsConfig } from '../config';
import { messages } from '../i18n';
import en from '../i18n/en/mcp-tester';

const t = messages('mcp-tester', en);

export const PROTOCOL_VERSION = '2025-06-18';
export const clientInfo = () => ({ name: `${toolsConfig().siteName} MCP Tester`, version: '1.0.0' });

export type Transport = 'http' | 'sse';
export interface RpcMessage { jsonrpc: '2.0'; id?: number | string; method?: string; params?: Record<string, unknown>; result?: unknown; error?: { code: number; message: string; data?: unknown } }
/** What the tester adds to the log itself; shown with noteText(). */
export type LogNote = 'sessionExpired' | 'unknownResponse';
export const noteText = (note: LogNote) => t(note);
export interface LogEntry { n: number; dir: 'out' | 'in'; at: number; msg: RpcMessage; /** ms from the request, for responses. */ ms?: number; note?: LogNote }

export interface InitResult {
  protocolVersion: string;
  serverInfo?: { name?: string; title?: string; version?: string };
  capabilities?: Record<string, unknown>;
  instructions?: string;
}

export class McpError extends Error {
  constructor(message: string, readonly code?: number, readonly data?: unknown, readonly kind: 'rpc' | 'http' | 'network' | 'cancelled' = 'rpc') { super(message); }
}

interface Pending { resolve: (v: unknown) => void; reject: (e: Error) => void; sent: number; onProgress?: (p: { progress: number; total?: number; message?: string }) => void; method: string }

export interface McpOptions {
  url: string;
  transport: Transport;
  headers: [string, string][];
  onLog: (e: LogEntry) => void;
  /** Any server notification (logging, progress, list_changed…). */
  onNotification?: (m: RpcMessage) => void;
  /** The session ended and could not be re-established, or the SSE stream closed. */
  onClose?: (reason: string) => void;
}

export class McpClient {
  private nextId = 1;
  private n = 0;
  private pending = new Map<number | string, Pending>();
  private session = '';
  private postUrl = '';
  private stream: AbortController | null = null;
  private negotiated = PROTOCOL_VERSION;
  init: InitResult | null = null;
  closed = false;

  constructor(private o: McpOptions) {}

  private log(dir: 'out' | 'in', msg: RpcMessage, extra: Partial<LogEntry> = {}) {
    this.o.onLog({ n: ++this.n, dir, at: Date.now(), msg, ...extra });
  }

  private headers(json = true): Record<string, string> {
    const h: Record<string, string> = Object.fromEntries(this.o.headers);
    if (json) h['Content-Type'] = 'application/json';
    h['Accept'] = 'application/json, text/event-stream';
    if (this.session) h['Mcp-Session-Id'] = this.session;
    if (this.init) h['MCP-Protocol-Version'] = this.negotiated;
    return h;
  }

  /* ---------- Connecting ---------- */

  async connect(): Promise<InitResult> {
    if (this.o.transport === 'sse') await this.openLegacyStream();
    return this.initialize();
  }

  private async initialize(): Promise<InitResult> {
    this.init = null;
    const res = (await this.request('initialize', {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: { roots: { listChanged: false } },
      clientInfo: clientInfo(),
    })) as InitResult;
    this.negotiated = res.protocolVersion || PROTOCOL_VERSION;
    this.init = res;
    await this.notify('notifications/initialized');
    if (this.o.transport === 'http') this.openServerStream();
    return res;
  }

  /** Streamable HTTP: optional GET stream for messages the server sends on its own. */
  private async openServerStream() {
    this.stream?.abort();
    const ctrl = new AbortController();
    this.stream = ctrl;
    try {
      const res = await fetch(this.o.url, { method: 'GET', headers: this.headers(false), signal: ctrl.signal, credentials: 'omit', cache: 'no-store' });
      if (!res.ok || !/text\/event-stream/i.test(res.headers.get('content-type') ?? '')) return; // 405 etc: the server doesn't offer one
      await this.readSse(res, () => {});
    } catch { /* aborted or unsupported: fine */ }
  }

  private async openLegacyStream() {
    const ctrl = new AbortController();
    this.stream = ctrl;
    let res: Response;
    try {
      res = await fetch(this.o.url, { method: 'GET', headers: { ...Object.fromEntries(this.o.headers), Accept: 'text/event-stream' }, signal: ctrl.signal, credentials: 'omit', cache: 'no-store' });
    } catch (e) { throw new McpError((e as Error).message, undefined, undefined, 'network'); }
    if (!res.ok) throw new McpError(t('noStream', { status: `${res.status} ${res.statusText}`.trim() }), res.status, undefined, 'http');
    await new Promise<void>((resolve, reject) => {
      const none = () => reject(new McpError(t('noEndpoint'), undefined, undefined, 'http'));
      const late = setTimeout(none, 10000);
      this.readSse(res, (event, data) => {
        if (event !== 'endpoint') return;
        clearTimeout(late);
        const to = new URL(data.trim(), this.o.url);
        // Every message goes there with the token and headers, so it must be the server the user named.
        if (to.origin !== new URL(this.o.url).origin) {
          reject(new McpError(t('otherSite', { site: to.origin }), undefined, undefined, 'http'));
          ctrl.abort();
          return;
        }
        this.postUrl = to.href;
        resolve();
      }).then(() => {
        if (this.closed) return;
        if (!this.postUrl) { clearTimeout(late); return none(); }
        // No answer can arrive any more.
        for (const p of this.pending.values()) p.reject(new McpError(t('streamClosed'), undefined, undefined, 'http'));
        this.pending.clear();
        if (this.init) this.o.onClose?.(t('streamClosed'));
      }).catch(() => {});
    });
  }

  close() {
    this.closed = true;
    this.stream?.abort();
    for (const p of this.pending.values()) p.reject(new McpError(t('disconnected'), undefined, undefined, 'cancelled'));
    this.pending.clear();
    if (this.session && this.o.transport === 'http') {
      fetch(this.o.url, { method: 'DELETE', headers: this.headers(false), credentials: 'omit' }).catch(() => {});
    }
  }

  /* ---------- Messages ---------- */

  async notify(method: string, params?: Record<string, unknown>) {
    const msg: RpcMessage = { jsonrpc: '2.0', method, ...(params ? { params } : {}) };
    this.log('out', msg);
    await this.post(msg);
  }

  request(method: string, params?: Record<string, unknown>, opts: { signal?: AbortSignal; onProgress?: Pending['onProgress'] } = {}): Promise<unknown> {
    const id = this.nextId++;
    const p: Record<string, unknown> = { ...(params ?? {}) };
    if (opts.onProgress) p._meta = { ...((p._meta as object) ?? {}), progressToken: `p${id}` };
    const msg: RpcMessage = { jsonrpc: '2.0', id, method, ...(Object.keys(p).length || params ? { params: p } : {}) };
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, sent: performance.now(), onProgress: opts.onProgress, method });
      opts.signal?.addEventListener('abort', () => {
        if (!this.pending.has(id)) return;
        this.pending.delete(id);
        this.notify('notifications/cancelled', { requestId: id, reason: 'Cancelled by the user' }).catch(() => {}); // text-ok: goes to the server
        reject(new McpError(t('cancelled'), undefined, undefined, 'cancelled'));
      });
      this.log('out', msg);
      this.post(msg, true).catch((e) => { if (this.pending.delete(id)) reject(e); });
    });
  }

  private async post(msg: RpcMessage, retry = false): Promise<void> {
    const url = this.o.transport === 'sse' ? this.postUrl : this.o.url;
    let res: Response;
    try {
      res = await fetch(url, { method: 'POST', headers: this.headers(), body: JSON.stringify(msg), credentials: 'omit', cache: 'no-store' });
    } catch (e) { throw new McpError((e as Error).message, undefined, undefined, 'network'); }

    if (this.o.transport === 'http') {
      const sid = res.headers.get('mcp-session-id');
      if (sid && msg.method === 'initialize') this.session = sid;
      // The server forgot our session: start a new one, then resend this message once.
      if (res.status === 404 && this.session && msg.method !== 'initialize' && retry) {
        this.log('in', { jsonrpc: '2.0' }, { note: 'sessionExpired' }); // text-ok: an id
        this.session = '';
        await this.initialize();
        return this.post(msg, false);
      }
    }
    if (res.status === 202 || res.status === 204) return;
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      let rpc: RpcMessage | null = null;
      try { rpc = JSON.parse(text); } catch { /* not JSON */ }
      if (rpc && (rpc.error || rpc.result !== undefined) && rpc.id !== undefined) { this.receive(rpc); return; }
      throw new McpError(`HTTP ${res.status} ${res.statusText}${text ? `: ${text.slice(0, 300)}` : ''}`, res.status, undefined, 'http');
    }
    const type = res.headers.get('content-type') ?? '';
    if (/text\/event-stream/i.test(type)) { await this.readSse(res, () => {}); return; }
    const text = await res.text();
    if (!text.trim()) return;
    let body: unknown;
    try { body = JSON.parse(text); } catch { throw new McpError(t('notJson', { text: text.slice(0, 200) }), undefined, undefined, 'http'); }
    for (const m of Array.isArray(body) ? body : [body]) this.receive(m as RpcMessage);
  }

  /** Reads a text/event-stream body; "message" events (or unnamed ones) carry JSON-RPC. */
  private async readSse(res: Response, onEvent: (event: string, data: string) => void) {
    const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
    let buf = '';
    let event = '';
    let data: string[] = [];
    const dispatch = () => {
      if (!data.length) { event = ''; return; }
      const d = data.join('\n');
      const ev = event || 'message';
      event = ''; data = [];
      onEvent(ev, d);
      if (ev === 'message') { try { this.receive(JSON.parse(d)); } catch { /* ignore junk */ } }
    };
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += value;
      let i: number;
      while ((i = buf.search(/\r?\n/)) >= 0) {
        const line = buf.slice(0, i);
        buf = buf.slice(buf[i] === '\r' ? i + 2 : i + 1);
        if (line === '') dispatch();
        else if (line.startsWith(':')) continue;
        else {
          const c = line.indexOf(':');
          const field = c < 0 ? line : line.slice(0, c);
          const val = c < 0 ? '' : line.slice(c + 1).replace(/^ /, '');
          if (field === 'event') event = val;
          else if (field === 'data') data.push(val);
        }
      }
    }
    dispatch();
  }

  private receive(m: RpcMessage) {
    if (!m || typeof m !== 'object') return;
    // A response to one of ours
    if (m.id !== undefined && m.method === undefined) {
      const p = this.pending.get(m.id);
      this.log('in', m, p ? { ms: Math.round(performance.now() - p.sent) } : { note: 'unknownResponse' }); // text-ok: an id
      if (!p) return;
      this.pending.delete(m.id);
      if (m.error) p.reject(new McpError(m.error.message || t('error'), m.error.code, m.error.data));
      else p.resolve(m.result);
      return;
    }
    this.log('in', m);
    // A request from the server
    if (m.id !== undefined && m.method) {
      const reply = (body: Partial<RpcMessage>) => { const r = { jsonrpc: '2.0' as const, id: m.id, ...body }; this.log('out', r); this.post(r).catch(() => {}); };
      if (m.method === 'ping') reply({ result: {} });
      else if (m.method === 'roots/list') reply({ result: { roots: [] } });
      else reply({ error: { code: -32601, message: `This client doesn’t support ${m.method}` } }); // text-ok: goes to the server
      return;
    }
    // A notification
    if (m.method === 'notifications/progress') {
      const token = String(m.params?.progressToken ?? '');
      const p = this.pending.get(Number(token.replace(/^p/, '')));
      p?.onProgress?.(m.params as { progress: number; total?: number; message?: string });
    }
    this.o.onNotification?.(m);
  }

  /** Every page of a list method, following nextCursor. */
  async listAll<T>(method: string, key: string, max = 50): Promise<T[]> {
    const out: T[] = [];
    let cursor: string | undefined;
    for (let i = 0; i < max; i++) {
      const r = (await this.request(method, cursor ? { cursor } : {})) as Record<string, unknown>;
      out.push(...((r[key] as T[]) ?? []));
      cursor = r.nextCursor as string | undefined;
      if (!cursor) break;
    }
    return out;
  }
}

/** Expand a level-1 URI template: {name} → value (encoded), {+name} reserved. */
export function expandTemplate(tpl: string, vars: Record<string, string>) {
  return tpl.replace(/\{([+#./;?&]?)([^}]+)\}/g, (_, op: string, names: string) => {
    const vals = names.split(',').map((n) => vars[n.trim()] ?? '');
    const join = (enc: (s: string) => string, sep = ',') => vals.map(enc).join(sep);
    if (op === '+' || op === '#') return (op === '#' ? '#' : '') + join(encodeURI);
    if (op === '?' || op === '&') return op + names.split(',').map((n, i) => `${n.trim()}=${encodeURIComponent(vals[i])}`).join('&');
    if (op === '/') return '/' + join(encodeURIComponent, '/');
    if (op === '.') return '.' + join(encodeURIComponent, '.');
    return join(encodeURIComponent);
  });
}

export const templateVars = (tpl: string) => [...tpl.matchAll(/\{[+#./;?&]?([^}]+)\}/g)].flatMap((m) => m[1].split(',').map((s) => s.trim()));

/** Explanation for failures to reach the server at all. */
export function explainConnect(e: unknown, url: string): string[] {
  const err = e as McpError;
  if (err?.kind === 'http' || err?.kind === 'rpc') return [err.message];
  let local = false;
  try { local = /^(localhost|127\.|\[::1\])/.test(new URL(url).hostname); } catch { /* ignore */ }
  return [
    t('unreachable'),
    t('cors', { allowOrigin: 'Access-Control-Allow-Origin', request: 'Content-Type, Accept, Authorization, Mcp-Session-Id', lastRequest: 'MCP-Protocol-Version', session: 'Mcp-Session-Id', expose: 'Access-Control-Expose-Headers' }),
    local ? t('checkLocal', { path: '/mcp' }) : t('checkRemote', { path: '/mcp', ssePath: '/sse' }),
    ...(local ? [t('localNetwork')] : []),
    t('stdioBridge'),
  ];
}
