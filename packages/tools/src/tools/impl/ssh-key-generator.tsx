import { useEffect, useState } from 'react';
import { Button, CopyButton, ErrorText, Field, Note, Output, Panel, Row, Segmented, Stack, downloadBlob } from '../../components/ds';
import { tu } from '../../components/ui';
import { ed25519Supported, generate, type KeyType, type SshKeyPair } from '../../lib/ssh-key';
import { messages } from '../../i18n';
import en from '../../i18n/en/ssh-key-generator';

const t = messages('ssh-key-generator', en);
/** Files and commands are the same in every language, so messages get them as values. */
const CODE = { code: (c: string) => <code>{c}</code> };

const TYPES: { value: KeyType; label: string }[] = [
  { value: 'ed25519', label: 'Ed25519' },
  { value: 'rsa-3072', label: 'RSA 3072' },
  { value: 'rsa-4096', label: 'RSA 4096' },
];

export default function SshKeyGenerator() {
  const [type, setType] = useState<KeyType>('ed25519');
  const [comment, setComment] = useState('');
  const [edOk, setEdOk] = useState<boolean | null>(null);
  const [key, setKey] = useState<SshKeyPair | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { void ed25519Supported().then((ok) => { setEdOk(ok); if (!ok) setType('rsa-3072'); }); }, []);

  const run = async () => {
    setBusy(true); setError('');
    try { setKey(await generate(type, comment)); }
    catch { setError(t(type === 'ed25519' ? 'chooseRsa' : 'failed')); }
    finally { setBusy(false); }
  };

  // octet-stream: with text/plain, browsers append .txt to a name without an extension (id_ed25519.txt).
  const save = (text: string, name: string) => downloadBlob(new Blob([text], { type: 'application/octet-stream' }), name);

  return (
    <Stack>
      <Panel>
        <Row align="end">
          <div>
            <label>{t('type')}</label>
            <Segmented value={type} options={edOk === false ? TYPES.filter((x) => x.value !== 'ed25519') : TYPES} onChange={(v) => { setType(v); setKey(null); }} />
          </div>
          <div className="u-flex-1">
            <Field label={t('comment')} htmlFor="sk-comment">
              <input id="sk-comment" type="text" value={comment} onChange={(e) => setComment(e.target.value)} placeholder={t('commentHint')} autoComplete="off" spellCheck={false} />
            </Field>
          </div>
          <Button variant="primary" icon="key" onClick={run} disabled={busy}>{t(busy ? 'generating' : key ? 'another' : 'generate')}</Button>
        </Row>
        {edOk === false && <Note>{t('noEd25519')}</Note>}
        {type !== 'ed25519' && <Note>{t('rsaSlow')}</Note>}
        {error && <ErrorText>{error}</ErrorText>}
      </Panel>

      {key && (
        <>
          <Panel result>
            <Row align="center" bar>
              <h3 className="sk-h">{t('public')} <span className="muted">{`${key.fileBase}.pub`}</span></h3>{/* text-ok: a file name */}
              <CopyButton text={key.publicKey.trim()} className="btn push" />
              <Button icon="download" onClick={() => save(key.publicKey, `${key.fileBase}.pub`)}>{tu('download')}</Button>
            </Row>
            <Output data-testid="sk-public" className="sk-out">{key.publicKey.trim()}</Output>
            <p className="note">{t.rich('publicAbout', CODE, { path: '~/.ssh/authorized_keys' })}</p>
          </Panel>

          <Panel result>
            <Row align="center" bar>
              <h3 className="sk-h">{t('private')} <span className="muted">{key.fileBase}</span></h3>
              <CopyButton text={key.privateKey} className="btn push" />
              <Button icon="download" onClick={() => save(key.privateKey, key.fileBase)}>{tu('download')}</Button>
            </Row>
            <Output data-testid="sk-private" className="sk-out sk-private">{key.privateKey.trim()}</Output>
            <p className="note">{t.rich('privateAbout', CODE, { path: `~/.ssh/${key.fileBase}`, chmod: `chmod 600 ~/.ssh/${key.fileBase}`, keygen: `ssh-keygen -p -f ~/.ssh/${key.fileBase}` })}</p>
          </Panel>

          <Panel>
            <Row align="start">
              <div className="u-flex-1">
                <label>{t('fingerprint')}</label>
                <p data-testid="sk-fp" className="mono sk-fp">{key.fingerprint}</p>
                <p className="note">{t.rich('fingerprintAbout', CODE, { keygen: 'ssh-keygen -l' })}</p>
              </div>
              <pre className="sk-art" aria-label={t('randomart')} data-testid="sk-art">{key.randomart}</pre>
            </Row>
          </Panel>
        </>
      )}

      <Note>{t('privacy')}</Note>
    </Stack>
  );
}
