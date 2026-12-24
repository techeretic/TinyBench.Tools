// curl command parsing, shared by the cURL Converter and the API Tester.
import { messages } from '../i18n';
import en from '../i18n/en/curl';

const t = messages('curl', en);

/** A name and a value, and whether an @ at the start of the value is only text (--form-string). */
export type FormPart = [name: string, value: string, text?: boolean];
/** -F 'photo=@cat.png' sends a file. */
export const isFilePart = ([, value, text]: FormPart) => !text && value.startsWith('@');
/** The name in '@cat.png;type=image/png'. */
export const partFile = (value: string) => value.slice(1).split(';')[0];

export interface Req { method: string; url: string; headers: [string, string][]; body?: string; json: boolean; form: FormPart[]; user?: string; warnings: string[] }

/** Split a shell command into words, honouring '…', "…", $'…' and backslash escapes. */
export function shellWords(src: string): string[] {
  const s = src.replace(/\\\r?\n/g, ' ').replace(/\^\r?\n/g, ' '); // line continuations (bash, cmd)
  const out: string[] = [];
  let cur = '';
  let has = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (/\s/.test(c)) { if (has) { out.push(cur); cur = ''; has = false; } continue; }
    has = true;
    if (c === "'") { const j = s.indexOf("'", i + 1); cur += s.slice(i + 1, j < 0 ? s.length : j); i = j < 0 ? s.length : j; continue; }
    if (c === '$' && s[i + 1] === "'") {
      let j = i + 2;
      for (; j < s.length && s[j] !== "'"; j++) {
        // Browsers copy requests this way: 'Hello\u0021' is "Hello!".
        const code = /^\\(?:u([0-9a-f]{1,4})|x([0-9a-f]{1,2}))/i.exec(s.slice(j, j + 6));
        if (code) { cur += String.fromCharCode(parseInt(code[1] ?? code[2], 16)); j += code[0].length - 1; }
        else if (s[j] === '\\') { j++; const e = s[j]; cur += e === 'n' ? '\n' : e === 't' ? '\t' : e === 'r' ? '\r' : e ?? ''; } else cur += s[j];
      }
      i = j; continue;
    }
    if (c === '"') {
      let j = i + 1;
      for (; j < s.length && s[j] !== '"'; j++) { if (s[j] === '\\' && /["\\$`]/.test(s[j + 1])) j++; cur += s[j]; }
      i = j; continue;
    }
    if (c === '\\') { cur += s[++i] ?? ''; continue; }
    cur += c;
  }
  if (has) out.push(cur);
  return out;
}

/** How curl names a file to send. */
export const FILE_OPTION = '-F name=@file';
/** One-letter options without a value, which can stand together: -sSL, -skX POST. */
const FLAGS = /^-[sSLkivfgN#OJjnlpqaBMRZ012346]$/;
/** Options that mean nothing in code but have a value, which must not be taken for the URL. */
const WITH_VALUE = /^(-[xEcwTUKDrCYyzPQtom]|--(output|connect-timeout|max-time|retry|retry-delay|retry-max-time|proxy|proxy-user|proxy-header|preproxy|cacert|capath|cert|cert-type|key|key-type|pass|pinnedpubkey|cookie-jar|write-out|upload-file|resolve|connect-to|max-redirs|config|dump-header|limit-rate|interface|range|ciphers|continue-at|speed-limit|speed-time|noproxy|unix-socket|tls-max|proto|proto-default|proto-redir|dns-servers|aws-sigv4|oauth2-bearer|stderr|trace|trace-ascii|output-dir|max-filesize|local-port|keepalive-time|expect100-timeout|happy-eyeballs-timeout-ms|time-cond|socks4|socks4a|socks5|socks5-hostname))$/;
/** The ones that change nothing about the request, so nobody needs to be told. */
const QUIET = /^(-[sSLkivfgN#omO]|--(compressed|location|insecure|silent|show-error|verbose|fail|include|globoff|http1\.1|http2|output|connect-timeout|max-time|retry))$/;

export function parseCurl(cmd: string): Req {
  const w = shellWords(cmd.trim());
  if (w[0] !== 'curl') throw new Error(t('notCurl', { command: 'curl' }));
  const r: Req = { method: '', url: '', headers: [], json: false, form: [], warnings: [] };
  const data: string[] = [];
  let get = false;
  for (let i = 1; i < w.length; i++) {
    let a = w[i];
    let v: string | undefined;
    const eq = a.startsWith('--') ? a.indexOf('=') : -1;
    if (eq > 0) { v = a.slice(eq + 1); a = a.slice(0, eq); }
    const next = () => v ?? w[++i] ?? '';
    // Short options can stand together (-sSX POST), and carry their value: -XPOST, -HAccept:…
    if (/^-[^-]./.test(a)) {
      const rest = a.slice(2);
      a = a.slice(0, 2);
      if (FLAGS.test(a) || /^-[GI]$/.test(a)) w.splice(i + 1, 0, `-${rest}`);
      else v = rest;
    }
    switch (a) {
      case '-X': case '--request': r.method = next().toUpperCase(); break;
      case '-H': case '--header': { const h = next(); const k = h.indexOf(':'); if (k > 0) r.headers.push([h.slice(0, k).trim(), h.slice(k + 1).trim()]); break; }
      case '-d': case '--data': case '--data-binary': case '--data-ascii': case '--json': { const d = next(); data.push(d); r.json ||= a === '--json'; if (d.startsWith('@')) r.warnings.push(t('bodyFile', { file: d.slice(1), value: d })); break; }
      case '--data-raw': data.push(next()); break;
      case '--data-urlencode': { const d = next(); const k = d.indexOf('='); data.push(k >= 0 ? (k ? d.slice(0, k + 1) : '') + encodeURIComponent(d.slice(k + 1)) : encodeURIComponent(d)); break; }
      case '-F': case '--form': case '--form-string': { const f = next(); const k = f.indexOf('='); r.form.push([f.slice(0, k), f.slice(k + 1), a === '--form-string']); break; }
      case '-u': case '--user': r.user = next(); break;
      case '-b': case '--cookie': r.headers.push(['Cookie', next()]); break;
      case '-A': case '--user-agent': r.headers.push(['User-Agent', next()]); break;
      case '-e': case '--referer': r.headers.push(['Referer', next()]); break;
      case '-G': case '--get': get = true; break;
      case '-I': case '--head': r.method = 'HEAD'; break;
      case '--url': r.url = next(); break;
      default:
        if (a.startsWith('-')) { if (WITH_VALUE.test(a)) next(); if (!QUIET.test(a)) r.warnings.push(t('ignored', { option: a })); }
        else if (!r.url) r.url = a;
    }
  }
  if (!r.url) throw new Error(t('noUrl'));
  if (!/^https?:\/\//i.test(r.url)) r.url = 'http://' + r.url;
  if (data.length) {
    const body = data.join('&');
    if (get) r.url += (r.url.includes('?') ? '&' : '?') + body;
    else r.body = body;
  }
  if (r.json) {
    if (!r.headers.some(([k]) => /^content-type$/i.test(k))) r.headers.push(['Content-Type', 'application/json']);
    if (!r.headers.some(([k]) => /^accept$/i.test(k))) r.headers.push(['Accept', 'application/json']);
  }
  if (r.body !== undefined && !r.json && !r.headers.some(([k]) => /^content-type$/i.test(k))) r.headers.push(['Content-Type', 'application/x-www-form-urlencoded']);
  r.method ||= r.body !== undefined || r.form.length ? 'POST' : 'GET';
  if (r.form.some(isFilePart)) r.warnings.push(t('fileParts', { option: FILE_OPTION }));
  return r;
}
