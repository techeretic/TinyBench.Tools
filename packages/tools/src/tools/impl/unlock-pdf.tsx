import { useState } from 'react';
import { Button, Dropzone, ErrorText, Field, Note, OkText, Panel, Row, Stack, downloadBlob, formatBytes } from '../../components/ds';
import { baseName, pdfBlob } from '../../lib/pdf';
import { decrypt, protection, type Protection } from '../../lib/qpdf';

export default function UnlockPdf() {
  const [file, setFile] = useState<File | null>(null);
  const [bytes, setBytes] = useState<Uint8Array | null>(null);
  const [kind, setKind] = useState<Protection | null>(null);
  const [pw, setPw] = useState('');
  const [result, setResult] = useState<Blob | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  const load = async (files: File[]) => {
    const f = files.find((x) => x.type === 'application/pdf' || /\.pdf$/i.test(x.name));
    if (!f) return;
    setError(''); setResult(null); setKind(null); setPw('');
    setBusy('Checking…');
    try {
      const b = new Uint8Array(await f.arrayBuffer());
      setKind(await protection(b));
      setFile(f); setBytes(b);
    } catch (e) { setError((e as Error).message); }
    setBusy('');
  };

  const unlock = async () => {
    if (!bytes) return;
    setBusy('Unlocking…'); setError(''); setResult(null);
    try { setResult(pdfBlob(await decrypt(bytes, kind === 'password' ? pw : ''))); } catch (e) { setError((e as Error).message); }
    setBusy('');
  };

  return (
    <Stack>
      <Dropzone accept="application/pdf,.pdf" multiple={false} onFiles={load}>
        {file ? <><b>{file.name}</b> · {formatBytes(file.size)} · drop another to replace</> : <>Drop a password-protected PDF here, or <u>browse</u></>}
      </Dropzone>
      {busy === 'Checking…' && <Note>Loading the PDF engine…</Note>}
      {kind === 'none' && <OkText>This PDF isn’t password-protected, so there’s nothing to unlock.</OkText>}
      {kind === 'password' && (
        <Panel>
          <form onSubmit={(e) => { e.preventDefault(); unlock(); }}>
            <Row>
              <Field label="Password" htmlFor="up-pw">
                <input id="up-pw" type="password" value={pw} autoComplete="current-password" autoFocus onChange={(e) => setPw(e.target.value)} />
              </Field>
              <Button type="submit" variant="primary" icon="key" disabled={!pw || !!busy}>{busy === 'Unlocking…' ? busy : 'Unlock PDF'}</Button>
            </Row>
          </form>
        </Panel>
      )}
      {kind === 'restrictions' && (
        <Panel>
          <Stack>
            <p>This PDF opens without a password but limits printing, copying or editing. Removing those limits needs no password.</p>
            <Note>Only remove restrictions from documents you have the right to use this way.</Note>
            <Row align="center"><Button variant="primary" icon="key" disabled={!!busy} onClick={unlock}>{busy === 'Unlocking…' ? busy : 'Remove restrictions'}</Button></Row>
          </Stack>
        </Panel>
      )}
      <ErrorText>{error}</ErrorText>
      {result && file && (
        <Panel result>
          <Row align="center">
            <span>Unlocked · {formatBytes(result.size)}</span>
            <Button variant="primary" icon="download" onClick={() => downloadBlob(result, `${baseName(file.name)}-unlocked.pdf`)}>Download</Button>
          </Row>
        </Panel>
      )}
    </Stack>
  );
}
