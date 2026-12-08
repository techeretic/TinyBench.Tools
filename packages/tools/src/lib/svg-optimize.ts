// SVG optimizer settings and helpers (TOOL-26). The SVGO run itself happens in
// svgo.worker.ts so a large file never freezes the page.

export interface SvgPlugin { id: string; label: string; hint?: string }

/** The plugins in SVGO's default preset, in the order it runs them. All on by default. */
export const DEFAULT_PLUGINS: SvgPlugin[] = [
  { id: 'removeDoctype', label: 'Remove doctype' },
  { id: 'removeXMLProcInst', label: 'Remove XML declaration' },
  { id: 'removeComments', label: 'Remove comments' },
  { id: 'removeDeprecatedAttrs', label: 'Remove deprecated attributes' },
  { id: 'removeMetadata', label: 'Remove <metadata>' },
  { id: 'removeEditorsNSData', label: 'Remove editor data', hint: 'Namespaces and attributes added by drawing apps' },
  { id: 'cleanupAttrs', label: 'Tidy attribute whitespace' },
  { id: 'mergeStyles', label: 'Merge <style> elements' },
  { id: 'inlineStyles', label: 'Inline styles' },
  { id: 'minifyStyles', label: 'Minify styles' },
  { id: 'cleanupIds', label: 'Shorten and remove unused IDs' },
  { id: 'removeUselessDefs', label: 'Remove unused <defs>' },
  { id: 'cleanupNumericValues', label: 'Round numbers' },
  { id: 'convertColors', label: 'Shorten colors' },
  { id: 'removeUnknownsAndDefaults', label: 'Remove unknown and default values' },
  { id: 'removeNonInheritableGroupAttrs', label: 'Remove non-inheritable group attributes' },
  { id: 'removeUselessStrokeAndFill', label: 'Remove useless stroke and fill' },
  { id: 'cleanupEnableBackground', label: 'Remove enable-background' },
  { id: 'removeHiddenElems', label: 'Remove hidden elements' },
  { id: 'removeEmptyText', label: 'Remove empty text' },
  { id: 'convertShapeToPath', label: 'Convert shapes to paths' },
  { id: 'convertEllipseToCircle', label: 'Convert ellipses to circles' },
  { id: 'moveElemsAttrsToGroup', label: 'Move shared attributes to the group' },
  { id: 'moveGroupAttrsToElems', label: 'Move group attributes to elements' },
  { id: 'collapseGroups', label: 'Collapse useless groups' },
  { id: 'convertPathData', label: 'Optimize path data' },
  { id: 'convertTransform', label: 'Optimize transforms' },
  { id: 'removeEmptyAttrs', label: 'Remove empty attributes' },
  { id: 'removeEmptyContainers', label: 'Remove empty containers' },
  { id: 'mergePaths', label: 'Merge paths' },
  { id: 'removeUnusedNS', label: 'Remove unused namespaces' },
  { id: 'sortAttrs', label: 'Sort attributes', hint: 'Compresses better with gzip' },
  { id: 'sortDefsChildren', label: 'Sort <defs> children' },
  { id: 'removeDesc', label: 'Remove <desc>' },
];

/** Plugins outside the default preset. All off by default. */
export const EXTRA_PLUGINS: SvgPlugin[] = [
  { id: 'removeDimensions', label: 'Remove width and height', hint: 'Keeps the viewBox, so the SVG scales to its container' },
  { id: 'removeTitle', label: 'Remove <title>', hint: 'Screen readers use the title; keep it for meaningful images' },
  { id: 'removeScripts', label: 'Remove scripts and event handlers' },
  { id: 'removeXlink', label: 'Replace xlink:href with href' },
  { id: 'removeRasterImages', label: 'Remove embedded bitmap images' },
  { id: 'removeOffCanvasPaths', label: 'Remove paths outside the viewBox' },
  { id: 'reusePaths', label: 'Reuse duplicate paths with <use>' },
  { id: 'removeViewBox', label: 'Remove viewBox', hint: 'Stops the SVG from scaling. Rarely what you want' },
];

export interface OptimizeOptions {
  /** Plugin id → on/off. Missing ids use their default (preset on, extras off). */
  plugins: Record<string, boolean>;
  multipass: boolean;
  precision: number;
  pretty: boolean;
}

export const DEFAULT_OPTIONS: OptimizeOptions = { plugins: {}, multipass: true, precision: 3, pretty: false };

export const isOn = (o: OptimizeOptions, p: SvgPlugin, extra: boolean) => o.plugins[p.id] ?? !extra;

/** The SVGO config for these options (plain data, so it can cross into the worker). */
export function svgoConfig(o: OptimizeOptions) {
  const overrides: Record<string, boolean> = {};
  for (const p of DEFAULT_PLUGINS) if (!isOn(o, p, false)) overrides[p.id] = false;
  return {
    multipass: o.multipass,
    floatPrecision: o.precision,
    js2svg: { pretty: o.pretty, indent: 2 },
    plugins: [
      { name: 'preset-default', params: { overrides } },
      ...EXTRA_PLUGINS.filter((p) => isOn(o, p, true)).map((p) => p.id),
    ],
  };
}

/**
 * A compact `data:image/svg+xml,` URI: only the characters that must be escaped are,
 * which is usually smaller than base64.
 */
export function svgDataUri(svg: string): string {
  const s = svg.trim().replace(/\s+/g, ' ').replace(/"/g, "'");
  return 'data:image/svg+xml,' + s.replace(/[\r\n%#()<>?[\\\]^`{|}]/g, encodeURIComponent);
}

export function svgBase64Uri(svg: string): string {
  const bytes = new TextEncoder().encode(svg);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return 'data:image/svg+xml;base64,' + btoa(bin);
}

export const byteLength = (s: string) => new TextEncoder().encode(s).length;
