// curl command parsing, shared by the cURL Converter and the API Tester.

export interface Req { method: string; url: string; headers: [string, string][]; body?: string; json: boolean; form: [string, string][]; user?: string; warnings: string[] }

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
        if (s[j] === '\\') { j++; const e = s[j]; cur += e === 'n' ? '\n' : e === 't' ? '\t' : e === 'r' ? '\r' : e; } else cur += s[j];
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

export function parseCurl(cmd: string): Req {
  const w = shellWords(cmd.trim());
  if (w[0] !== 'curl') throw new Error('Start with “curl”.');
  const r: Req = { method: '', url: '', headers: [], json: false, form: [], warnings: [] };
  const data: string[] = [];
  let get = false;
  for (let i = 1; i < w.length; i++) {
    let a = w[i];
    let v: string | undefined;
    const eq = a.startsWith('--') ? a.indexOf('=') : -1;
    if (eq > 0) { v = a.slice(eq + 1); a = a.slice(0, eq); }
    const next = () => v ?? w[++i] ?? '';
    // short flags may carry their value attached: -XPOST, -HAccept:…
    if (/^-[XHdubAeF]./.test(a) && !a.startsWith('--')) { v = a.slice(2); a = a.slice(0, 2); }
    switch (a) {
      case '-X': case '--request': r.method = next().toUpperCase(); break;
      case '-H': case '--header': { const h = next(); const k = h.indexOf(':'); if (k > 0) r.headers.push([h.slice(0, k).trim(), h.slice(k + 1).trim()]); break; }
      case '-d': case '--data': case '--data-raw': case '--data-binary': case '--data-ascii': data.push(next()); break;
      case '--data-urlencode': { const d = next(); const k = d.indexOf('='); data.push(k >= 0 ? d.slice(0, k + 1) + encodeURIComponent(d.slice(k + 1)) : encodeURIComponent(d)); break; }
      case '--json': data.push(next()); r.json = true; break;
      case '-F': case '--form': { const f = next(); const k = f.indexOf('='); r.form.push([f.slice(0, k), f.slice(k + 1)]); break; }
      case '-u': case '--user': r.user = next(); break;
      case '-b': case '--cookie': r.headers.push(['Cookie', next()]); break;
      case '-A': case '--user-agent': r.headers.push(['User-Agent', next()]); break;
      case '-e': case '--referer': r.headers.push(['Referer', next()]); break;
      case '-G': case '--get': get = true; break;
      case '-I': case '--head': r.method = 'HEAD'; break;
      case '--url': r.url = next(); break;
      case '-o': case '--output': case '--connect-timeout': case '-m': case '--max-time': case '--retry': next(); break;
      default:
        if (a.startsWith('-')) { if (!/^(-[sSLkivfgN#]+|--(compressed|location|insecure|silent|show-error|verbose|fail|include|globoff|http1\.1|http2))$/.test(a)) r.warnings.push(`Ignored option ${a}`); }
        else if (!r.url) r.url = a;
    }
  }
  if (!r.url) throw new Error('No URL found in the command.');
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
  if (r.form.some(([, v]) => v.startsWith('@'))) r.warnings.push('File uploads (-F name=@file) become placeholders: pick the file in code.');
  return r;
}
