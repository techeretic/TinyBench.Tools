import { useState } from 'react';
import Icon from '../../components/Icon';
import { CopyButton, downloadBlob, DropText, Dropzone, formatBytes, MARKS, SampleButton, Segmented, tu } from '../../components/ui';
import { decrypt, encrypt, fromB64, kindOf, packFile, toB64, unpackFile } from '../../lib/crypt';
import { Button, Checkbox, Panel, Row, Stack } from '../../components/ds';
import { useHandOffPending } from '../../lib/tool-context';
import { messages } from '../../i18n';
import en from '../../i18n/en/encrypt-decrypt';

const t = messages('encrypt-decrypt', en);

type Src = 'text' | 'file';
type Dir = 'enc' | 'dec';

export default function EncryptDecrypt() {
  const [src, setSrc] = useState<Src>('text');
  useHandOffPending(() => setSrc('file')); // a file handed over from another page: encrypt the file
  const [dir, setDir] = useState<Dir>('enc');
  const [text, setText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [outText, setOutText] = useState('');
  const [outFile, setOutFile] = useState<{ blob: Blob; name: string } | null>(null);

  const reset = () => { setOutText(''); setOutFile(null); setError(''); };
  const mismatch = dir === 'enc' && pw2 !== '' && pw !== pw2;
  const ready = !!pw && (dir === 'dec' || pw === pw2) && (src === 'text' ? !!text.trim() : !!file);

  const run = async () => {
    reset(); setBusy(true);
    try {
      if (src === 'text') {
        if (dir === 'enc') setOutText(toB64(await encrypt(new TextEncoder().encode(text), pw, 0)));
        else {
          let bytes: Uint8Array;
          try { bytes = fromB64(text.trim()); } catch { throw new Error(t('notText')); }
          const r = await decrypt(bytes, pw);
          if (r.kind === 1) { const f = unpackFile(r.data); setOutFile({ blob: new Blob([f.bytes as BlobPart]), name: f.name }); }
          else setOutText(new TextDecoder().decode(r.data));
        }
      } else if (file) {
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (dir === 'enc') setOutFile({ blob: new Blob([(await encrypt(packFile(file.name, bytes), pw, 1)) as BlobPart], { type: 'application/octet-stream' }), name: file.name + '.enc' });
        else {
          const r = await decrypt(bytes, pw);
          if (r.kind === 1) { const f = unpackFile(r.data); setOutFile({ blob: new Blob([f.bytes as BlobPart]), name: f.name }); }
          else setOutText(new TextDecoder().decode(r.data));
        }
      }
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };

  const pickFile = async (files: File[]) => {
    const f = files[0];
    if (!f) return;
    reset(); setFile(f);
    const head = new Uint8Array(await f.slice(0, 64).arrayBuffer());
    setDir(kindOf(head) === null ? 'enc' : 'dec');
  };

  return (
    <Stack>
      <Row>
        <Segmented<Src> value={src} onChange={(v) => { setSrc(v); reset(); }} options={[{ value: 'text', label: t('text') }, { value: 'file', label: t('file') }]} />
        <Segmented<Dir> value={dir} onChange={(v) => { setDir(v); reset(); }} options={[{ value: 'enc', label: t('encrypt') }, { value: 'dec', label: t('decrypt') }]} />
      </Row>
      {src === 'text' ? (<>
        <textarea className="u-minh-150" value={text} onChange={(e) => { setText(e.target.value); reset(); }} spellCheck={false}
          placeholder={t(dir === 'enc' ? 'toEncrypt' : 'toDecrypt')} />
        {dir === 'enc' && !text && <Row><SampleButton onClick={() => setText(t('sample'))} /></Row>}
      </>) : (
        <Dropzone multiple={false} onFiles={pickFile}>
          {file ? <DropText file={file} /> : t.rich(dir === 'enc' ? 'dropEncrypt' : 'dropDecrypt', MARKS)}
        </Dropzone>
      )}
      <Row>
        <div><label>{t('password')}</label><input type={show ? 'text' : 'password'} value={pw} onChange={(e) => { setPw(e.target.value); reset(); }} autoComplete="new-password" /></div>
        {dir === 'enc' && <div><label>{t('confirm')}</label><input type={show ? 'text' : 'password'} value={pw2} onChange={(e) => { setPw2(e.target.value); reset(); }} autoComplete="new-password" /></div>}
        <Checkbox atInput label={t('show')} checked={show} onChange={(e) => setShow(e.target.checked)} />
      </Row>
      {mismatch && <p className="error">{t('mismatch')}</p>}
      <Row>
        <Button variant="primary" disabled={!ready || busy} onClick={run}>
          <Icon name={dir === 'enc' ? 'lock' : 'key'} size={15} />{t(dir === 'enc' ? (busy ? 'encrypting' : 'encrypt') : busy ? 'decrypting' : 'decrypt')}
        </Button>
      </Row>
      {error && <p className="error">{error}</p>}
      {outText && (
        <Panel result>
          <Row align="center" bar>
            <b className="ok">{t(dir === 'enc' ? 'encrypted' : 'decrypted')}</b>
            <span className="shrink push"><CopyButton text={outText} /></span>
          </Row>
          <textarea className="u-minh-120" readOnly value={outText} spellCheck={false} />
        </Panel>
      )}
      {outFile && (
        <div className="panel result-card row center">
          <span><b className="ok">{t(dir === 'enc' ? 'encrypted' : 'decrypted')}</b> · {outFile.name} · {formatBytes(outFile.blob.size)}</span>
          <Button variant="primary" onClick={() => downloadBlob(outFile.blob, outFile.name)}><Icon name="download" size={15} />{tu('download')}</Button>
        </div>
      )}
      <p className="muted small">
        {t.rich('about', MARKS)}
      </p>
    </Stack>
  );
}
