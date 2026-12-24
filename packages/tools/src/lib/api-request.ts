// API Tester (TOOL-56): the request model and everything that isn't UI.
import { messages } from '../i18n';
import en from '../i18n/en/api-tester';
import { FILE_OPTION, isFilePart, parseCurl } from './curl';
import { jsonProblem } from './json-error';
import { keepsNumbers, parseExact } from './json-exact';

const t = messages('api-tester', en);

export const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'] as const;
export type Method = (typeof METHODS)[number];
export type BodyType = 'none' | 'json' | 'text' | 'xml' | 'form' | 'multipart';
export type AuthType = 'none' | 'bearer' | 'basic' | 'apikey';

export interface KV { on: boolean; k: string; v: string }
export interface Auth { type: AuthType; token: string; user: string; pass: string; keyName: string; keyValue: string }
export interface ApiReq {
  method: Method;
  url: string;
  headers: KV[];
  auth: Auth;
  bodyType: BodyType;
  body: string;
  form: KV[];
  /** Multipart text fields; file fields live only in memory (see MultipartFile). */
  multipart: KV[];
}
export interface MultipartFile { k: string; file: File }

export const emptyAuth = (): Auth => ({ type: 'none', token: '', user: '', pass: '', keyName: 'X-API-Key', keyValue: '' });
export const emptyReq = (): ApiReq => ({ method: 'GET', url: '', headers: [], auth: emptyAuth(), bodyType: 'none', body: '', form: [], multipart: [] });

/* ---------- Variables ---------- */

const VAR = /\{\{\s*([\w.-]+)\s*\}\}/g;

/** Replace {{name}} from the environment; names that aren't defined are collected. */
export function resolve(s: string, env: KV[], missing?: Set<string>): string {
  const map = new Map(env.filter((e) => e.on && e.k.trim()).map((e) => [e.k.trim(), e.v]));
  return s.replace(VAR, (m, name: string) => {
    if (map.has(name)) return map.get(name)!;
    missing?.add(name);
    return m;
  });
}

/* ---------- Headers ---------- */

/** Headers a web page isn't allowed to set: the browser drops or overrides them. */
const FORBIDDEN = new Set(['accept-charset', 'accept-encoding', 'access-control-request-headers', 'access-control-request-method', 'connection', 'content-length', 'cookie', 'cookie2', 'date', 'dnt', 'expect', 'host', 'keep-alive', 'origin', 'referer', 'set-cookie', 'te', 'trailer', 'transfer-encoding', 'upgrade', 'via', 'user-agent']);
export const isForbiddenHeader = (name: string) => {
  const n = name.trim().toLowerCase();
  return FORBIDDEN.has(n) || n.startsWith('proxy-') || n.startsWith('sec-');
};
export const isValidHeaderName = (name: string) => /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(name.trim());

/** Names of headers, fields and variables that usually hold credentials. "author" and "max_tokens" are not, "authorization" is. */
export const isSecretName = (name: string) => !/^(max|min|n|num|total|prompt|completion|input|output|reasoning|budget)[\w-]*tokens?$|token[-_]?(type|count|limit)$/i.test(name.trim()) &&
  /auth(?!or(?!iz))|(api|access|private|secret|license)[-_.]?key|token|secret|passw|passphrase|passcode|pwd|jwt|cookie|session|credential|signature|bearer|verifier|(^|[^a-z])(key|pass|sig|sid|otp|pin|cvv|cvc)($|[^a-z])/i.test(name.trim());
/** Values that are credentials whatever their name: "Bearer …", a JWT, and keys that well-known services give out. */
const looksSecret = (value: string) => /^\s*((bearer|basic)\s+\S|eyJ[\w-]{8,}\.|(sk|pk|rk)[-_]\w{8}|gh[a-z]_\w{8}|github_pat_|glpat-|xox[a-z]-|AKIA[A-Z0-9]{8}|AIza\w{8})/i.test(value);
/** Nothing but {{variables}}, also after "Bearer": safe to keep and to show. */
const onlyVariables = (value: string) => /^\s*((bearer|basic|token)\s+)?(\{\{\s*[\w.-]+\s*\}\}[\s:]*)+$/i.test(value);
/** Is this value one to leave out of what is saved, and to mask? */
export const isSecret = (name: string, value: string) => !!value && !onlyVariables(value) && (isSecretName(name) || looksSecret(value));

/* ---------- Query params ↔ URL ---------- */

