import { useMemo, useState } from 'react';
import { CopyButton, Segmented } from '../../components/ui';
import { isFilePart, parseCurl as parse, partFile, type Req } from '../../lib/curl';
import { keepsNumbers } from '../../lib/json-exact';
import { Note, Row, Stack } from '../../components/ds';
import { messages } from '../../i18n';
import en from '../../i18n/en/curl-converter';

const t = messages('curl-converter', en);

const q = (s: string) => JSON.stringify(s);
/** JSON to write out as an object. Anything else goes into the code as the text it was. */
const isJsonBody = (r: Req) => { if (r.body === undefined || !keepsNumbers(r.body)) return false; try { JSON.parse(r.body); return r.headers.some(([k, v]) => /content-type/i.test(k) && /json/i.test(v)); } catch { return false; } };
const pyStr = (s: string) => (s.includes('\n') ? `"""${s.replace(/\\/g, '\\\\').replace(/"""/g, '\\"\\"\\"')}"""` : q(s));
const toPy = (v: unknown, ind = ''): string => {
  if (v === null) return 'None';
  if (v === true) return 'True';
  if (v === false) return 'False';
  if (Array.isArray(v)) return v.length ? `[\n${v.map((x) => `${ind}    ${toPy(x, ind + '    ')}`).join(',\n')},\n${ind}]` : '[]';
  if (typeof v === 'object') { const e = Object.entries(v as object); return e.length ? `{\n${e.map(([k, x]) => `${ind}    ${q(k)}: ${toPy(x, ind + '    ')}`).join(',\n')},\n${ind}}` : '{}'; }
  return JSON.stringify(v);
};

function headersWithAuth(r: Req): [string, string][] {
  const h = [...r.headers];
  if (r.user) h.push(['Authorization', `Basic ${btoa(String.fromCharCode(...new TextEncoder().encode(r.user)))}`]);
  return h.filter(([k]) => !(r.form.length && /^content-type$/i.test(k)));
}

const formLines = (r: Req) => r.form.map((f) => (isFilePart(f) ? `form.append(${q(f[0])}, fileInput.files[0]); // ${t('was', { file: f[1].replace(/\s+/g, ' ') })}` : `form.append(${q(f[0])}, ${q(f[1])});`));

function toFetch(r: Req) {
  const h = headersWithAuth(r);
  const lines: string[] = [];
  if (r.form.length) lines.push('const form = new FormData();', ...formLines(r), '');
  const opts: string[] = [];
  if (r.method !== 'GET') opts.push(`  method: ${q(r.method)},`);
  if (h.length) opts.push(`  headers: {\n${h.map(([k, v]) => `    ${q(k)}: ${q(v)},`).join('\n')}\n  },`);
  if (r.form.length) opts.push('  body: form,');
  else if (r.body !== undefined) opts.push(isJsonBody(r) ? `  body: JSON.stringify(${JSON.stringify(JSON.parse(r.body), null, 2).replace(/\n/g, '\n  ')}),` : `  body: ${q(r.body)},`);
  lines.push(`const res = await fetch(${q(r.url)}${opts.length ? `, {\n${opts.join('\n')}\n}` : ''});`);
  lines.push(r.headers.some(([k, v]) => /^accept$/i.test(k) && /json/.test(v)) || isJsonBody(r) ? 'const data = await res.json();' : 'const data = await res.text();');
  return lines.join('\n');
}

function toAxios(r: Req) {
  const h = headersWithAuth(r).filter(([k]) => !(r.user && k === 'Authorization'));
  const lines = ["import axios from 'axios';", ''];
  if (r.form.length) lines.push('const form = new FormData();', ...formLines(r), '');
  const o: string[] = [`  method: ${q(r.method.toLowerCase())},`, `  url: ${q(r.url)},`];
  if (h.length) o.push(`  headers: {\n${h.map(([k, v]) => `    ${q(k)}: ${q(v)},`).join('\n')}\n  },`);
  if (r.user) { const [u, ...p] = r.user.split(':'); o.push(`  auth: { username: ${q(u)}, password: ${q(p.join(':'))} },`); }
  if (r.form.length) o.push('  data: form,');
  else if (r.body !== undefined) o.push(isJsonBody(r) ? `  data: ${JSON.stringify(JSON.parse(r.body), null, 2).replace(/\n/g, '\n  ')},` : `  data: ${q(r.body)},`);
  lines.push(`const { data } = await axios({\n${o.join('\n')}\n});`);
  return lines.join('\n');
}

