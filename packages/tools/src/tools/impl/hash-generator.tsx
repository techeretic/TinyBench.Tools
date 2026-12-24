import { useEffect, useState } from 'react';
import { CopyButton, DropText, Dropzone, MARKS, Segmented } from '../../components/ui';
import { Checkbox, Fixed, Panel, Row, Stack } from '../../components/ds';
import { useHandOffPending } from '../../lib/tool-context';
import { messages } from '../../i18n';
import en from '../../i18n/en/hash-generator';

const t = messages('hash-generator', en);

const ALGOS = ['SHA-1', 'SHA-256', 'SHA-384', 'SHA-512'] as const;
const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const b64 = (buf: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(buf)));

export default function HashGenerator() {
  const [src, setSrc] = useState<'text' | 'file'>('text');
  useHandOffPending(() => setSrc('file')); // a file handed over from another page: hash the file
  const [text, setText] = useState(() => t('sample'));
  const [file, setFile] = useState<File | null>(null);
  const [key, setKey] = useState('');
  const [enc, setEnc] = useState<'hex' | 'base64'>('hex');
  const [upper, setUpper] = useState(false);
  const [hashes, setHashes] = useState<Record<string, ArrayBuffer>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setBusy(true);
      const data = src === 'text' ? new TextEncoder().encode(text) : file ? await file.arrayBuffer() : null;
      if (!data) { setHashes({}); setBusy(false); return; }
      const out: Record<string, ArrayBuffer> = {};
      for (const a of ALGOS) {
        if (key) {
          const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: a }, false, ['sign']);
          out[a] = await crypto.subtle.sign('HMAC', k, data);
        } else out[a] = await crypto.subtle.digest(a, data);
      }
      if (!cancelled) { setHashes(out); setBusy(false); }
    })();
    return () => { cancelled = true; };
  }, [src, text, file, key]);

  const show = (b: ArrayBuffer) => { const s = enc === 'hex' ? hex(b) : b64(b); return upper && enc === 'hex' ? s.toUpperCase() : s; };

  return (
    <Stack>
      <Segmented value={src} onChange={setSrc} options={[{ value: 'text', label: t('text') }, { value: 'file', label: t('file') }]} />
      {src === 'text' ? (
        <textarea className="u-minh-120" aria-label={t('textLabel')} value={text} onChange={(e) => setText(e.target.value)} />
      ) : (
        <Dropzone multiple={false} onFiles={(f) => setFile(f[0] ?? null)}>{file ? <DropText file={file} /> : t.rich('drop', MARKS)}</Dropzone>
      )}
      <Row>
        <div><label>{t('key')}</label><input type="text" value={key} onChange={(e) => setKey(e.target.value)} placeholder={t('keyHint')} /></div>
        <Fixed><label>{t('output')}</label><Segmented value={enc} onChange={setEnc} options={[{ value: 'hex', label: t('hex') }, { value: 'base64', label: 'Base64' }]} /></Fixed>
        {enc === 'hex' && <Checkbox label={t('uppercase')} checked={upper} onChange={(e) => setUpper(e.target.checked)} />}
      </Row>
      <Panel style={{ opacity: busy ? 0.6 : 1 }}>
        <table className="list"><tbody>
          {ALGOS.map((a) => hashes[a] && (
            <tr key={a}><td className="muted u-w-130">{key ? 'HMAC-' : ''}{a}</td><td className="mono break">{show(hashes[a])}</td><td className="u-w-90"><CopyButton text={show(hashes[a])} className="btn ghost" /></td></tr>
          ))}
        </tbody></table>
      </Panel>
      <p className="muted small">{t('about')}</p>
    </Stack>
  );
}
