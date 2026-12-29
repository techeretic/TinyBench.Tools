// Make your own flow (#53): one flow with steps from any offline tools. Pure data and checks, with
// no DOM, so tests can import it in Node. Running a flow on files is in own-flow-run.ts.
//
// A step's kind is "<what it takes>.<name>": image.resize, pdf.merge, text.clean. The image and PDF
// steps are the ones of Image Flows and PDF Flows (lib/flow.ts, lib/pdf-flow.ts): this file checks
// and saves them through those, so a step means the same in every flow. Steps that go from one kind
// of file to another (image.to-pdf, pdf.to-images, pdf.to-text) are what lets a flow mix them.
// Design note: docs/flows.md in the TinyBench.Tools repo.
import * as image from './flow';
import * as pdf from './pdf-flow';
import type { ImagesToPdfOpts } from './pdf-steps';
import { CASES, CLEAN_OPS, type Case, type CleanOp } from './text-steps';
import { compile } from './find-replace';
import { messages } from '../i18n';
import en from '../i18n/en/make-your-own';
import { openSaved, openWords, saveWords, tf, type Words, readyWords } from './flow-words';

const t = messages('make-your-own', en);

/** What goes from one step to the next. Nothing takes a `protected` PDF. */
export type Data = 'image' | 'pdf' | 'text' | 'protected';
export type Group = 'image' | 'pdf' | 'text';
export const GROUPS: Group[] = ['image', 'pdf', 'text'];

/** `each`: one file in, one out. `join`: all files in, one out. `split`: one file in, several out. */
export type Shape = 'each' | 'join' | 'split';
export const STEP_IO = {
  'image.resize': { in: 'image', out: 'image', shape: 'each' },
  'image.convert': { in: 'image', out: 'image', shape: 'each' },
  'image.compress': { in: 'image', out: 'image', shape: 'each' },
  'image.watermark': { in: 'image', out: 'image', shape: 'each' },
  'image.strip': { in: 'image', out: 'image', shape: 'each' },
  'image.to-pdf': { in: 'image', out: 'pdf', shape: 'join' },
  'pdf.rotate': { in: 'pdf', out: 'pdf', shape: 'each' },
  'pdf.watermark': { in: 'pdf', out: 'pdf', shape: 'each' },
  'pdf.page-numbers': { in: 'pdf', out: 'pdf', shape: 'each' },
  'pdf.compress': { in: 'pdf', out: 'pdf', shape: 'each' },
  'pdf.merge': { in: 'pdf', out: 'pdf', shape: 'join' },
  'pdf.to-images': { in: 'pdf', out: 'image', shape: 'split' },
  'pdf.to-text': { in: 'pdf', out: 'text', shape: 'each' },
  'pdf.protect': { in: 'pdf', out: 'protected', shape: 'each' },
  'text.replace': { in: 'text', out: 'text', shape: 'each' },
  'text.case': { in: 'text', out: 'text', shape: 'each' },
  'text.clean': { in: 'text', out: 'text', shape: 'each' },
} as const satisfies Record<string, { in: Group; out: Data; shape: Shape }>;

export type StepKind = keyof typeof STEP_IO;
export const STEP_KINDS = Object.keys(STEP_IO) as StepKind[];
export const groupOf = (kind: StepKind): Group => STEP_IO[kind].in;

export type ToPdfOpts = ImagesToPdfOpts;
export interface ToTextOpts { markers: boolean }
export interface ReplaceOpts { find: string; replace: string; regex: boolean; matchCase: boolean; wholeWord: boolean }
export interface CaseOpts { to: Case }
export interface CleanOpts { on: CleanOp[] }

/** The steps this file has of its own; the others belong to Image Flows and PDF Flows. */
type OwnStep =
  | { id: string; kind: 'image.to-pdf'; options: ToPdfOpts }
  | { id: string; kind: 'pdf.to-text'; options: ToTextOpts }
  | { id: string; kind: 'text.replace'; options: ReplaceOpts }
  | { id: string; kind: 'text.case'; options: CaseOpts }
  | { id: string; kind: 'text.clean'; options: CleanOpts };
type ImageKind = `image.${image.StepKind}`;
type PdfKind = `pdf.${pdf.StepKind}`;
export type Step =
  | OwnStep
  | { id: string; kind: ImageKind; options: image.Step['options'] }
  | { id: string; kind: PdfKind; options: pdf.Step['options'] };

