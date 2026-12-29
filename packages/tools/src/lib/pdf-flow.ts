// PDF Flows (#109, part of #54): recipes, steps and their options. Pure data and checks, with no
// DOM, so tests can import it in Node. Running a recipe on files is in pdf-flow-run.ts.
// Mirrors lib/flow.ts for Image Flows, but kept separate: PDF steps never mix with image steps,
// and recipes live under their own storage key. Design note: docs/flows.md.
import type { CompressLevel, ImageFormat, PageNumbersOpts, WatermarkOpts } from './pdf-steps';
import { PAGE_NUMBER_FORMATS } from './pdf-steps';
import { messages } from '../i18n';
import en from '../i18n/en/pdf-flows';
import { openSaved, openWords, saveWords, tf, type Words, readyWords } from './flow-words';

const t = messages('pdf-flows', en);

export type RotateAngle = -90 | 90 | 180 | 270;
export interface RotateOpts { angle: RotateAngle }
export interface CompressOpts { level: CompressLevel; gray: boolean }
export type PageNumbersStepOpts = PageNumbersOpts;
export type WatermarkStepOpts = WatermarkOpts;
export interface MergeOpts {}
export interface ToImagesOpts { format: ImageFormat; dpi: 72 | 150 | 300 }
/** Permissions only. The password itself is typed at Run time and never stored in a recipe. */
export interface ProtectOpts { print: boolean; copy: boolean; edit: boolean }

export type Step =
  | { id: string; kind: 'rotate'; options: RotateOpts }
  | { id: string; kind: 'watermark'; options: WatermarkStepOpts }
  | { id: string; kind: 'page-numbers'; options: PageNumbersStepOpts }
  | { id: string; kind: 'compress'; options: CompressOpts }
  | { id: string; kind: 'merge'; options: MergeOpts }
  | { id: string; kind: 'to-images'; options: ToImagesOpts }
  | { id: string; kind: 'protect'; options: ProtectOpts };
export type StepKind = Step['kind'];

export interface Recipe {
  v: 1;
  name: string;
  steps: Step[];
  output: { pattern: string };
}

/**
 * What a step takes and gives. `merge` keeps the type `pdf`: it collapses many documents into
 * one, after which later steps run on that one file. `to-images` and `protect` are terminal:
 * nothing takes an `images` or a `protected` result as input.
 */
export type Data = 'pdf' | 'images' | 'protected';
export const STEP_IO: Record<StepKind, { in: Data; out: Data }> = {
  rotate: { in: 'pdf', out: 'pdf' },
  watermark: { in: 'pdf', out: 'pdf' },
  'page-numbers': { in: 'pdf', out: 'pdf' },
  compress: { in: 'pdf', out: 'pdf' },
  merge: { in: 'pdf', out: 'pdf' },
  'to-images': { in: 'pdf', out: 'images' },
  protect: { in: 'pdf', out: 'protected' },
};

export const STEP_KINDS = Object.keys(STEP_IO) as StepKind[];
export const stepName = (kind: StepKind) => t(kind);
export const stepAbout = (kind: StepKind) => t(`${kind}About`);

export const ROTATE_ANGLES: RotateAngle[] = [-90, 90, 180, 270];
export const angleName = (a: RotateAngle) => (a === -90 ? t('turnLeft') : a === 90 ? t('turnRight') : `${a}°`);
export const TO_IMAGE_FORMATS: { value: ImageFormat; name: string }[] = [
  { value: 'png', name: 'PNG' }, { value: 'jpg', name: 'JPG' },
];
export const TO_IMAGE_DPIS: ToImagesOpts['dpi'][] = [72, 150, 300];

/** Words of the ready-made flows, saved in English with their id (./flow-words). */
const NAMES: Words = {
  untitled: { en: 'Untitled flow', own: () => tf('untitled') },
  numbered: { en: 'Numbered and watermarked', own: () => t('numbered') },
  smaller: { en: 'Smaller copies', own: () => t('smaller') },
  mergeAll: { en: 'Merge into one PDF', own: () => t('mergeAll') },
};
const PATTERNS: Words = {
  small: { en: '{name}-small', own: () => t('smallFile', { name: '{name}' }) },
  merged: { en: '{name}-merged', own: () => t('mergedFile', { name: '{name}' }) },
};
const TEXTS: Words = { confidential: { en: 'CONFIDENTIAL', own: () => t('confidential') } };

