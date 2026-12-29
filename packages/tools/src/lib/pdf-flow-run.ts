// PDF Flows runner (#109, part of #54): runs a recipe on a batch of PDFs, on the main thread.
// PDF rendering and pdf-lib work on the main thread (as in the PDF tools), and the qpdf worker
// is a singleton, so files run one at a time. A file that fails doesn't stop the others, and
// cancelling is checked between files and steps. See docs/flows.md.
import { encrypt } from './qpdf';
import { uniqueNames } from './watermark';
import { pdfBlob } from './pdf';
import { compressPdf, mergePdfs, pageNumberFormat, pageNumbersPdf, pdfToImages, rotatePdf, watermarkPdf } from './pdf-steps';
import { messages } from '../i18n';
import en from '../i18n/en/pdf-flows';
import { tf } from './flow-words';
import { chainError, outputName, type Recipe, type Step } from './pdf-flow';

const t = messages('pdf-flows', en);

export interface PdfFlowResult { blob: Blob; name: string }

export type ItemState =
  | { state: 'waiting' }
  | { state: 'running' }
  | { state: 'done' }
  | { state: 'failed'; error: string }
  | { state: 'cancelled' };

/** Gives clashing names " (2)", " (3)"…, so no result overwrites another in the list or the ZIP (#116). */
const distinct = (results: PdfFlowResult[]): PdfFlowResult[] => {
  const names = uniqueNames(results.map((r) => r.name));
  return results.map((r, k) => ({ ...r, name: names[k] }));
};

const aborted = (signal?: AbortSignal) => { if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError'); };

/** One PDF-in, PDF-out step. `to-images` and `merge` are handled by the batch, not here. */
export async function applyStep(data: ArrayBuffer, step: Step, signal?: AbortSignal, password = ''): Promise<Uint8Array> {
  aborted(signal);
  switch (step.kind) {
    case 'rotate': return rotatePdf(data, step.options.angle);
    case 'watermark': return watermarkPdf(data, step.options);
    case 'page-numbers': return pageNumbersPdf(data, { ...step.options, format: pageNumberFormat(step.options.format) });
    case 'compress': return compressPdf(data, step.options.level, step.options.gray);
    case 'protect': return encrypt(new Uint8Array(data), password, step.options);
    case 'merge': case 'to-images': throw new Error(`Step ${step.kind} is handled by the batch, not per file.`); // text-ok: a mistake in the code, which nobody sees
  }
}

async function applySteps(data: ArrayBuffer, steps: Step[], signal?: AbortSignal, password = ''): Promise<ArrayBuffer> {
  let current = data;
  for (const step of steps) {
    const bytes = await applyStep(current, step, signal, password);
    current = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  }
  return current;
}

/**
 * Runs `recipe` on `files`. Calls `onItem` as each file starts, finishes or fails.
 * Returns the results (one per file, or one per page with PDF to images; a single one after a
 * Merge). The protect password is only used here and is never stored.
 */
export async function runBatch(files: File[], recipe: Recipe, onItem: (i: number, s: ItemState) => void, signal?: AbortSignal, password = ''): Promise<PdfFlowResult[]> {
  const bad = chainError(recipe.steps);
  if (bad) throw new Error(bad);
  if (recipe.steps.some((s) => s.kind === 'protect') && !password) throw new Error(t('needsPasswordLong'));
  const results: PdfFlowResult[] = [];
  const fail = (i: number, e: unknown) => onItem(i, (e as Error).name === 'AbortError' ? { state: 'cancelled' } : { state: 'failed', error: (e as Error).message || tf('cannotProcess') });
  const mergeAt = recipe.steps.findIndex((s) => s.kind === 'merge');

  if (mergeAt === -1) {
    for (let i = 0; i < files.length; i++) {
      if (signal?.aborted) { onItem(i, { state: 'cancelled' }); continue; }
      onItem(i, { state: 'running' });
      try {
        // A file's results are kept only if the run wasn't cancelled while it was working (#117):
        // PDF to images stops early on cancel and would otherwise leave some of its pages behind.
        const out: PdfFlowResult[] = [];
        const last = recipe.steps[recipe.steps.length - 1];
        if (last?.kind === 'to-images') {
          const data = await applySteps(await files[i].arrayBuffer(), recipe.steps.slice(0, -1), signal, password);
          const rendered = await pdfToImages(data, last.options.format, last.options.dpi, undefined, () => !!signal?.aborted);
          for (const r of rendered) out.push({ blob: r.blob, name: outputName(recipe.output.pattern, files[i].name, i + 1, last.options.format, r.page) });
        } else {
          out.push({ blob: pdfBlob(new Uint8Array(await applySteps(await files[i].arrayBuffer(), recipe.steps, signal, password))), name: outputName(recipe.output.pattern, files[i].name, i + 1, 'pdf') });
        }
        aborted(signal);
        results.push(...out);
        onItem(i, { state: 'done' });
      } catch (e) { fail(i, e); }
    }
    return distinct(results);
  }

  // Merge: steps before it run on each file, steps after it run once on the merged file.
  const before = recipe.steps.slice(0, mergeAt);
  const after = recipe.steps.slice(mergeAt + 1);
  const docs: { name: string; data: ArrayBuffer }[] = [];
  const contributors: number[] = [];
  for (let i = 0; i < files.length; i++) {
    if (signal?.aborted) { onItem(i, { state: 'cancelled' }); continue; }
    onItem(i, { state: 'running' });
    try {
      docs.push({ name: files[i].name, data: await applySteps(await files[i].arrayBuffer(), before, signal, password) });
      contributors.push(i);
    } catch (e) { fail(i, e); }
  }
  if (!docs.length || signal?.aborted) { for (const i of contributors) onItem(i, { state: 'cancelled' }); return []; }
  try {
    const out: PdfFlowResult[] = [];
    const merged = await mergePdfs(docs.map((d) => d.data));
    const last = after[after.length - 1];
    if (last?.kind === 'to-images') {
      const base = await applySteps(merged.buffer.slice(merged.byteOffset, merged.byteOffset + merged.byteLength) as ArrayBuffer, after.slice(0, -1), signal, password);
      const rendered = await pdfToImages(base, last.options.format, last.options.dpi, undefined, () => !!signal?.aborted);
      for (const r of rendered) out.push({ blob: r.blob, name: outputName(recipe.output.pattern, docs[0].name, 1, last.options.format, r.page) });
    } else {
      out.push({ blob: pdfBlob(new Uint8Array(await applySteps(merged.buffer.slice(merged.byteOffset, merged.byteOffset + merged.byteLength) as ArrayBuffer, after, signal, password))), name: outputName(recipe.output.pattern, docs[0].name, 1, 'pdf') });
    }
    aborted(signal); // cancelled while working: keep nothing (#117)
    results.push(...out);
    for (const i of contributors) onItem(i, { state: 'done' });
  } catch (e) {
    for (const i of contributors) fail(i, e);
  }
  return distinct(results);
}

/** All results in one ZIP, stored as they are (they're already compressed). */
export async function zipResults(results: PdfFlowResult[]): Promise<Blob> {
  const { zip } = await import('fflate');
  const input: Record<string, [Uint8Array, { level: 0 }]> = {};
  for (const r of results) input[r.name] = [new Uint8Array(await r.blob.arrayBuffer()), { level: 0 }];
  const out = await new Promise<Uint8Array>((res, rej) => zip(input, (err, data) => (err ? rej(err) : res(data))));
  return new Blob([out as BlobPart], { type: 'application/zip' });
}