export interface Recipe {
  v: 1;
  name: string;
  steps: Step[];
  output: { pattern: string };
}

const IMAGE_KINDS = new Set<string>(image.STEP_KINDS.map((k) => `image.${k}`));
const PDF_KINDS = new Set<string>(pdf.STEP_KINDS.map((k) => `pdf.${k}`));
/** Is it a step of Image Flows? Those run together on one canvas (lib/flow-run.ts). */
export const isImageStep = (s: Step): s is Extract<Step, { kind: ImageKind }> => IMAGE_KINDS.has(s.kind);
export const isPdfStep = (s: Step): s is Extract<Step, { kind: PdfKind }> => PDF_KINDS.has(s.kind);
/** The step as Image Flows and PDF Flows know it. */
export const asImageStep = (s: Extract<Step, { kind: ImageKind }>) => ({ id: s.id, kind: s.kind.slice('image.'.length), options: s.options }) as image.Step;
export const asPdfStep = (s: Extract<Step, { kind: PdfKind }>) => ({ id: s.id, kind: s.kind.slice('pdf.'.length), options: s.options }) as pdf.Step;

/** Names that this page words differently, because here something can follow the step. */
const OWN_ABOUT = new Set<string>(['pdf.to-images', 'pdf.protect']);
export function stepName(kind: StepKind): string {
  if (IMAGE_KINDS.has(kind)) return image.stepName(kind.slice('image.'.length) as image.StepKind);
  if (PDF_KINDS.has(kind)) return pdf.stepName(kind.slice('pdf.'.length) as pdf.StepKind);
  return t(kind as OwnStep['kind']);
}
export function stepAbout(kind: StepKind): string {
  if (OWN_ABOUT.has(kind)) return t(`${kind as 'pdf.to-images' | 'pdf.protect'}About`);
  if (IMAGE_KINDS.has(kind)) return image.stepAbout(kind.slice('image.'.length) as image.StepKind);
  if (PDF_KINDS.has(kind)) return pdf.stepAbout(kind.slice('pdf.'.length) as pdf.StepKind);
  return t(`${kind as OwnStep['kind']}About`);
}
export const dataName = (d: Data) => t(d);
export const groupName = (g: Group) => t(`${g}Steps`);
/** "Images → PDF": what a step takes and gives. */
export const stepIo = (kind: StepKind) => t('io', { from: dataName(STEP_IO[kind].in), to: dataName(STEP_IO[kind].out) });

/** Words of the ready-made flows, saved in English with their id (./flow-words). */
const NAMES: Words = {
  untitled: { en: 'Untitled flow', own: () => tf('untitled') },
  photosToPdf: { en: 'Photos to one PDF', own: () => t('photosToPdf') },
  pagesToWeb: { en: 'PDF pages to web images', own: () => t('pagesToWeb') },
  textFromPdfs: { en: 'Clean text from PDFs', own: () => t('textFromPdfs') },
};

// Every step gets its id here: Image Flows and PDF Flows each count their own, and two that count
// alike in the same millisecond would give two steps of one flow the same id.
/** The names of the ready-made flows, for the Flows page's list of saved ones. */
export const readyNames = () => readyWords(NAMES);

let seq = 0;
const newId = () => `o${Date.now().toString(36)}${(seq++).toString(36)}`;

const str = (v: unknown, max: number, dflt: string) => (typeof v === 'string' ? v.slice(0, max) : dflt);
const bool = (v: unknown, dflt: boolean) => (typeof v === 'boolean' ? v : dflt);
const oneOf = <T extends string | number>(v: unknown, list: readonly T[], dflt: T): T => (list.includes(v as T) ? (v as T) : dflt);

/** The longest text a Find and replace step can look for or put in. */
export const MAX_FIND = 500;
export const MARGINS = [0, 24, 56] as const;

