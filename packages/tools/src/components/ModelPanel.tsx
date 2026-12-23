import Icon from './Icon';
import { Button, ErrorText, Meter, Note, Row } from './ds';
import { fmtMB, type ModelState } from '../lib/ai-runtime';
import { modelHosts, modelSource, type ModelSpec } from '../lib/ai-models';
import { modelName } from '../lib/model-name';
import { toolsConfig } from '../config';
import { tu } from './ui';
import { messages } from '../i18n';
import en from '../i18n/en/ai-model';

const t = messages('ai-model', en);

/**
 * The notice every AI tool shows before and during its model download (TOOL-106), like
 * NetworkNote for the network tools: what downloads, how big, from where, and that the
 * user's files stay on the device. Then the download button, progress with Cancel, and the
 * device line once the model is ready. The tool renders its own UI below it.
 */
/** The model's published name (linked to its page at the pinned version), license and version. */
export function ModelSource({ spec }: { spec: ModelSpec }) {
  const s = modelSource(spec);
  if (!s) return null;
  return (
    <span className="model-source" data-testid="model-source">
      {t.rich('source', { link: (c) => <a href={s.url} target="_blank" rel="noopener noreferrer">{c}</a> }, { name: s.name, license: s.license, version: s.version })}
      {s.copyUrl && <> · <a href={s.copyUrl} target="_blank" rel="noopener noreferrer">{t('ourCopy')}</a></>}
    </span>
  );
}

/** `filesStay={false}` leaves out "Your files never leave your device", for when a provider gets parts of them. */
export function ModelNote({ model, filesStay = true }: { model: ModelState; filesStay?: boolean }) {
  const { spec, total } = model;
  const [host, other] = modelHosts(spec);
  const values = { model: modelName(spec), size: fmtMB(total), host };
  return (
    <p className="net-note model-note" data-testid="model-note">
      <Icon name="ai" size={15} />
      <span>
        {other ? t(filesStay ? 'noteFallback' : 'noteFallbackOnly', { ...values, other }) : t(filesStay ? 'note' : 'noteOnly', values)}
        {' '}<ModelSource spec={spec} />
      </span>
    </p>
  );
}

export default function ModelPanel({ model, filesStay }: { model: ModelState; filesStay?: boolean }) {
  const { status, loaded, total, message, backend } = model;
  const pct = total ? Math.floor((loaded / total) * 100) : 0;
  return (
    <div className="model-panel" data-testid="model-panel" data-status={status}>
      {status !== 'ready' && <ModelNote model={model} filesStay={filesStay} />}
      {status === 'checking' && <Note>{t('checking')}</Note>}
      {status === 'unsupported' && <ErrorText>{message}</ErrorText>}
      {(status === 'needed' || status === 'error') && (
        <Row align="center">
          <Button variant="primary" icon="download" onClick={model.download}>
            {loaded > 0 ? t('resume', { saved: fmtMB(loaded), size: fmtMB(total) }) : t('download', { size: fmtMB(total) })}
          </Button>
        </Row>
      )}
      {status === 'error' && <ErrorText>{message}</ErrorText>}
      {status === 'downloading' && (
        <Row align="center">
          <div className="model-progress">
            <Meter value={total ? loaded / total : 0} label={t('progress')} />
            <Note aria-live="polite">{t('downloading', { saved: fmtMB(loaded), size: fmtMB(total), percent: pct })}</Note>
          </div>
          <Button onClick={model.cancel}>{tu('cancel')}</Button>
        </Row>
      )}
      {status === 'ready' && backend && (
        <Note className="model-ready" data-testid="model-ready">
          <Icon name="ai" size={14} /> {t.rich(backend === 'webgpu' ? 'readyGpu' : 'readyCpu', { link: (c) => <a href={toolsConfig().href({ page: 'settings' })}>{c}</a> }, { model: modelName(model.spec), size: fmtMB(total) })} <ModelSource spec={model.spec} />
        </Note>
      )}
    </div>
  );
}