/** The names of the ready-made flows, for the Flows page's list of saved ones. */
export const readyNames = () => readyWords(NAMES);

let seq = 0;
export const newId = () => `s${Date.now().toString(36)}${(seq++).toString(36)}`;

export function defaultOptions(kind: StepKind): Step['options'] {
  switch (kind) {
    case 'rotate': return { angle: 90 };
    case 'watermark': return { text: t('confidential'), size: 60, color: '#d63031', opacity: 0.25, angle: 45, layout: 'center', bold: true };
    case 'page-numbers': return { v: 'bottom', h: 'center', format: 'Page {n} of {total}', start: 1, size: 11, margin: 28, skipFirst: false, color: '#333333', bold: false };
    case 'compress': return { level: 'balanced', gray: false };
    case 'merge': return {};
    case 'to-images': return { format: 'png', dpi: 150 };
    case 'protect': return { print: true, copy: false, edit: false };
  }
}

export const makeStep = (kind: StepKind): Step => ({ id: newId(), kind, options: defaultOptions(kind) } as Step);

/** Can `next` follow `prev`? Terminal steps (`to-images`, `protect`) take nothing after them. */
export const fits = (prev: StepKind | null, next: StepKind) => (prev ? STEP_IO[prev].out : 'pdf') === STEP_IO[next].in;

/** `to-images` and `protect`: nothing can follow them. */
export const isTerminal = (kind: StepKind) => STEP_IO[kind].out !== 'pdf';

/** Can `next` be added after `steps`? It must fit after the last step, and Merge can be there only once. */
export const canAdd = (steps: Step[], next: StepKind) =>
  fits(steps.length ? steps[steps.length - 1].kind : null, next) && !(next === 'merge' && steps.some((s) => s.kind === 'merge'));

/**
 * Why `steps` can't run, or null if they can (#115). The one order check, used when adding,
 * reordering, loading a recipe and running: a terminal step must be last, and only one Merge.
 */
export function chainError(steps: Step[]): string | null {
  let prev: StepKind | null = null;
  let merges = 0;
  for (const s of steps) {
    if (s.kind === 'merge' && ++merges > 1) return t('mergeOnce');
    if (prev && !fits(prev, s.kind)) return t('mustBeLast', { step: stepName(prev) });
    prev = s.kind;
  }
  return null;
}

/* ---------------- Checking recipes from files, links and storage ---------------- */

const clamp = (n: unknown, lo: number, hi: number, dflt: number) => {
  const x = typeof n === 'number' ? n : typeof n === 'string' ? Number(n) : NaN;
  return Number.isFinite(x) ? Math.min(hi, Math.max(lo, Math.round(x))) : dflt;
};
const clampFloat = (n: unknown, lo: number, hi: number, dflt: number) => {
  const x = typeof n === 'number' ? n : typeof n === 'string' ? Number(n) : NaN;
  return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : dflt;
};
const oneOf = <T extends string | number>(v: unknown, list: readonly T[], dflt: T): T => (list.includes(v as T) ? (v as T) : dflt);
const str = (v: unknown, max: number, dflt: string) => (typeof v === 'string' ? v.slice(0, max) : dflt);
const bool = (v: unknown, dflt: boolean) => (typeof v === 'boolean' ? v : dflt);
const hex = (v: unknown, dflt: string) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : dflt);

