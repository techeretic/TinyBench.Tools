// Make your own flow runner (#53): runs a flow with steps of any kind on a batch of files, in the
// browser. Files go through the steps as "pieces" (a Blob with what it is and its name), so a
// step can give the next one something else than it took: pages as images, images as one PDF,
// a PDF's text.
//
// The work itself is the tools': image steps that follow each other run together through Image
// Flows' runFile (one decode and one encode, the same photo details rules), PDF steps through
// PDF Flows' applyStep and lib/pdf-steps, text steps through lib/text-steps and lib/find-replace.
// Pieces are kept in memory as Blobs (see docs/flows.md for why not OPFS yet). A piece that fails
// is left out and reported; the others go on. Cancelling is checked between pieces and steps.
// Find and replace runs in a worker, so a pattern that never ends can be stopped.
import { runFile } from './flow-run';
import * as pdfFlow from './pdf-flow';
import { applyStep } from './pdf-flow-run';
import { pdfBlob } from './pdf';
import { imagesToPdf, mergePdfs, pdfToImages, pdfToText } from './pdf-steps';
import type { Rule } from './find-replace';
import { changeCase, cleanLines } from './text-steps';
import { uniqueNames } from './watermark';
import { EXT, type OutType } from './image';
import { messages } from '../i18n';
import en from '../i18n/en/make-your-own';
import { tf } from './flow-words';
import {
  MAX_HELD_BYTES, MAX_PIECES, STEP_IO, asImageStep, asPdfStep, chainError, isImageStep, isPdfStep, needsPassword, outputName, stepName,
  type Data, type Recipe, type Step,
} from './own-flow';

const t = messages('make-your-own', en);

/** A file on its way through the steps. `base` is its name without the extension, `from` that of the file it came from. */
interface Piece { type: Data; base: string; ext: string; blob: Blob; from: string }
export interface OwnResult { blob: Blob; name: string }
export interface Failure { name: string; error: string }
/** How far a run is: which step (from 1), and how many of that step's pieces are finished. */
export interface Progress { step: number; steps: number; name: string; done: number; total: number }

const aborted = (signal?: AbortSignal) => { if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError'); };
/** Did the person cancel? An AbortError from anything else is a failure like any other. */
const isAbort = (e: unknown, signal?: AbortSignal) => !!signal?.aborted && (e as Error)?.name === 'AbortError';
const fileOf = (p: Piece) => new File([p.blob], `${p.base}.${p.ext}`, { type: p.blob.type });
const bufferOf = (b: Uint8Array) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
const splitName = (name: string, dflt: string) => { const m = name.match(/^(.*)\.([^.]+)$/); return m && m[1] ? { base: m[1], ext: m[2].toLowerCase() } : { base: name || dflt, ext: dflt }; };

/** Is `f` a file a flow that takes `kind` can work on? */
export function accepts(kind: 'image' | 'pdf' | 'text', f: File): boolean {
  if (kind === 'image') return f.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|avif|bmp)$/i.test(f.name);
  if (kind === 'pdf') return f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
  return f.type.startsWith('text/') || /json|xml|yaml|javascript|sql/.test(f.type) || /\.(txt|log|md|markdown|csv|tsv|json|ya?ml|sql|xml|html?|css|js|ts)$/i.test(f.name);
}

/** The steps as stages: image steps that follow each other are one stage, any other step is its own. */
function stages(steps: Step[]): Step[][] {
  const out: Step[][] = [];
  for (const s of steps) {
    const last = out[out.length - 1];
    if (isImageStep(s) && last && isImageStep(last[0])) last.push(s);
    else out.push([s]);
  }
  return out;
}

/** How long Find and replace may take on one file before it is stopped. */
const REPLACE_MS = 20_000;