function toPython(r: Req) {
  const h = headersWithAuth(r).filter(([k]) => !(r.user && k === 'Authorization'));
  const lines = ['import requests', ''];
  const args = [q(r.url)];
  if (h.length) { lines.push(`headers = {\n${h.map(([k, v]) => `    ${q(k)}: ${q(v)},`).join('\n')}\n}`, ''); args.push('headers=headers'); }
  if (r.user) { const [u, ...p] = r.user.split(':'); args.push(`auth=(${q(u)}, ${q(p.join(':'))})`); }
  if (r.form.length) {
    const files = r.form.filter(isFilePart);
    const fields = r.form.filter((f) => !isFilePart(f));
    if (fields.length) { lines.push(`data = {\n${fields.map(([k, v]) => `    ${q(k)}: ${q(v)},`).join('\n')}\n}`, ''); args.push('data=data'); }
    if (files.length) { lines.push(`files = {\n${files.map(([k, v]) => `    ${q(k)}: open(${q(partFile(v))}, "rb"),`).join('\n')}\n}`, ''); args.push('files=files'); }
  } else if (r.body !== undefined) {
    if (isJsonBody(r)) { lines.push(`json_data = ${toPy(JSON.parse(r.body))}`, ''); args.push('json=json_data'); }
    else { lines.push(`data = ${pyStr(r.body)}`, ''); args.push('data=data'); }
  }
  const m = r.method.toLowerCase();
  const call = ['get', 'post', 'put', 'patch', 'delete', 'head', 'options'].includes(m) ? `requests.${m}(` : `requests.request(${q(r.method)}, `;
  lines.push(`response = ${call}${args.join(', ')})`, 'print(response.status_code)', 'print(response.text)');
  return lines.join('\n');
}

const SAMPLE = `curl 'https://api.example.com/v1/orders?limit=10' \\
  -X POST \\
  -H 'Authorization: Bearer sk_test_123' \\
  -H 'Content-Type: application/json' \\
  --data-raw '{"item":"coffee","qty":2,"rush":true}'`;

type Lang = 'fetch' | 'axios' | 'python';

export default function CurlConverter() {
  const [cmd, setCmd] = useState(SAMPLE);
  const [lang, setLang] = useState<Lang>('fetch');
  const { code, error, warnings } = useMemo(() => {
    if (!cmd.trim()) return { code: '', error: '', warnings: [] as string[] };
    try {
      const r = parse(cmd);
      return { code: lang === 'fetch' ? toFetch(r) : lang === 'axios' ? toAxios(r) : toPython(r), error: '', warnings: r.warnings };
    } catch (e) { return { code: '', error: (e as Error).message, warnings: [] as string[] }; }
  }, [cmd, lang]);

  return (
    <Stack>
      <div>
        <label htmlFor="curl-in">{t('command')}</label>
        <textarea className="u-minh-140" id="curl-in" value={cmd} onChange={(e) => setCmd(e.target.value)} spellCheck={false} />
      </div>
      <Row align="center">
        <Segmented<Lang> value={lang} onChange={setLang} options={[{ value: 'fetch', label: 'JavaScript fetch' }, { value: 'axios', label: 'axios' }, { value: 'python', label: 'Python requests' }] /* text-ok: names of libraries */} />
        <span className="shrink push"><CopyButton text={code} /></span>
      </Row>
      {error ? <p className="error">{error}</p> : <textarea className="u-minh-280" readOnly value={code} spellCheck={false} aria-label={t('code')} />}
      {warnings.length > 0 && <Note>{warnings.join(' · ')}</Note>}
      <Note>{t('tip')}</Note>
    </Stack>
  );
}
