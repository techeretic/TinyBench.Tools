// The on-device language model (TOOL-112, shared with TOOL-113), run in its own worker
// (llm.worker.ts). Opens a downloaded model from browser storage and streams its text.
import { modelFile } from './ai-models';
import { assetUrl } from '../config';
import type { ModelState } from './ai-runtime';
import { errorText } from '../i18n/error-text';
import { messages } from '../i18n';
import en from '../i18n/en/ai-model';

const t = messages('ai-model', en);

export interface RunResult { text: string; tokens: number; seconds: number; cancelled?: boolean }

export class LocalModel {
  private worker = new Worker(new URL('./llm.worker.ts', import.meta.url), { type: 'module' });
  private constructor(readonly id: string, readonly backend: string) {}
  static open(m: ModelState): Promise<LocalModel> {
    return new Promise((resolve, reject) => {
      const lm = new LocalModel(m.spec.id, m.backend!);
      lm.worker.onmessage = async (e) => {
        if (e.data.type === 'opened') resolve(Object.assign(lm, { backend: e.data.backend }));
        else if (e.data.type === 'error') { lm.worker.terminate(); reject(new Error(errorText(e.data.error))); }
      };
      lm.worker.onerror = (e) => { lm.worker.terminate(); reject(new Error(e.message || t('notStarted'))); };
      (async () => {
        const gen = JSON.parse(await (await modelFile(m.spec, 'generation_config.json')).text());
        const eos = ([] as number[]).concat(gen.eos_token_id ?? []);
        lm.worker.postMessage({ type: 'open', id: m.spec.id, backend: m.backend, ortBase: new URL(assetUrl('vendor/ort/'), location.href).href, model: m.spec.files[0].path, tokenizer: 'tokenizer.json', config: 'config.json', kvType: 'float32', eos });
      })().catch(reject);
    });
  }
  /** Runs one prompt (already in the model's chat format); onText gets the whole text so far. */
  run(prompt: string, onText: (t: string) => void, maxNew = 400): Promise<RunResult> {
    return new Promise((resolve, reject) => {
      this.worker.onmessage = (e) => {
        const d = e.data;
        if (d.type === 'text') onText(d.text);
        else if (d.type === 'done') { onText(d.text); resolve(d); }
        else if (d.type === 'error') reject(new Error(errorText(d.error)));
      };
      this.worker.postMessage({ type: 'run', prompt, maxNew });
    });
  }
  cancel() { this.worker.postMessage({ type: 'cancel' }); }
  close() { this.worker.terminate(); }
}