/** Find and replace in a worker that is stopped when the run is cancelled or a file takes too long. */
class Replacer {
  private worker: Worker | null = null;
  close() { this.worker?.terminate(); this.worker = null; }
  run(text: string, rule: Rule, signal?: AbortSignal): Promise<string> {
    const worker = (this.worker ??= new Worker(new URL('./text-replace.worker.ts', import.meta.url), { type: 'module' }));
    return new Promise<string>((resolve, reject) => {
      const end = (f: () => void) => { clearTimeout(timer); signal?.removeEventListener('abort', stop); worker.onmessage = worker.onerror = null; f(); };
      const stop = () => end(() => { this.close(); reject(new DOMException('Cancelled', 'AbortError')); });
      const timer = setTimeout(() => end(() => { this.close(); reject(new Error(t('tooSlow'))); }), REPLACE_MS);
      signal?.addEventListener('abort', stop);
      worker.onmessage = (m: MessageEvent<{ text?: string; bad?: string }>) => end(() => (typeof m.data.text === 'string' ? resolve(m.data.text) : reject(new Error(t('badPattern', { reason: m.data.bad ?? '' })))));
      worker.onerror = () => end(() => { this.close(); reject(new Error(tf('cannotProcess'))); });
      worker.postMessage({ text, rule });
    });
  }
}

/** One text-in, text-out step. A regular expression with a mistake fails the piece, so it isn't saved unchanged. */
async function textStep(text: string, step: Step, replacer: Replacer, signal?: AbortSignal): Promise<string> {
  switch (step.kind) {
    case 'text.replace': return step.options.find ? replacer.run(text, step.options, signal) : text;
    case 'text.case': return changeCase(text, step.options.to);
    case 'text.clean': return cleanLines(text, new Set(step.options.on)).join('\n');
    default: return text;
  }
}

async function readText(p: Piece): Promise<string> {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(await p.blob.arrayBuffer()); }
  catch { throw new Error(t('cannotRead')); }
}

/** One piece through one stage of the kind "one in, one out". */
async function each(p: Piece, stage: Step[], signal: AbortSignal | undefined, password: string, replacer: Replacer): Promise<Piece> {
  const step = stage[0];
  if (isImageStep(step)) {
    const r = await runFile(fileOf(p), { v: 1, name: '', steps: stage.filter(isImageStep).map(asImageStep), output: { pattern: '{name}' } }, 1, signal);
    return { type: 'image', blob: r.blob, from: p.from, ...splitName(r.name, p.ext) };
  }
  if (step.kind === 'pdf.to-text') {
    const pages = await pdfToText(await p.blob.arrayBuffer(), undefined, () => !!signal?.aborted);
    aborted(signal);
    // A scan has pages and no text: an empty file would look like a result.
    if (!pages.some((page) => page.trim())) throw new Error(t('noText'));
    const text = pages.map((page, i) => (step.options.markers ? `${t('marker', { page: i + 1 })}\n${page}` : page)).join('\n\n');
    return { type: 'text', base: p.base, from: p.from, ext: 'txt', blob: new Blob([text], { type: 'text/plain' }) };
  }
  if (isPdfStep(step)) {
    const bytes = await applyStep(await p.blob.arrayBuffer(), asPdfStep(step), signal, password);
    return { type: STEP_IO[step.kind].out, base: p.base, from: p.from, ext: 'pdf', blob: pdfBlob(bytes) };
  }
  const text = await textStep(await readText(p), step, replacer, signal);
  return { type: 'text', base: p.base, from: p.from, ext: p.ext, blob: new Blob([text], { type: p.blob.type || 'text/plain' }) };
}

/** All pieces into one: Images to PDF, and Merge. */
async function join(pieces: Piece[], step: Step, signal?: AbortSignal): Promise<Piece> {
  const bytes = step.kind === 'image.to-pdf'
    ? await imagesToPdf(pieces.map((p) => p.blob), step.options, () => !!signal?.aborted)
    : await mergePdfs(await Promise.all(pieces.map((p) => p.blob.arrayBuffer())));
  aborted(signal);
  // Named after the first file dropped, not after what an earlier step made of it (its first page).
  return { type: 'pdf', base: pieces[0].from, from: pieces[0].from, ext: 'pdf', blob: pdfBlob(bytes) };
}

/** One piece into several: PDF to images gives a piece per page. */
async function split(p: Piece, step: Step, signal?: AbortSignal): Promise<Piece[]> {
  if (step.kind !== 'pdf.to-images') return [p];
  const o = asPdfStep(step).options as pdfFlow.ToImagesOpts;
  const pages = await pdfToImages(await p.blob.arrayBuffer(), o.format, o.dpi, undefined, () => !!signal?.aborted);
  aborted(signal); // cancelled while rendering: not some of its pages
  return pages.map((r) => ({ type: 'image' as const, blob: r.blob, from: p.from, ...splitName(pdfFlow.outputName('{name}', `${p.base}.pdf`, 1, o.format, r.page), o.format) }));
}