export function splitUrl(url: string): { base: string; params: [string, string][]; hash: string } {
  const hashAt = url.indexOf('#');
  const hash = hashAt >= 0 ? url.slice(hashAt) : '';
  const noHash = hashAt >= 0 ? url.slice(0, hashAt) : url;
  const q = noHash.indexOf('?');
  if (q < 0) return { base: noHash, params: [], hash };
  const params = noHash.slice(q + 1).split('&').filter((p) => p !== '').map((p) => {
    const eq = p.indexOf('=');
    const dec = (x: string) => { try { return decodeURIComponent(x.replace(/\+/g, ' ')); } catch { return x; } };
    return (eq < 0 ? [dec(p), ''] : [dec(p.slice(0, eq)), dec(p.slice(eq + 1))]) as [string, string];
  });
  return { base: noHash.slice(0, q), params, hash };
}

/** Encode a query part but keep {{variables}} readable. */
const enc = (s: string) => encodeURIComponent(s).replace(/%7B%7B([\w.-]+)%7D%7D/g, '{{$1}}');

export function joinUrl(base: string, params: [string, string][], hash = ''): string {
  const q = params.filter(([k, v]) => k || v).map(([k, v]) => (v === '' ? enc(k) : `${enc(k)}=${enc(v)}`)).join('&');
  return base + (q ? '?' + q : '') + hash;
}

/* ---------- Building the request ---------- */

export interface Built {
  url: string;
  method: Method;
  headers: [string, string][];
  /** The body for fetch (string, URLSearchParams or FormData). */
  body?: BodyInit;
  /** A printable version of the body, for curl and fetch code. */
  bodyText?: string;
  /** The text fields of a multipart body, with the variables filled in. */
  parts?: [string, string][];
  problems: string[];
  /** One of the problems is the JSON. */
  badJson: boolean;
  warnings: string[];
}

const DEFAULT_TYPE: Partial<Record<BodyType, string>> = { json: 'application/json', text: 'text/plain', xml: 'application/xml' }; // text-ok: types of files

export function build(r: ApiReq, env: KV[], files: MultipartFile[] = []): Built {
  const missing = new Set<string>();
  const v = (s: string) => resolve(s, env, missing);
  const problems: string[] = [];
  const warnings: string[] = [];

  let url = v(r.url.trim());
  if (url && !/^[a-z][a-z0-9+.-]*:\/\//i.test(url)) url = (/^(localhost|127\.|\[::1\])/.test(url) ? 'http://' : 'https://') + url;
  try {
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol)) problems.push(t('onlyHttp', { http: 'http://', https: 'https://' }));
  } catch { problems.push(t(url ? 'badUrl' : 'noUrl')); }

  const headers: [string, string][] = [];
  for (const h of r.headers) {
    if (!h.on || !h.k.trim()) continue;
    if (!h.v && isSecretName(h.k)) { warnings.push(t('emptySecret', { name: h.k.trim() })); continue; }
    if (!isValidHeaderName(h.k)) { problems.push(t('badHeader', { name: h.k })); continue; }
    if (isForbiddenHeader(h.k)) { warnings.push(t('forbiddenLeftOut', { name: h.k.trim() })); continue; }
    headers.push([h.k.trim(), v(h.v)]);
  }
  const has = (name: string) => headers.some(([k]) => k.toLowerCase() === name.toLowerCase());
  const a = r.auth;
  if (a.type === 'bearer' && a.token) headers.push(['Authorization', `Bearer ${v(a.token)}`]);
  if (a.type === 'basic' && (a.user || a.pass)) {
    const raw = new TextEncoder().encode(`${v(a.user)}:${v(a.pass)}`);
    headers.push(['Authorization', `Basic ${btoa(String.fromCharCode(...raw))}`]);
  }
  if (a.type === 'apikey' && a.keyName.trim() && a.keyValue) {
    if (isValidHeaderName(a.keyName)) headers.push([a.keyName.trim(), v(a.keyValue)]);
    else problems.push(t('badHeader', { name: a.keyName }));
  }

  let body: BodyInit | undefined;
  let bodyText: string | undefined;
  let parts: [string, string][] | undefined;
  let badJson = false;
  const canHaveBody = r.method !== 'GET' && r.method !== 'HEAD';
  if (r.bodyType !== 'none') {
    if (!canHaveBody) warnings.push(t('bodyLeftOut', { method: r.method }));
    else if (r.bodyType === 'form') {
      const p = new URLSearchParams();
      r.form.filter((f) => f.on && f.k).forEach((f) => p.append(v(f.k), v(f.v)));
      body = p; bodyText = p.toString();
      if (!has('content-type')) headers.push(['Content-Type', 'application/x-www-form-urlencoded']);
    } else if (r.bodyType === 'multipart') {
      const fd = new FormData();
      parts = r.multipart.filter((f) => f.on && f.k).map((f) => [v(f.k), v(f.v)]);
      parts.forEach(([k, x]) => fd.append(k, x));
      files.forEach((f) => fd.append(f.k, f.file, f.file.name));
      body = fd;
      bodyText = [...parts.map((p) => p.join('=')), ...files.map((f) => `${f.k}=@${f.file.name}`)].join('\n');
      // The browser sets multipart Content-Type with its boundary; a hand-written one would break it.
      for (let i = headers.length - 1; i >= 0; i--) if (headers[i][0].toLowerCase() === 'content-type') { headers.splice(i, 1); warnings.push(t('boundary', { header: 'Content-Type' })); }
    } else {
      body = bodyText = v(r.body);
      if (r.bodyType === 'json' && bodyText.trim()) {
        try { JSON.parse(bodyText); } catch (e) { badJson = true; problems.push(t('badJson', { reason: jsonProblem(bodyText, (e as Error).message) })); }
      }
      if (!has('content-type') && DEFAULT_TYPE[r.bodyType]) headers.push(['Content-Type', DEFAULT_TYPE[r.bodyType]!]);
    }
  }
  if (missing.size) warnings.push(t('notDefined', { names: [...missing].map((m) => `{{${m}}}`).join(', ') }));
  return { url, method: r.method, headers, body, bodyText, parts, badJson, problems, warnings };
}