/** One step from anywhere, checked; null when this page doesn't know it. */
export function cleanStep(raw: unknown): Step | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as { kind?: unknown; options?: Record<string, unknown> };
  if (typeof r.kind !== 'string' || !Object.hasOwn(STEP_IO, r.kind)) return null;
  const kind = r.kind as StepKind;
  const o = r.options && typeof r.options === 'object' ? r.options : {};
  if (IMAGE_KINDS.has(kind)) {
    const s = image.cleanStep({ kind: kind.slice('image.'.length), options: o });
    return s && ({ id: newId(), kind, options: s.options } as Step);
  }
  if (PDF_KINDS.has(kind)) {
    const s = pdf.cleanStep({ kind: kind.slice('pdf.'.length), options: o });
    return s && ({ id: newId(), kind, options: s.options } as Step);
  }
  const id = newId();
  switch (kind as OwnStep['kind']) {
    case 'image.to-pdf': return { id, kind: 'image.to-pdf', options: { size: oneOf(o.size, ['a4', 'letter', 'fit'] as const, 'a4'), orient: oneOf(o.orient, ['auto', 'portrait', 'landscape'] as const, 'auto'), margin: oneOf(o.margin, MARGINS, 24) } };
    case 'pdf.to-text': return { id, kind: 'pdf.to-text', options: { markers: bool(o.markers, false) } };
    case 'text.replace': return { id, kind: 'text.replace', options: { find: str(o.find, MAX_FIND, ''), replace: str(o.replace, MAX_FIND, ''), regex: bool(o.regex, false), matchCase: bool(o.matchCase, false), wholeWord: bool(o.wholeWord, false) } };
    case 'text.case': return { id, kind: 'text.case', options: { to: oneOf(o.to, CASES, 'lower') } };
    case 'text.clean': return { id, kind: 'text.clean', options: { on: CLEAN_OPS.filter((op) => Array.isArray(o.on) && o.on.includes(op)) } };
  }
}

/** A new step with the settings it starts with. */
export function makeStep(kind: StepKind): Step {
  if (IMAGE_KINDS.has(kind)) return { ...image.makeStep(kind.slice('image.'.length) as image.StepKind), id: newId(), kind } as Step;
  if (PDF_KINDS.has(kind)) return { ...pdf.makeStep(kind.slice('pdf.'.length) as pdf.StepKind), id: newId(), kind } as Step;
  return cleanStep({ kind, options: kind === 'text.clean' ? { on: ['trim', 'empty'] } : {} })!;
}

/** One step as saved and shared: no id, and ready-made words in English with their id. */
function stepJson(s: Step): { kind: StepKind; options: object } {
  if (isImageStep(s)) return { kind: s.kind, options: image.stepJson(asImageStep(s)).options };
  if (isPdfStep(s)) return { kind: s.kind, options: pdf.stepJson(asPdfStep(s)).options };
  return { kind: s.kind, options: s.options };
}

/* ---------------- The order of steps ---------------- */

/** What a flow takes: what its first step takes. Null before it has a step. */
export const inputOf = (steps: Step[]): Group | null => (steps.length ? STEP_IO[steps[0].kind].in : null);
/** What a flow gives: what its last step gives. */
export const outputOf = (steps: Step[]): Data | null => (steps.length ? STEP_IO[steps[steps.length - 1].kind].out : null);

/** Can `next` follow `prev`? Any step can be first. */
export const fits = (prev: StepKind | null, next: StepKind) => !prev || STEP_IO[prev].out === STEP_IO[next].in;
/** Can `next` be added at the end of `steps`? */
export const canAdd = (steps: Step[], next: StepKind) => fits(steps.length ? steps[steps.length - 1].kind : null, next);

/** The first place where a step doesn't get what it takes, or -1. */
const misfit = (steps: { kind: StepKind }[]) => steps.findIndex((s, i) => i > 0 && !fits(steps[i - 1].kind, s.kind));

/** Why `steps` can't run, or null if they can. The one order check: adding, moving, loading and running use it. */
export function chainError(steps: Step[]): string | null {
  const i = misfit(steps);
  return i === -1 ? null : t('cantFollow', { step: stepName(steps[i].kind), prev: stepName(steps[i - 1].kind) });
}

export const needsPassword = (steps: Step[]) => steps.some((s) => s.kind === 'pdf.protect');

