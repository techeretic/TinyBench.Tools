import Icon from './Icon';
import { Button, ErrorText, Meter, Note, Row } from './ds';
import { backendLabel, fmtMB, type ModelState } from '../lib/ai-runtime';
import { modelHosts, modelSource, type ModelSpec } from '../lib/ai-models';
import { toolsConfig } from '../config';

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
      Model: <a href={s.url} target="_blank" rel="noopener noreferrer">{s.name}</a> · {s.license} license · version {s.version}
      {s.copyUrl && <> · <a href={s.copyUrl} target="_blank" rel="noopener noreferrer">TinyBench’s copy</a></>}
    </span>
  );
}

export function ModelNote({ model }: { model: ModelState }) {
  const { spec, total } = model;
  return (
    <p className="net-note model-note" data-testid="model-note">
      <Icon name="ai" size={15} />
      <span>
        This tool runs an AI model on your device. The first time, it downloads the {spec.name} ({fmtMB(total)}) from {modelHosts(spec)[0]}{modelHosts(spec)[1] ? ` (or ${modelHosts(spec)[1]} if that’s unavailable)` : ''}, once.
        It’s saved in this browser, so the tool then works offline. Your files never leave your device.
        {' '}<ModelSource spec={spec} />
      </span>
    </p>
  );
}

export default function ModelPanel({ model }: { model: ModelState }) {
  const { status, loaded, total, message, backend } = model;
  const pct = total ? Math.floor((loaded / total) * 100) : 0;
  return (
    <div className="model-panel" data-testid="model-panel" data-status={status}>
      {status !== 'ready' && <ModelNote model={model} />}
      {status === 'checking' && <Note>Checking this device…</Note>}
      {status === 'unsupported' && <ErrorText>{message}</ErrorText>}
      {(status === 'needed' || status === 'error') && (
        <Row align="center">
          <Button variant="primary" icon="download" onClick={model.download}>
            {loaded > 0 ? `Resume download (${fmtMB(loaded)} of ${fmtMB(total)} saved)` : `Download the model (${fmtMB(total)})`}
          </Button>
        </Row>
      )}
      {status === 'error' && <ErrorText>{message}</ErrorText>}
      {status === 'downloading' && (
        <Row align="center">
          <div className="model-progress">
            <Meter value={total ? loaded / total : 0} label="Model download progress" />
            <Note aria-live="polite">Downloading: {fmtMB(loaded)} of {fmtMB(total)} ({pct}%)</Note>
          </div>
          <Button onClick={model.cancel}>Cancel</Button>
        </Row>
      )}
      {status === 'ready' && backend && (
        <Note className="model-ready" data-testid="model-ready">
          <Icon name="ai" size={14} /> {backendLabel(backend)}. The {model.spec.name} is saved in this browser ({fmtMB(total)}); you can delete it in <a href={toolsConfig().href({ page: 'settings' })}>Settings</a>. <ModelSource spec={model.spec} />
        </Note>
      )}
    </div>
  );
}