/** One step from anywhere, checked; null when this page doesn't know it. Also used by Make your own flow. */
export function cleanStep(raw: unknown): Step | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as { kind?: unknown; options?: Record<string, unknown> };
  const o = r.options && typeof r.options === 'object' ? r.options : {};
  const id = newId();
  switch (r.kind) {
    case 'rotate': return { id, kind: 'rotate', options: { angle: oneOf(o.angle, ROTATE_ANGLES, 90) } };
    case 'watermark': return {
      id, kind: 'watermark', options: {
        text: openWords(TEXTS, str(o.text, 80, t('confidential')), o.textId),
        size: clamp(o.size, 12, 140, 60),
        color: hex(o.color, '#d63031'),
        opacity: clampFloat(o.opacity, 0.05, 1, 0.25),
        angle: oneOf(o.angle, [0, 45, -45, 90], 45),
        layout: oneOf(o.layout, ['center', 'tile'] as const, 'center'),
        bold: bool(o.bold, true),
      },
    };
    case 'page-numbers': return {
      id, kind: 'page-numbers', options: {
        v: oneOf(o.v, ['top', 'bottom'] as const, 'bottom'),
        h: oneOf(o.h, ['left', 'center', 'right'] as const, 'center'),
        format: PAGE_NUMBER_FORMATS.includes(o.format as string) ? (o.format as string) : str(o.format, 80, 'Page {n} of {total}'),
        start: clamp(o.start, 0, MAX_START, 1),
        size: clamp(o.size, 6, 24, 11),
        margin: clamp(o.margin, 8, 72, 28),
        skipFirst: bool(o.skipFirst, false),
        color: hex(o.color, '#333333'),
        bold: bool(o.bold, false),
      },
    };
    case 'compress': return { id, kind: 'compress', options: { level: oneOf(o.level, ['lossless', 'balanced', 'strong', 'extreme'] as const, 'balanced'), gray: bool(o.gray, false) } };
    case 'merge': return { id, kind: 'merge', options: {} };
    case 'to-images': return { id, kind: 'to-images', options: { format: oneOf(o.format, ['png', 'jpg'] as const, 'png'), dpi: oneOf(o.dpi, TO_IMAGE_DPIS, 150) } };
    case 'protect': return { id, kind: 'protect', options: { print: bool(o.print, true), copy: bool(o.copy, false), edit: bool(o.edit, false) } };
    default: return null; // an unknown step (from a newer version) is left out
  }
}

export const MAX_STEPS = 20;
/** The highest number the first page can get. */
export const MAX_START = 9999;
export const DEFAULT_PATTERN = '{name}';
/** Batch guards: PDFs are kept in memory, so a batch is capped before any work starts. */
export const MAX_FILES = 20;
export const MAX_TOTAL_BYTES = 100 * 1024 * 1024; // 100 MB

/** Checks a recipe from anywhere (a file, a link, storage). Throws a message for the user if it isn't one. */
export function parseRecipe(raw: unknown): Recipe {
  if (!raw || typeof raw !== 'object' || !Array.isArray((raw as Recipe).steps)) throw new Error(t('notRecipe'));
  const r = raw as Partial<Recipe> & { v?: unknown; nameId?: unknown; output?: { patternId?: unknown } };
  if (typeof r.v === 'number' && r.v > 1) throw new Error(t('newerRecipe'));
  const cleaned = (r.steps as unknown[]).slice(0, MAX_STEPS).map(cleanStep).filter((s): s is Step => s !== null);
  // Make the order one that can run (#115): only the first Merge (after one, the batch is already
  // a single document), and the first terminal step moved to the end; any other terminal is dropped.
  const steps: Step[] = [];
  for (const s of cleaned) if (!isTerminal(s.kind) && (s.kind !== 'merge' || !steps.some((x) => x.kind === 'merge'))) steps.push(s);
  const end = cleaned.find((s) => isTerminal(s.kind));
  if (end) steps.push(end);
  const pattern = str(r.output?.pattern, 100, DEFAULT_PATTERN).trim() || DEFAULT_PATTERN;
  const name = str(r.name, 80, '').trim() || tf('untitled');
  return { v: 1, name: openWords(NAMES, name, r.nameId), steps, output: { pattern: openWords(PATTERNS, pattern, r.output?.patternId) } };
}

/**
 * A recipe from a link or a file. One with steps that would be left out is refused: a flow without
 * its Protect step looks complete, and isn't. Throws a message for the user.
 */
export function openRecipe(raw: unknown): Recipe {
  const r = parseRecipe(raw);
  const all = (raw as { steps: unknown[] }).steps;
  if (all.length > MAX_STEPS) throw new Error(tf('tooManySteps', { max: MAX_STEPS }));
  if (all.some((s) => !cleanStep(s))) throw new Error(tf('unknownStep'));
  if (all.some((s) => cleanStep(s)?.kind === 'protect') && !r.steps.some((s) => s.kind === 'protect')) throw new Error(t('imagesOrProtect'));
  return r;
}

