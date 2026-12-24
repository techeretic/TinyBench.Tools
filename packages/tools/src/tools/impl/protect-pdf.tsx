import { useState } from 'react';
import { Button, Checkbox, Dropzone, ErrorText, Field, Note, Panel, Row, Stack, downloadBlob, formatBytes } from '../../components/ds';
import { DropText, tu } from '../../components/ui';
import { messages } from '../../i18n';
import en from '../../i18n/en/protect-pdf';
import { baseName, pdfBlob } from '../../lib/pdf';
import { encrypt, protection, type Permissions } from '../../lib/qpdf';
import { toolsConfig } from '../../config';

const t = messages('protect-pdf', en);

export default function ProtectPdf() {
  const [file, setFile] = useState<File | null>(null);
  const [bytes, setBytes] = useState<Uint8Array | null>(null);
  const [already, setAlready] = useState(false);
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [show, setShow] = useState(false);
  const [perms, setPerms] = useState<Permissions>({ print: true, copy: true, edit: true });
  const [result, setResult] = useState<Blob | null>(null);
  const [step, setStep] = useState<'' | 'checking' | 'encrypting'>('');
  const [error, setError] = useState('');

  const load = async (files: File[]) => {
    const f = files.find((x) => x.type === 'application/pdf' || /\.pdf$/i.test(x.name));
    if (!f) return;
    setError(''); setResult(null); setAlready(false);
    setStep('checking');
    try {
      const b = new Uint8Array(await f.arrayBuffer());
      setAlready((await protection(b)) !== 'none');
      setFile(f); setBytes(b);
    } catch (e) { setError((e as Error).message); }
    setStep('');
  };

  const mismatch = pw2.length > 0 && pw !== pw2;
  const ready = !!bytes && !already && pw.length > 0 && pw === pw2;

  const protect = async () => {
    if (!bytes || !ready) return;
    setStep('encrypting'); setError(''); setResult(null);
    try { setResult(pdfBlob(await encrypt(bytes, pw, perms))); } catch (e) { setError((e as Error).message); }
    setStep('');
  };

  const perm = (k: keyof Permissions) => (
    <Checkbox label={t(k)} checked={perms[k]} onChange={(e) => { setPerms({ ...perms, [k]: e.target.checked }); setResult(null); }} />
  );

  return (
    <Stack>
      <Dropzone sample="pdf" accept="application/pdf,.pdf" multiple={false} onFiles={load}>
        <DropText file={file} pdf />
      </Dropzone>
      {step === 'checking' && <Note>{t('loading')}</Note>}
      {already && <ErrorText>{t.rich('already', { link: (c) => <a href={toolsConfig().href({ tool: 'unlock-pdf' })}>{c}</a> })}</ErrorText>}
      {bytes && !already && (
        <Panel>
          <Stack>
            <Row>
              <Field label={t('password')} htmlFor="pp-pw">
                <input id="pp-pw" type={show ? 'text' : 'password'} value={pw} autoComplete="new-password" onChange={(e) => { setPw(e.target.value); setResult(null); }} />
              </Field>
              <Field label={t('repeat')} htmlFor="pp-pw2">
                <input id="pp-pw2" type={show ? 'text' : 'password'} value={pw2} autoComplete="new-password" onChange={(e) => { setPw2(e.target.value); setResult(null); }} aria-invalid={mismatch} />
              </Field>
            </Row>
            <Checkbox label={t('show')} checked={show} onChange={(e) => setShow(e.target.checked)} />
            {mismatch && <ErrorText>{t('mismatch')}</ErrorText>}
            <Note>{t('forgotten')}</Note>
            <div>
              <label>{t('allow')}</label>
              <Stack>
                {perm('print')}
                {perm('copy')}
                {perm('edit')}
              </Stack>
            </div>
            {!(perms.print && perms.copy && perms.edit) && <Note>{t('limits')}</Note>}
            <Row align="center">
              <Button variant="primary" icon="lock" disabled={!ready || !!step} onClick={protect}>{t(step === 'encrypting' ? 'encrypting' : 'protect')}</Button>
            </Row>
          </Stack>
        </Panel>
      )}
      <ErrorText>{error}</ErrorText>
      {result && file && (
        <Panel result>
          <Row align="center">
            <span>{t('protected', { size: formatBytes(result.size) })}</span>
            <Button variant="primary" icon="download" onClick={() => downloadBlob(result, t('fileName', { name: baseName(file.name) }))}>{tu('download')}</Button>
          </Row>
        </Panel>
      )}
    </Stack>
  );
}
