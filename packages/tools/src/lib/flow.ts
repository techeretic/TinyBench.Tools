// Image Flows (#44–#49): recipes, steps and their options. Pure data and checks, with no DOM, so
// tests can import it in Node. Running a recipe on a file is in flow-run.ts.
// Design note: docs/flows.md in the TinyBench.Tools repo.

export type Format = 'image/jpeg' | 'image/png' | 'image/webp';
export type Place = 'tl' | 'tc' | 'tr' | 'ml' | 'mc' | 'mr' | 'bl' | 'bc' | 'br' | 'tile';

export interface ResizeOpts { w: number; h: number }
export interface ConvertOpts { format: Format }
export interface CompressOpts { quality: number }
export interface WatermarkOpts { text: string; place: Place; size: number; opacity: number; color: string }
export interface StripOpts { what: 'all' | 'location' }

export type Step =
  | { id: string; kind: 'resize'; options: ResizeOpts }
  | { id: string; kind: 'convert'; options: ConvertOpts }
  | { id: string; kind: 'compress'; options: CompressOpts }
  | { id: string; kind: 'watermark'; options: WatermarkOpts }
  | { id: string; kind: 'strip'; options: StripOpts };
export type StepKind = Step['kind'];

export interface Recipe {
  v: 1;
  name: string;
  steps: Step[];
  output: { pattern: string };
}

/**
 * What a step takes and gives. Every MVP step works on one image, so any order fits; text and
 * table steps (#50) will add other kinds, and `fits` will start to refuse some orders.
 */
export type Data = 'image';
export const STEP_IO: Record<StepKind, { in: Data; out: Data }> = {
  resize: { in: 'image', out: 'image' },
  convert: { in: 'image', out: 'image' },
  compress: { in: 'image', out: 'image' },
  watermark: { in: 'image', out: 'image' },
  strip: { in: 'image', out: 'image' },
};

export const STEP_INFO: Record<StepKind, { label: string; blurb: string }> = {
  resize: { label: 'Resize', blurb: 'Fit inside a box. Never makes a photo bigger.' },
  convert: { label: 'Convert format', blurb: 'Save as JPEG, PNG or WebP.' },
  compress: { label: 'Compress', blurb: 'Lower quality for smaller JPEG and WebP files.' },
  watermark: { label: 'Add watermark', blurb: 'Draw text on every photo.' },
  strip: { label: 'Remove photo details', blurb: 'Remove the camera details and location, or only the location.' },
};
export const STEP_KINDS = Object.keys(STEP_INFO) as StepKind[];

export const FORMATS: { value: Format; label: string; ext: string }[] = [
  { value: 'image/jpeg', label: 'JPEG', ext: 'jpg' },
  { value: 'image/png', label: 'PNG', ext: 'png' },
  { value: 'image/webp', label: 'WebP', ext: 'webp' },
];
export const PLACES: { value: Place; label: string }[] = [
  { value: 'br', label: 'Bottom right' }, { value: 'bl', label: 'Bottom left' }, { value: 'bc', label: 'Bottom centre' },
  { value: 'tr', label: 'Top right' }, { value: 'tl', label: 'Top left' }, { value: 'tc', label: 'Top centre' },
  { value: 'mc', label: 'Centre' }, { value: 'tile', label: 'Tiled across the photo' },
];

let seq = 0;
export const newId = () => `s${Date.now().toString(36)}${(seq++).toString(36)}`;

export function defaultOptions(kind: StepKind): Step['options'] {
  switch (kind) {
    case 'resize': return { w: 2048, h: 2048 };
    case 'convert': return { format: 'image/webp' };
    case 'compress': return { quality: 80 };
    case 'watermark': return { text: '© Your name', place: 'br', size: 4, opacity: 70, color: '#ffffff' };
    case 'strip': return { what: 'all' };
  }
}

export const makeStep = (kind: StepKind): Step => ({ id: newId(), kind, options: defaultOptions(kind) } as Step);

/** Can `next` follow `prev`? Always true for MVP steps; kept so the builder asks the question. */
export const fits = (prev: StepKind | null, next: StepKind) => (prev ? STEP_IO[prev].out : 'image') === STEP_IO[next].in;

/* ---------------- Checking recipes from files, links and storage ---------------- */

const clamp = (n: unknown, lo: number, hi: number, dflt: number) => {
  const x = typeof n === 'number' ? n : typeof n === 'string' ? Number(n) : NaN;
  return Number.isFinite(x) ? Math.min(hi, Math.max(lo, Math.round(x))) : dflt;
};
const oneOf = <T extends string>(v: unknown, list: readonly T[], dflt: T): T => (list.includes(v as T) ? (v as T) : dflt);
const str = (v: unknown, max: number, dflt: string) => (typeof v === 'string' ? v.slice(0, max) : dflt);