/** One step as saved and shared: no id, and ready-made words in English with their id. */
export function stepJson({ kind, options }: Step): { kind: StepKind; options: object } {
  if (kind !== 'watermark') return { kind, options };
  const { text, id } = saveWords(TEXTS, options.text);
  return { kind, options: { ...options, text, textId: id } };
}

/**
 * The recipe as saved and shared: no step ids, ready-made words in English with their id, and
 * never a password (there is none in a recipe).
 */
export function recipeJson(r: Recipe) {
  const name = saveWords(NAMES, r.name), pattern = saveWords(PATTERNS, r.output.pattern);
  return {
    v: 1, name: name.text, nameId: name.id,
    steps: r.steps.map(stepJson),
    output: { pattern: pattern.text, patternId: pattern.id },
  };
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

/**
 * `{name}` = the original name without its extension, `{n}` = position in the batch (from 1).
 * With `page`, its number is added ("-page-003") before the extension (PDF to images).
 */
export function outputName(pattern: string, original: string, n: number, ext: string, page?: number) {
  const base = original.replace(/\.[^.]+$/, '') || 'document';
  const name = (pattern || DEFAULT_PATTERN).replace(/\{(name|n)\}/g, (_, k) => (k === 'name' ? base : String(n)))
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').trim() || base;
  return `${page ? t('pageFile', { name, page: String(page).padStart(3, '0') }) : name}.${ext}`;
}

/** What a recipe will do, in words, for the page. */
export function flowSummary(steps: Step[]) {
  const parts: string[] = [];
  if (steps.some((s) => s.kind === 'merge')) parts.push(t('willMerge'));
  if (steps.some((s) => s.kind === 'to-images')) parts.push(t('willBeImages'));
  if (steps.some((s) => s.kind === 'protect')) parts.push(t('willProtect'));
  return parts.join(' ');
}

/* ---------------- Starter recipes and storage ---------------- */

/** Ready-made flows, as they are saved. */
const STARTERS = [
  {
    v: 1, name: 'Numbered and watermarked', nameId: 'numbered', output: { pattern: '{name}' }, steps: [
      { kind: 'watermark', options: { text: 'CONFIDENTIAL', textId: 'confidential', size: 60, color: '#d63031', opacity: 0.25, angle: 45, layout: 'center', bold: true } }, // text-ok: how it is saved, with its id
      { kind: 'page-numbers', options: { v: 'bottom', h: 'center', format: 'Page {n} of {total}', start: 1, size: 11, margin: 28, skipFirst: false, color: '#333333', bold: false } },
    ],
  },
  {
    v: 1, name: 'Smaller copies', nameId: 'smaller', output: { pattern: '{name}-small', patternId: 'small' }, steps: [
      { kind: 'compress', options: { level: 'balanced', gray: false } },
    ],
  },
  {
    v: 1, name: 'Merge into one PDF', nameId: 'mergeAll', output: { pattern: '{name}-merged', patternId: 'merged' }, steps: [
      { kind: 'merge', options: {} },
    ],
  },
];
/** The ready-made flows, in the page's language. */
export const starters = (): Recipe[] => STARTERS.map(parseRecipe);

export const STORAGE_KEY = 'tb-pdf-flows-recipes';

export function loadSaved(storage: Pick<Storage, 'getItem'> | null): Recipe[] {
  try { return openSaved(JSON.parse(storage?.getItem(STORAGE_KEY) ?? '[]'), parseRecipe); } catch { return []; }
}

/** Saves `r` under its name, replacing a recipe with the same name. Returns the new list. Throws when the browser refuses. */
export function saveRecipe(storage: Pick<Storage, 'getItem' | 'setItem'>, r: Recipe): Recipe[] {
  const list = loadSaved(storage).filter((x) => x.name.toLowerCase() !== r.name.toLowerCase());
  list.unshift(r);
  storage.setItem(STORAGE_KEY, JSON.stringify(list.map(recipeJson)));
  return list;
}

export function deleteRecipe(storage: Pick<Storage, 'getItem' | 'setItem'>, name: string): Recipe[] {
  const list = loadSaved(storage).filter((x) => x.name !== name);
  storage.setItem(STORAGE_KEY, JSON.stringify(list.map(recipeJson)));
  return list;
}