/* ---------- Code export ---------- */

const sh = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;

export function toCurl(b: Built, r: ApiReq, files: MultipartFile[] = []): string {
  const get = b.method === 'GET' && r.bodyType === 'none';
  const lines = [get ? `curl ${sh(b.url)}` : 'curl'];
  if (!get) lines.push(`${b.method === 'HEAD' ? '-I' : `-X ${b.method}`} ${sh(b.url)}`);
  for (const [k, v] of b.headers) lines.push(`-H ${sh(`${k}: ${v}`)}`);
  if (b.parts) {
    // -F reads a value that starts with @ or < from a file.
    b.parts.forEach(([k, v]) => lines.push(`${/^[@<]/.test(v) ? '--form-string' : '-F'} ${sh(`${k}=${v}`)}`));
    files.forEach((f) => lines.push(`-F ${sh(`${f.k}=@${f.file.name}`)}`));
  } else if (b.bodyText !== undefined && b.body !== undefined) lines.push(`--data-raw ${sh(b.bodyText)}`);
  return lines.join(' \\\n  ');
}

export function toFetchCode(b: Built, r: ApiReq, files: MultipartFile[] = []): string {
  const q = JSON.stringify;
  const lines: string[] = [];
  const opts: string[] = [];
  if (b.method !== 'GET') opts.push(`  method: ${q(b.method)},`);
  if (b.headers.length) opts.push(`  headers: {\n${b.headers.map(([k, v]) => `    ${q(k)}: ${q(v)},`).join('\n')}\n  },`);
  if (b.parts) {
    lines.push('const form = new FormData();');
    b.parts.forEach(([k, v]) => lines.push(`form.append(${q(k)}, ${q(v)});`));
    files.forEach((f) => lines.push(`form.append(${q(f.k)}, fileInput.files[0]); // ${f.file.name}`));
    lines.push('');
    opts.push('  body: form,');
  } else if (b.bodyText !== undefined && b.body !== undefined) {
    let json: unknown;
    try { json = r.bodyType === 'json' && keepsNumbers(b.bodyText) ? JSON.parse(b.bodyText) : undefined; } catch { /* not JSON */ }
    opts.push(json !== undefined ? `  body: JSON.stringify(${JSON.stringify(json, null, 2).replace(/\n/g, '\n  ')}),` : `  body: ${q(b.bodyText)},`);
  }
  lines.push(`const res = await fetch(${q(b.url)}${opts.length ? `, {\n${opts.join('\n')}\n}` : ''});`);
  lines.push('console.log(res.status, await res.text());');
  return lines.join('\n');
}