/** What a flow will do that a person should know before running it, in words. */
export function flowSummary(steps: Step[]): string {
  const parts: string[] = [];
  const canvas = steps.filter(isImageStep).map(asImageStep);
  // Photo details: only said when the flow starts with photos and changes them. Then it is exactly what Image Flows does.
  if (inputOf(steps) === 'image' && canvas.length) parts.push(image.detailsSummary(canvas));
  // Photos that go straight into a PDF take their details with them: nothing before the PDF says so otherwise.
  if (steps[0]?.kind === 'image.to-pdf') parts.push(t('keepsDetails', { strip: image.stepName('strip') }));
  if (steps.some((s) => STEP_IO[s.kind].shape === 'join')) parts.push(t('willJoin'));
  if (needsPassword(steps)) parts.push(t('willProtect'));
  return parts.join(' ');
}

/* ---------------- Checking recipes from files, links and storage ---------------- */

export const MAX_STEPS = 20;
export const DEFAULT_PATTERN = '{name}';
/** Batch guards: files are kept in memory between steps, so a batch is capped before any work starts. */
export const MAX_FILES = 50;
export const MAX_TOTAL_BYTES = 200 * 1024 * 1024; // 200 MB
/** What the steps may hold between them: a PDF's pages as images can be far more than the PDF was. */
export const MAX_PIECES = 1000;
export const MAX_HELD_BYTES = 600 * 1024 * 1024; // 600 MB

/** The caps for a flow: PDFs are the heaviest to work on, so a flow that takes them has PDF Flows' caps. */
export const limitsFor = (steps: Step[]) =>
  inputOf(steps) === 'pdf' ? { files: pdf.MAX_FILES, bytes: pdf.MAX_TOTAL_BYTES } : { files: MAX_FILES, bytes: MAX_TOTAL_BYTES };

/**
 * Checks a recipe from anywhere (a file, a link, storage). Steps this page doesn't know are left
 * out, and the rest stops where a step no longer gets what it takes. Throws a message for the user
 * if it isn't a recipe at all.
 */
export function parseRecipe(raw: unknown): Recipe {
  if (!raw || typeof raw !== 'object' || !Array.isArray((raw as Recipe).steps)) throw new Error(t('notRecipe'));
  const r = raw as Partial<Recipe> & { v?: unknown; nameId?: unknown };
  if (Number(r.v) > 1) throw new Error(t('newerRecipe'));
  let steps = (r.steps as unknown[]).slice(0, MAX_STEPS).map(cleanStep).filter((s): s is Step => s !== null);
  const bad = misfit(steps);
  if (bad !== -1) steps = steps.slice(0, bad);
  const pattern = str(r.output?.pattern, 100, DEFAULT_PATTERN).trim() || DEFAULT_PATTERN;
  const name = str(r.name, 80, '').trim() || tf('untitled');
  return { v: 1, name: openWords(NAMES, name, r.nameId), steps, output: { pattern } };
}

/**
 * A recipe from a link or a file. One that would lose a step is refused: a flow without its
 * “Remove photo details” or Protect step looks complete, and isn't. Throws a message for the user.
 */
export function openRecipe(raw: unknown): Recipe {
  const r = parseRecipe(raw);
  const all = (raw as { steps: unknown[] }).steps;
  if (all.length > MAX_STEPS) throw new Error(tf('tooManySteps', { max: MAX_STEPS }));
  const cleaned = all.map(cleanStep);
  if (cleaned.some((s) => !s)) throw new Error(tf('unknownStep'));
  const bad = chainError(cleaned as Step[]);
  if (bad) throw new Error(bad);
  // A pattern that can't work (cut short, or mistyped) would fail every file at Run time.
  for (const s of r.steps) {
    if (s.kind !== 'text.replace' || !s.options.regex || !s.options.find) continue;
    try { compile(s.options, false); } catch (e) { throw new Error(t('badPattern', { reason: (e as Error).message })); }
  }
  return r;
}

/** The recipe as saved and shared: no step ids, ready-made words in English with their id, and never a password. */
export function recipeJson(r: Recipe) {
  const name = saveWords(NAMES, r.name);
  return { v: 1, name: name.text, nameId: name.id, steps: r.steps.map(stepJson), output: { pattern: r.output.pattern } };
}

/* ---------------- Share links: the recipe in the URL fragment ---------------- */

