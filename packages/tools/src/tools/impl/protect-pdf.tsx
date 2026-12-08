import { useState } from 'react';
import { Button, Checkbox, Dropzone, ErrorText, Field, Note, Panel, Row, Stack, downloadBlob, formatBytes } from '../../components/ds';
import { baseName, pdfBlob } from '../../lib/pdf';
import { encrypt, protection, type Permissions } from '../../lib/qpdf';
import { toolsConfig } from '../../config';

export default function ProtectPdf() {
  const [file, setFile] = useState<File | null>(null);
  const [bytes, setBytes] = useState<Uint8Array | null>(null);
  const [already, setAlready] = useState(false);
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [show, setShow] = useState(false);
  const [perms, setPerms] = useState<Permissions>({ print: true, copy: true, edit: true });
  const [result, setResult] = useState<Blob | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  const load = async (files: File[]) => {
    const f = files.find((x) => x.type === 'application/pdf' || /\.pdf$/i.test(x.name));
    if (!f) return;
    setError(''); setResult(null); setAlready(false);
    setBusy('Checking…');
    try {
      const b = new Uint8Array(await f.arrayBuffer());
      setAlready((await protection(b)) !== 'none');
      setFile(f); setBytes(b);
    } catch (e) { setError((e as Error).message); }
    setBusy('');
  };

  const mismatch = pw2.length > 0 && pw !== pw2;
  const ready = !!bytes && !already && pw.length > 0 && pw === pw2;

  const protect = async () => {
    if (!bytes || !ready) return;
    setBusy('Encrypting…'); setError(''); setResult(null);
    try { setResult(pdfBlob(await encrypt(bytes, pw, perms))); } catch (e) { setError((e as Error).message); }
    setBusy('');
  };

  const perm = (k: keyof Permissions, label: string) => (
    <Checkbox label={label} checked={perms[k]} onChange={(e) => { setPerms({ ...perms, [k]: e.target.checked }); setResult(null); }} />
  );

  return (
    <Stack>
      <Dropzone accept="application/pdf,.pdf" multiple={false} onFiles={load}>
        {file ? <><b>{file.name}</b> · {formatBytes(file.size)} · drop another to replace</> : <>Drop a PDF here, or <u>browse</u></>}
      </Dropzone>
      {busy === 'Checking…' && <Note>Loading the PDF engine…</Note>}
      {already && <ErrorText>This PDF is already password-protected. Remove the password first with <a href={toolsConfig().href({ tool: 'unlock-pdf' })}>Unlock PDF</a>.</ErrorText>}
      {bytes && !already && (
        <Panel>
          <Stack>
            <Row>
              <Field label="Password" htmlFor="pp-pw">
                <input id="pp-pw" type={show ? 'text' : 'password'} value={pw} autoComplete="new-password" onChange={(e) => { setPw(e.target.value); setResult(null); }} />
              </Field>
              <Field label="Repeat password" htmlFor="pp-pw2">
                <input id="pp-pw2" type={show ? 'text' : 'password'} value={pw2} autoComplete="new-password" onChange={(e) => { setPw2(e.target.value); setResult(null); }} aria-invalid={mismatch} />
              </Field>
            </Row>
            <Checkbox label="Show password" checked={show} onChange={(e) => setShow(e.target.checked)} />
            {mismatch && <ErrorText>The passwords don’t match.</ErrorText>}
            <Note>There is no way to recover a forgotten password, so keep it somewhere safe. A long passphrase is stronger than a short, complex one.</Note>
            <div>
              <label>After opening, allow people to</label>
              <Stack>
                {perm('print', 'Print')}
                {perm('copy', 'Copy text and images')}
                {perm('edit', 'Edit, comment, fill forms and rearrange pages')}
              </Stack>
            </div>
            {!(perms.print && perms.copy && perms.edit) && <Note>Most PDF readers honor these limits, but they are a request, not a lock: anyone who can open the file could remove them with the right software.</Note>}
            <Row align="center">
              <Button variant="primary" icon="lock" disabled={!ready || !!busy} onClick={protect}>{busy === 'Encrypting…' ? busy : 'Protect PDF'}</Button>
            </Row>
          </Stack>
        </Panel>
      )}
      <ErrorText>{error}</ErrorText>
      {result && file && (
        <Panel result>
          <Row align="center">
            <span>Protected with AES-256 · {formatBytes(result.size)}</span>
            <Button variant="primary" icon="download" onClick={() => downloadBlob(result, `${baseName(file.name)}-protected.pdf`)}>Download</Button>
          </Row>
        </Panel>
      )}
    </Stack>
  );
}