/** Turn a pasted curl command into a request. */
export function fromCurl(cmd: string): { req: ApiReq; warnings: string[] } {
  const c = parseCurl(cmd);
  const req = emptyReq();
  req.method = (METHODS as readonly string[]).includes(c.method) ? (c.method as Method) : 'GET';
  req.url = c.url;
  req.headers = c.headers.map(([k, v]) => ({ on: true, k, v }));
  if (c.user) {
    const i = c.user.indexOf(':');
    req.auth = { ...emptyAuth(), type: 'basic', user: i < 0 ? c.user : c.user.slice(0, i), pass: i < 0 ? '' : c.user.slice(i + 1) };
  }
  if (c.form.length) {
    req.bodyType = 'multipart';
    req.multipart = c.form.filter((f) => !isFilePart(f)).map(([k, v]) => ({ on: true, k, v }));
    req.headers = req.headers.filter((h) => h.k.toLowerCase() !== 'content-type');
  } else if (c.body !== undefined) {
    const ct = c.headers.find(([k]) => k.toLowerCase() === 'content-type')?.[1] ?? '';
    if (/x-www-form-urlencoded/i.test(ct)) {
      req.bodyType = 'form';
      req.form = [...new URLSearchParams(c.body)].map(([k, v]) => ({ on: true, k, v }));
      req.headers = req.headers.filter((h) => h.k.toLowerCase() !== 'content-type');
    } else {
      req.bodyType = /json/i.test(ct) || /^\s*[[{]/.test(c.body) ? 'json' : /xml/i.test(ct) ? 'xml' : 'text';
      req.body = c.body;
      if (req.bodyType === 'json') { try { req.body = JSON.stringify(parseExact(c.body), null, 2); } catch { /* keep as is */ } }
    }
  }
  const files = c.form.some(isFilePart);
  // The last warning is about files in code, which there is none of here.
  const warnings = files ? c.warnings.slice(0, -1) : [...c.warnings];
  if (c.method !== req.method) warnings.push(t('methodChanged', { method: c.method }));
  if (files) warnings.push(t('filesSkipped', { option: FILE_OPTION }));
  return { req, warnings };
}

/* ---------- History ---------- */

export interface HistoryItem { id: number; at: number; req: ApiReq; status?: number; ms?: number; error?: boolean; /** It had files or secrets in its body, which weren't kept. */ partial?: boolean }

const strip = (name: string, value: string) => (isSecret(name, value) ? '' : value);
const stripRows = (rows: KV[]) => rows.map((r) => (isSecret(r.k, r.v) ? { ...r, v: '' } : r));
export const stripEnv = stripRows;

/** Applies `f` to the values in a URL: its user name and password, its query, and a fragment like #access_token=… */
function mapUrl(url: string, f: (name: string, value: string) => string): string {
  const { base, params, hash } = splitUrl(url);
  const [, scheme, user, rest] = /^([a-z][a-z0-9+.-]*:\/\/)?(?:([^/@]*)@)?(.*)$/is.exec(base)!;
  let changed = false;
  // "code" is a sign-in code in an address; in a body it is mostly something else.
  const g = (name: string, value: string) => { const x = f(name === 'code' ? 'password' : name, value); changed ||= x !== value; return x; };
  const kept = user === undefined ? '' : g('password', user);
  const query = params.map(([k, v]) => [k, g(k, v)] as [string, string]);
  const inHash = hash.includes('=') ? splitUrl(`?${hash.slice(1)}`).params.map(([k, v]) => [k, g(k, v)] as [string, string]) : null;
  if (!changed) return url;
  return joinUrl(`${scheme ?? ''}${kept ? `${kept}@` : ''}${rest}`, query, inHash ? `#${joinUrl('', inHash).slice(1)}` : hash);
}

/**
 * JSON with the values under secret-looking names emptied, everything inside them too.
 * Works on the text, so the rest stays as it was typed. `s` has to be valid JSON.
 */
function stripJson(s: string): string {
  let out = '', secret = false, depth = 0; // depth: how deep inside a secret-looking object or list
  for (const [tok] of s.matchAll(/"[^"\\]*(?:\\.[^"\\]*)*"(?:\s*:)?|[[\]{},]|[^"[\]{},]+/g)) {
    const name = tok[0] === '"' && tok.endsWith(':');
    if (name) secret = isSecretName(JSON.parse(tok.slice(0, -1)));
    const hide = secret || depth > 0;
    if (tok === '{' || tok === '[') { if (hide) depth++; secret = false; }
    else if (tok === '}' || tok === ']') { if (depth) depth--; secret = false; }
    else if (tok === ',') secret = false;
    else if (!name && tok[0] === '"') { out += (hide ? !onlyVariables(JSON.parse(tok)) : looksSecret(JSON.parse(tok))) ? '""' : tok; continue; }
    else if (!name && hide) { out += tok.replace(/-?\d[\d.eE+-]*/, '""'); continue; }
    out += tok;
  }
  return out;
}

/** Text of any kind: if it names a password, a token or the like, none of it is kept, because where the value ends is a guess. */
function stripText(s: string): string {
  if (/-----BEGIN [A-Z ]*PRIVATE KEY/.test(s)) return '';
  for (const m of s.matchAll(/[\w.-]+/g)) {
    const after = s.slice(m.index + m[0].length, m.index + m[0].length + 4).replace(/^["'\s]+/, '')[0];
    const named = (after && '=:>'.includes(after)) || /<([\w.-]+:)?$/.test(s.slice(Math.max(0, m.index - 40), m.index));
    if ((named && isSecretName(m[0])) || looksSecret(m[0]) || /^(bearer|basic)\s+[\w+/=.-]{8}/i.test(s.slice(m.index, m.index + 40))) return '';
  }
  return s;
}
function stripBody(s: string): string {
  try { JSON.parse(s); } catch { return stripText(s); }
  return stripJson(s);
}

/** A copy without credentials: auth fields, and secret-looking values in the headers, the URL and the body. */
export function stripSecrets(r: ApiReq): ApiReq {
  return {
    ...r,
    url: mapUrl(r.url, strip),
    headers: stripRows(r.headers),
    auth: { ...emptyAuth(), type: r.auth.type },
    body: stripBody(r.body), form: stripRows(r.form), multipart: stripRows(r.multipart),
  };
}

/** A history item as it is kept without credentials. It is `partial` if its body can't be sent again as it was. */
export function stripItem(h: HistoryItem): HistoryItem {
  const { bodyType: t } = h.req, req = stripSecrets({ ...emptyReq(), ...h.req });
  const of = (r: ApiReq) => (t === 'none' ? '' : t === 'form' || t === 'multipart' ? JSON.stringify(r[t]) : r.body);
  return { ...h, req, partial: h.partial || of(req) !== of({ ...emptyReq(), ...h.req }) };
}

/** For display: secret-looking values shown as •••• (variables stay visible). */
export const mask = (name: string, value: string) => (isSecret(name, value) ? '••••' : value);
export const maskedUrl = (url: string) => mapUrl(url, mask).replace(/%E2%80%A2/g, '•');

/* ---------- Errors ---------- */

export interface FetchProblem { title: string; points: string[] }

/** A plain explanation for a request that failed before any response arrived. */
export function explainFailure(err: unknown, url: string): FetchProblem {
  if ((err as DOMException)?.name === 'AbortError') return { title: t('cancelled'), points: [] };
  if ((err as DOMException)?.name === 'TimeoutError') return { title: t('timedOut'), points: [t('timedOutWhy')] };
  let u: URL | null = null;
  try { u = new URL(url); } catch { /* ignore */ }
  const local = !!u && /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])$/.test(u.hostname);
  if (u && u.protocol === 'http:' && location.protocol === 'https:' && !local) {
    return { title: t('mixed'), points: [t('mixedWhy'), t('mixedFix', { https: 'https://' })] };
  }
  return {
    title: t('noResponse'),
    points: [t('cors', { header: 'Access-Control-Allow-Origin' }), t(local ? 'localDown' : 'serverDown'), t('useCurl')],
  };
}

/** The phrases of the HTTP standard, which servers send too: the same in every language. */
export const STATUS_TEXT: Record<number, string> = {
  100: 'Continue', 101: 'Switching Protocols', 200: 'OK', 201: 'Created', 202: 'Accepted', 204: 'No Content', 206: 'Partial Content',
  301: 'Moved Permanently', 302: 'Found', 303: 'See Other', 304: 'Not Modified', 307: 'Temporary Redirect', 308: 'Permanent Redirect',
  400: 'Bad Request', 401: 'Unauthorized', 403: 'Forbidden', 404: 'Not Found', 405: 'Method Not Allowed', 406: 'Not Acceptable', 408: 'Request Timeout',
  409: 'Conflict', 410: 'Gone', 413: 'Content Too Large', 415: 'Unsupported Media Type', 418: 'I’m a teapot', 422: 'Unprocessable Content', 429: 'Too Many Requests',
  500: 'Internal Server Error', 501: 'Not Implemented', 502: 'Bad Gateway', 503: 'Service Unavailable', 504: 'Gateway Timeout',
};