function cleanStep(raw: unknown): Step | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as { kind?: unknown; options?: Record<string, unknown> };
  const o = r.options && typeof r.options === 'object' ? r.options : {};
  const id = newId();
  switch (r.kind) {
    case 'resize': return { id, kind: 'resize', options: { w: clamp(o.w, 0, 20000, 2048), h: clamp(o.h, 0, 20000, 2048) } };
    case 'convert': return { id, kind: 'convert', options: { format: oneOf(o.format, FORMATS.map((f) => f.value), 'image/webp') } };
    case 'compress': return { id, kind: 'compress', options: { quality: clamp(o.quality, 10, 100, 80) } };
    case 'watermark': return {
      id, kind: 'watermark', options: {
        text: str(o.text, 200, '© Your name'),
        place: oneOf(o.place, PLACES.map((p) => p.value), 'br'),
        size: clamp(o.size, 1, 20, 4),
        opacity: clamp(o.opacity, 5, 100, 70),
        color: typeof o.color === 'string' && /^#[0-9a-f]{6}$/i.test(o.color) ? o.color : '#ffffff',
      },
    };
    case 'strip': return { id, kind: 'strip', options: { what: oneOf(o.what, ['all', 'location'] as const, 'all') } };
    default: return null; // an unknown step (from a newer version) is left out
  }
}

export const MAX_STEPS = 20;
export const DEFAULT_PATTERN = '{name}';

/** Checks a recipe from anywhere (a file, a link, storage). Throws a message for the user if it isn't one. */
export function parseRecipe(raw: unknown): Recipe {
  if (!raw || typeof raw !== 'object' || !Array.isArray((raw as Recipe).steps)) throw new Error('This is not an Image Flows recipe.');
  const r = raw as Partial<Recipe> & { v?: unknown };
  if (typeof r.v === 'number' && r.v > 1) throw new Error('This recipe was made by a newer version of Image Flows.');
  const steps = (r.steps as unknown[]).slice(0, MAX_STEPS).map(cleanStep).filter((s): s is Step => s !== null);
  const pattern = str(r.output?.pattern, 100, DEFAULT_PATTERN).trim() || DEFAULT_PATTERN;
  return { v: 1, name: str(r.name, 80, 'Untitled flow').trim() || 'Untitled flow', steps, output: { pattern } };
}

/**
 * A recipe from a link or a file. One with steps that would be left out is refused: a flow without
 * its “Remove photo details” step looks complete, and isn't. Throws a message for the user.
 */
export function openRecipe(raw: unknown): Recipe {
  const r = parseRecipe(raw);
  const all = (raw as { steps: unknown[] }).steps;
  if (all.length > MAX_STEPS) throw new Error(`This flow has more than ${MAX_STEPS} steps, so it wasn’t loaded.`);
  if (all.some((s) => !cleanStep(s))) throw new Error('This flow has a step that this page doesn’t know, so it wasn’t loaded. Reload the page to get the newest version, then try again.');
  return r;
}

/** The recipe as saved and shared: no step ids. */
export function recipeJson(r: Recipe) {
  return { v: 1, name: r.name, steps: r.steps.map(({ kind, options }) => ({ kind, options })), output: r.output };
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
  try { raw = JSON.parse(new TextDecoder().decode(fromB64url(m[1]))); } catch { throw new Error('This share link is damaged. Ask for it again.'); }
  return openRecipe(raw);
}

/* ---------------- Output names ---------------- */

export const extFor = (f: Format) => FORMATS.find((x) => x.value === f)!.ext;

/** `{name}` = the original name without its extension, `{n}` = position in the batch (from 1). */
export function outputName(pattern: string, original: string, n: number, format: Format) {
  const base = original.replace(/\.[^.]+$/, '') || 'image';
  const name = (pattern || DEFAULT_PATTERN).replace(/\{name\}/g, base).replace(/\{n\}/g, String(n))
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').trim() || base;
  return `${name}.${extFor(format)}`;
}

/** Output format for an input when no convert step sets one: the same for JPEG, PNG, WebP; JPEG otherwise. */
export const formatFor = (type: string): Format => (type === 'image/png' || type === 'image/webp' ? type : 'image/jpeg');

/** What a recipe will do to the photo details, in words, for the page. */
export function detailsSummary(steps: Step[]) {
  const s = steps.filter((x): x is Extract<Step, { kind: 'strip' }> => x.kind === 'strip');
  if (s.some((x) => x.options.what === 'all')) return 'Photo details (camera, date, location) are removed.';
  if (s.length) return 'The location is removed. Other camera details are kept.';
  return 'Camera details, including the location, are kept where the format allows. Add “Remove photo details” to remove them.';
}

/* ---------------- Starter recipes and storage ---------------- */

export const STARTERS: Recipe[] = [
  parseRecipe({
    v: 1, name: 'Web-ready photos', output: { pattern: '{name}-web' }, steps: [
      { kind: 'strip', options: { what: 'all' } },
      { kind: 'resize', options: { w: 2048, h: 2048 } },
      { kind: 'convert', options: { format: 'image/webp' } },
      { kind: 'compress', options: { quality: 80 } },
    ],
  }),
  parseRecipe({
    v: 1, name: 'Share safely', output: { pattern: '{name}' }, steps: [
      { kind: 'strip', options: { what: 'location' } },
      { kind: 'watermark', options: { text: '© Your name', place: 'br', size: 4, opacity: 70, color: '#ffffff' } },
    ],
  }),
];

export const STORAGE_KEY = 'tb-flows-recipes';

export function loadSaved(storage: Pick<Storage, 'getItem'> | null): Recipe[] {
  try {
    const list = JSON.parse(storage?.getItem(STORAGE_KEY) ?? '[]');
    return Array.isArray(list) ? list.flatMap((r) => { try { return [parseRecipe(r)]; } catch { return []; } }) : [];
  } catch { return []; }
}

/** Saves `r` under its name, replacing a recipe with the same name. Returns the new list. */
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
