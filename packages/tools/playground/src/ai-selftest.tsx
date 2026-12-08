// /ai-selftest/: the on-device AI foundation end to end with a tiny model (TOOL-106).
// Tests drive it (tests/ai-foundation.spec.ts); on the Mac it checks WebGPU by hand.
import { useState } from 'react';
import { registerModels, useModel, ModelPanel, ModelSession, deviceInfo, type ModelSpec } from '../../src';
import { Button, Note, Output } from '../../src/components/ds';
import * as models from '../../src/lib/ai-models';
import * as runtime from '../../src/lib/ai-runtime';

const file = { path: 'model.onnx', bytes: 600101, sha256: '59028efceb4eb5070cda4c1b524262cfbb08fb0e2ccd7d252e586a3573f18659' };
const base: Omit<ModelSpec, 'id' | 'webgpu'> = { name: 'test model', source: 'site', files: [file], memoryMB: 16, license: 'test' };
// The file lives at /models/test-double/; the -gpu and -bad variants reuse it by URL path.
export const testModels: ModelSpec[] = [
  { ...base, id: 'test-double', webgpu: 'preferred' },
  { ...base, id: 'test-double-gpu', webgpu: 'required' },
  { ...base, id: 'test-double-bad', webgpu: 'cpu', files: [{ ...file, sha256: '0'.repeat(64) }] },
  // A site model with a copy: browsers still use only the site (the copy is for the build).
  { ...base, id: 'test-double-site-copy', webgpu: 'cpu', repo: 'test/test-double', revision: 'a'.repeat(40), license: 'MIT', mirror: { repo: 'tinybench/test-double', revision: 'b'.repeat(40) } },
  // A hub model with TinyBench's copy tried first; tests route both URLs.
  { ...base, id: 'test-double-mirror', source: 'hub', webgpu: 'cpu', repo: 'test/test-double', revision: 'a'.repeat(40), license: 'MIT', mirror: { repo: 'tinybench/test-double', revision: 'b'.repeat(40) } },
];
registerModels(...testModels);
Object.assign(window, { ai: { ...models, ...runtime } });

export default function AiSelfTest() {
  const id = new URLSearchParams(location.search).get('model') ?? 'test-double';
  const model = useModel(id);
  const [out, setOut] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      const s = await ModelSession.open(model.spec, model.backend!);
      const r = await s.run({ x: { type: 'float32', dims: [3], data: Float32Array.from([1, 2, 3]) } });
      setOut(`${s.backend}: ${Array.from(r.y.data as Float32Array).join(', ')}`);
      s.close();
    } catch (e) {
      setOut(`error: ${(e as Error).message}`);
    }
    setBusy(false);
  };
  return (
    <main className="pg">
      <h1>On-device AI self-test</h1>
      <div className="tool-root">
        <ModelPanel model={model} />
        {model.status === 'ready' && <p><Button onClick={run} disabled={busy}>Run x + x on [1, 2, 3]</Button></p>}
        {out && <Output data-testid="ai-out">{out}</Output>}
        <Note><button type="button" className="btn ghost" onClick={async () => setOut(JSON.stringify(await deviceInfo()))}>Device info</button></Note>
      </div>
    </main>
  );
}
