import { useState } from 'react';
import { Button, Dropzone, ErrorText, Field, Note, OkText, Panel, Row, Stack, downloadBlob, formatBytes } from '../../components/ds';
import { DropText, MARKS, tu } from '../../components/ui';
import { messages } from '../../i18n';
import en from '../../i18n/en/unlock-pdf';
import { baseName, pdfBlob } from '../../lib/pdf';
import { decrypt, encrypt, protection, type Protection } from '../../lib/qpdf';

const t = messages('unlock-pdf', en);

const SAMPLE_PASSWORD = 'sample';

/** The sample report, locked with SAMPLE_PASSWORD (shown next to the password field). */
async function lockedSample(): Promise<File[]> {
  const { samplePdf } = await import('../../lib/samples');
  const locked = await encrypt(await samplePdf(), SAMPLE_PASSWORD, { print: true, copy: true, edit: true });
  return [new File([pdfBlob(locked)], 'sample-locked.pdf', { type: 'application/pdf' })];
}

export default function UnlockPdf() {
  const [file, setFile] = useState<File | null>(null);
  const [bytes, setBytes] = useState<Uint8Array | null>(null);
  const [kind, setKind] = useState<Protection | null>(null);
  const [pw, setPw] = useState('');
  const [result, setResult] = useState<Blob | null>(null);
  const [busy, setBusy] = useState<'' | 'checking' | 'unlocking'>('');
  const [error, setError] = useState('');
  const [sample, setSample] = useState(false);

  const load = async (files: File[]) => {
    const f = files.find((x) => x.type === 'application/pdf' || /\.pdf$/i.test(x.name));
    if (!f) return;
    setSample(false); setError(''); setResult(null); setKind(null); setPw('');
    setBusy('checking');
    try {
      const b = new Uint8Array(await f.arrayBuffer());
      setKind(await protection(b));
      setFile(f); setBytes(b);
    } catch (e) { setError((e as Error).message); }
    setBusy('');
  };

  const unlock = async () => {
    if (!bytes) return;
    setBusy('unlocking'); setError(''); setResult(null);
    try { setResult(pdfBlob(await decrypt(bytes, kind === 'password' ? pw : ''))); } catch (e) { setError((e as Error).message); }
    setBusy('');
  };

  return (
    <Stack>
      <Dropzone accept="application/pdf,.pdf" multiple={false} onFiles={load} sample={lockedSample} onSample={() => setSample(true)}>
        {file ? <DropText file={file} /> : t.rich('drop', { u: MARKS.u })}
      </Dropzone>
      {busy === 'checking' && <Note>{t('loading')}</Note>}
      {kind === 'none' && <OkText>{t('notLocked')}</OkText>}
      {kind === 'password' && (
        <Panel>
          <form onSubmit={(e) => { e.preventDefault(); unlock(); }}>
            <Row>
              <Field label={t('password')} htmlFor="up-pw">
                <input id="up-pw" type="password" value={pw} autoComplete="current-password" autoFocus onChange={(e) => setPw(e.target.value)} />
              </Field>
              <Button type="submit" variant="primary" icon="key" disabled={!pw || !!busy}>{t(busy === 'unlocking' ? 'unlocking' : 'unlock')}</Button>
            </Row>
            {sample && <Note className="muted small">{t.rich('samplePassword', { b: MARKS.b }, { password: SAMPLE_PASSWORD })}</Note>}
          </form>
        </Panel>
      )}
      {kind === 'restrictions' && (
        <Panel>
          <Stack>
            <p>{t('restricted')}</p>
            <Note>{t('rights')}</Note>
            <Row align="center"><Button variant="primary" icon="key" disabled={!!busy} onClick={unlock}>{t(busy === 'unlocking' ? 'unlocking' : 'removeRestrictions')}</Button></Row>
          </Stack>
        </Panel>
      )}
      <ErrorText>{error}</ErrorText>
      {result && file && (
        <Panel result>
          <Row align="center">
            <span>{t('unlocked', { size: formatBytes(result.size) })}</span>
            <Button variant="primary" icon="download" onClick={() => downloadBlob(result, t('fileName', { name: baseName(file.name) }))}>{tu('download')}</Button>
          </Row>
        </Panel>
      )}
    </Stack>
  );
}