/**
 * Runs `recipe` on `files`. Tells `onProgress` as each piece of each step finishes. Returns the
 * results with their names, and the files that failed with why. A cancelled run throws an
 * AbortError and keeps nothing. The Protect password is only used here and is never stored.
 */
export async function runFlow(files: File[], recipe: Recipe, onProgress: (p: Progress) => void, signal?: AbortSignal, password = ''): Promise<{ results: OwnResult[]; failures: Failure[] }> {
  const bad = chainError(recipe.steps);
  if (bad) throw new Error(bad);
  if (needsPassword(recipe.steps) && !password) throw new Error(t('needsPassword'));
  const input = recipe.steps.length ? STEP_IO[recipe.steps[0].kind].in : 'image';
  let pieces: Piece[] = files.map((f) => { const n = splitName(f.name, input === 'pdf' ? 'pdf' : input === 'text' ? 'txt' : EXT[f.type as OutType] ?? 'jpg'); return { type: input, blob: f, from: n.base, ...n }; });
  const failures: Failure[] = [];
  const fail = (p: Piece, e: unknown) => failures.push({ name: `${p.base}.${p.ext}`, error: (e as Error)?.message || tf('cannotProcess') });
  const all = stages(recipe.steps);
  const replacer = new Replacer();
  let at = 0;
  try {
  for (const stage of all) {
    aborted(signal);
    at += stage.length;
    if (!pieces.length) break;
    const step = stage[0];
    const say = (done: number, total: number) => !signal?.aborted && onProgress({ step: at, steps: recipe.steps.length, name: stepName(stage[stage.length - 1].kind), done, total });
    const shape = STEP_IO[step.kind].shape;
    say(0, shape === 'join' ? 1 : pieces.length);
    if (shape === 'join') {
      try { pieces = [await join(pieces, step, signal)]; }
      catch (e) { if (isAbort(e, signal)) throw e; for (const p of pieces) fail(p, e); pieces = []; }
      say(1, 1);
      continue;
    }
    const next: Piece[][] = pieces.map(() => []);
    let done = 0, turn = 0, held = 0, made = 0;
    const work = async () => {
      while (turn < pieces.length) {
        const i = turn++;
        aborted(signal);
        try { next[i] = shape === 'split' ? await split(pieces[i], step, signal) : [await each(pieces[i], stage, signal, password, replacer)]; }
        catch (e) { if (isAbort(e, signal)) throw e; fail(pieces[i], e); }
        // What a step makes can be far more than it took (every page as an image): stop before memory runs out.
        made += next[i].length;
        for (const p of next[i]) held += p.blob.size;
        if (made > MAX_PIECES || held > MAX_HELD_BYTES) throw new Error(t('tooMuch'));
        say(++done, pieces.length);
      }
    };
    // Photos two at a time, as in Image Flows; PDFs and text one at a time (pdf.js and qpdf work on one).
    // Both are waited for, so a cancelled run has nothing still working when it ends.
    const ended = await Promise.allSettled(Array.from({ length: isImageStep(step) ? Math.min(2, pieces.length) : 1 }, work));
    aborted(signal);
    const broke = ended.find((r) => r.status === 'rejected');
    if (broke) throw (broke as PromiseRejectedResult).reason;
    pieces = next.flat();
  }
  } finally { replacer.close(); }
  aborted(signal);
  const names = uniqueNames(pieces.map((p, i) => outputName(recipe.output.pattern, p.base, i + 1, p.ext)));
  return { results: pieces.map((p, i) => ({ blob: p.blob, name: names[i] })), failures };
}

/** All results in one ZIP, stored as they are (most are already compressed). */
export async function zipResults(results: OwnResult[]): Promise<Blob> {
  const { zip } = await import('fflate');
  const input: Record<string, [Uint8Array, { level: 0 }]> = {};
  for (const r of results) input[r.name] = [new Uint8Array(await r.blob.arrayBuffer()), { level: 0 }];
  const out = await new Promise<Uint8Array>((res, rej) => zip(input, (err, data) => (err ? rej(err) : res(data))));
  return new Blob([out as BlobPart], { type: 'application/zip' });
}
