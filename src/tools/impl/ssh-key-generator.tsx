import { useEffect, useState } from 'react';
import { Button, CopyButton, ErrorText, Field, Note, Output, Panel, Row, Segmented, Stack, downloadBlob } from '../../components/ds';
import { ed25519Supported, generate, type KeyType, type SshKeyPair } from '../../lib/ssh-key';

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
    catch { setError(type === 'ed25519' ? 'This browser can’t make Ed25519 keys. Choose RSA instead.' : 'Could not generate the key.'); }
    finally { setBusy(false); }
  };

  // octet-stream: with text/plain, browsers append .txt to a name without an extension (id_ed25519.txt).
  const save = (text: string, name: string) => downloadBlob(new Blob([text], { type: 'application/octet-stream' }), name);

  return (
    <Stack>
      <Panel>
        <Row align="end">
          <div>
            <label>Key type</label>
            <Segmented value={type} options={edOk === false ? TYPES.filter((t) => t.value !== 'ed25519') : TYPES} onChange={(v) => { setType(v); setKey(null); }} />
          </div>
          <div className="u-flex-1">
            <Field label="Comment" htmlFor="sk-comment">
              <input id="sk-comment" type="text" value={comment} onChange={(e) => setComment(e.target.value)} placeholder="you@laptop" autoComplete="off" spellCheck={false} />
            </Field>
          </div>
          <Button variant="primary" icon="key" onClick={run} disabled={busy}>{busy ? 'Generating…' : key ? 'Generate another' : 'Generate key pair'}</Button>
        </Row>
        {edOk === false && <Note>This browser can’t make Ed25519 keys, so only RSA is offered. Current versions of the major browsers support Ed25519.</Note>}
        {type !== 'ed25519' && <Note>RSA keys take a moment to generate, longest for 4096-bit. Ed25519 is shorter, faster and the usual choice today.</Note>}
        {error && <ErrorText>{error}</ErrorText>}
      </Panel>

      {key && (
        <>
          <Panel result>
            <Row align="center" bar>
              <h3 className="sk-h">Public key <span className="muted">{key.fileBase}.pub</span></h3>
              <CopyButton text={key.publicKey.trim()} className="btn push" />
              <Button icon="download" onClick={() => save(key.publicKey, `${key.fileBase}.pub`)}>Download</Button>
            </Row>
            <Output data-testid="sk-public" className="sk-out">{key.publicKey.trim()}</Output>
            <p className="note">Put this on servers and sites you log in to, for example in <code>~/.ssh/authorized_keys</code>. It’s safe to share.</p>
          </Panel>

          <Panel result>
            <Row align="center" bar>
              <h3 className="sk-h">Private key <span className="muted">{key.fileBase}</span></h3>
              <CopyButton text={key.privateKey} className="btn push" />
              <Button icon="download" onClick={() => save(key.privateKey, key.fileBase)}>Download</Button>
            </Row>
            <Output data-testid="sk-private" className="sk-out sk-private">{key.privateKey.trim()}</Output>
            <p className="note">Keep this secret, and don’t share it with anyone. Save it as <code>~/.ssh/{key.fileBase}</code>, then run <code>chmod 600 ~/.ssh/{key.fileBase}</code>. It has no passphrase; to add one, run <code>ssh-keygen -p -f ~/.ssh/{key.fileBase}</code>.</p>
          </Panel>

          <Panel>
            <Row align="start">
              <div className="u-flex-1">
                <label>Fingerprint</label>
                <p data-testid="sk-fp" className="mono sk-fp">{key.fingerprint}</p>
                <p className="note">Matches what <code>ssh-keygen -l</code> and servers show for this key, so you can check you’re looking at the same one.</p>
              </div>
              <pre className="sk-art" aria-label="Randomart image of the key" data-testid="sk-art">{key.randomart}</pre>
            </Row>
          </Panel>
        </>
      )}

      <Note>Keys are made by your browser’s built-in cryptography and never leave this page. Nothing is stored: once you leave, the private key is gone unless you saved it.</Note>
    </Stack>
  );
}