const toB64url = (bytes: Uint8Array) => {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromB64url = (s: string) => {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
};

/** `#r=…`: kept after the `#`, so the recipe never reaches a server. */
export const encodeShare = (r: Recipe) => 'r=' + toB64url(new TextEncoder().encode(JSON.stringify(recipeJson(r))));

/** The recipe in a URL fragment, or null if there is none. Throws if there is one but it is broken. */
export function decodeShare(hash: string): Recipe | null {
  const m = hash.replace(/^#/, '').match(/(?:^|&)r=([A-Za-z0-9_-]+)/);
  if (!m) return null;
  let raw: unknown;
  try { raw = JSON.parse(new TextDecoder().decode(fromB64url(m[1]))); } catch { throw new Error(tf('damagedLink')); }
  return openRecipe(raw);
}

/* ---------------- Output names ---------------- */

/** `{name}` = the file's name without its extension, `{n}` = the result's number (from 1). */
export function outputName(pattern: string, base: string, n: number, ext: string) {
  const name = (pattern || DEFAULT_PATTERN).replace(/\{(name|n)\}/g, (_, k) => (k === 'name' ? base : String(n)))
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').trim() || base;
  return `${name}.${ext}`;
}

/* ---------------- Starter recipes and storage ---------------- */

/** Ready-made flows, as they are saved. Each one mixes kinds of steps, which is what this page is for. */
const STARTERS = [
  {
    v: 1, name: 'Photos to one PDF', nameId: 'photosToPdf', output: { pattern: '{name}' }, steps: [
      { kind: 'image.strip', options: { what: 'all' } },
      { kind: 'image.resize', options: { w: 2048, h: 2048 } },
      { kind: 'image.to-pdf', options: { size: 'a4', orient: 'auto', margin: 24 } },
    ],
  },
  {
    v: 1, name: 'PDF pages to web images', nameId: 'pagesToWeb', output: { pattern: '{name}' }, steps: [
      { kind: 'pdf.to-images', options: { format: 'png', dpi: 150 } },
      { kind: 'image.resize', options: { w: 1600, h: 1600 } },
      { kind: 'image.convert', options: { format: 'image/webp' } },
      { kind: 'image.compress', options: { quality: 80 } },
    ],
  },
  {
    v: 1, name: 'Clean text from PDFs', nameId: 'textFromPdfs', output: { pattern: '{name}' }, steps: [
      { kind: 'pdf.to-text', options: { markers: false } },
      { kind: 'text.clean', options: { on: ['spaces', 'trim', 'empty'] } },
    ],
  },
];
/** The ready-made flows, in the page's language. */
export const starters = (): Recipe[] => STARTERS.map(parseRecipe);
/** A flow with no steps yet: where this page starts. */
export const blank = (): Recipe => ({ v: 1, name: tf('untitled'), steps: [], output: { pattern: DEFAULT_PATTERN } });

export const STORAGE_KEY = 'tb-own-flows';

export function loadSaved(storage: Pick<Storage, 'getItem'> | null): Recipe[] {
  try { return openSaved(JSON.parse(storage?.getItem(STORAGE_KEY) ?? '[]'), parseRecipe); } catch { return []; }
}

/** What is in storage, as it is: flows this version can't read are kept, not rewritten. */
function stored(storage: Pick<Storage, 'getItem'>): unknown[] {
  try { const list: unknown = JSON.parse(storage.getItem(STORAGE_KEY) ?? '[]'); return Array.isArray(list) ? list : []; } catch { return []; }
}
const nameIn = (raw: unknown): string | null => { try { return parseRecipe(raw).name; } catch { return null; } };

/** Is a flow saved under this name? Names differ by more than their case. */
export const savedAs = (list: Recipe[], name: string) => list.find((x) => x.name.toLowerCase() === name.trim().toLowerCase());

/** Saves `r` under its name, replacing a recipe with the same name. The others stay as they are stored. Returns the new list. Throws when the browser refuses. */
export function saveRecipe(storage: Pick<Storage, 'getItem' | 'setItem'>, r: Recipe): Recipe[] {
  const others = stored(storage).filter((raw) => nameIn(raw)?.toLowerCase() !== r.name.toLowerCase());
  storage.setItem(STORAGE_KEY, JSON.stringify([recipeJson(r), ...others]));
  return loadSaved(storage);
}

export function deleteRecipe(storage: Pick<Storage, 'getItem' | 'setItem'>, name: string): Recipe[] {
  storage.setItem(STORAGE_KEY, JSON.stringify(stored(storage).filter((raw) => nameIn(raw) !== name)));
  return loadSaved(storage);
}
