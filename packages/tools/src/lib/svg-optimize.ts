// SVG optimizer settings and helpers (TOOL-26). The SVGO run itself happens in
// svgo.worker.ts so a large file never freezes the page.

/** The plugins in SVGO's default preset, in the order it runs them. All on by default. Their names and hints are in src/i18n/en/svg-optimizer.ts. */
export const DEFAULT_PLUGINS = [
  'removeDoctype',
  'removeXMLProcInst',
  'removeComments',
  'removeDeprecatedAttrs',
  'removeMetadata',
  'removeEditorsNSData',
  'cleanupAttrs',
  'mergeStyles',
  'inlineStyles',
  'minifyStyles',
  'cleanupIds',
  'removeUselessDefs',
  'cleanupNumericValues',
  'convertColors',
  'removeUnknownsAndDefaults',
  'removeNonInheritableGroupAttrs',
  'removeUselessStrokeAndFill',
  'cleanupEnableBackground',
  'removeHiddenElems',
  'removeEmptyText',
  'convertShapeToPath',
  'convertEllipseToCircle',
  'moveElemsAttrsToGroup',
  'moveGroupAttrsToElems',
  'collapseGroups',
  'convertPathData',
  'convertTransform',
  'removeEmptyAttrs',
  'removeEmptyContainers',
  'mergePaths',
  'removeUnusedNS',
  'sortAttrs',
  'sortDefsChildren',
  'removeDesc',
] as const;

/** Plugins outside the default preset. All off by default. */
export const EXTRA_PLUGINS = [
  'removeDimensions',
  'removeTitle',
  'removeScripts',
  'removeXlink',
  'removeRasterImages',
  'removeOffCanvasPaths',
  'reusePaths',
  'removeViewBox',
] as const;

/** An SVGO plugin, by the name SVGO gives it. */
export type SvgPlugin = (typeof DEFAULT_PLUGINS)[number] | (typeof EXTRA_PLUGINS)[number];

export interface OptimizeOptions {
  /** Plugin id → on/off. Missing ids use their default (preset on, extras off). */
  plugins: Record<string, boolean>;
  multipass: boolean;
  precision: number;
  pretty: boolean;
}

export const DEFAULT_OPTIONS: OptimizeOptions = { plugins: {}, multipass: true, precision: 3, pretty: false };

export const isOn = (o: OptimizeOptions, p: SvgPlugin, extra: boolean) => o.plugins[p] ?? !extra;

/** How many settings differ from the defaults: plugins, precision, multipass and pretty print. */
export function changeCount(o: OptimizeOptions): number {
  return DEFAULT_PLUGINS.filter((p) => !isOn(o, p, false)).length
    + EXTRA_PLUGINS.filter((p) => isOn(o, p, true)).length
    + (o.precision !== DEFAULT_OPTIONS.precision ? 1 : 0)
    + (o.multipass !== DEFAULT_OPTIONS.multipass ? 1 : 0)
    + (o.pretty !== DEFAULT_OPTIONS.pretty ? 1 : 0);
}

/** The SVGO config for these options (plain data, so it can cross into the worker). */
export function svgoConfig(o: OptimizeOptions) {
  const overrides: Record<string, boolean> = {};
  for (const p of DEFAULT_PLUGINS) if (!isOn(o, p, false)) overrides[p] = false;
  return {
    multipass: o.multipass,
    floatPrecision: o.precision,
    js2svg: { pretty: o.pretty, indent: 2 },
    plugins: [
      { name: 'preset-default', params: { overrides } },
      ...EXTRA_PLUGINS.filter((p) => isOn(o, p, true)),
    ],
  };
}

/**
 * A compact `data:image/svg+xml,` URI: only the characters that must be escaped are,
 * which is usually smaller than base64. Runs of white space become one space.
 * Double quotes are escaped (not swapped for single ones, which breaks an attribute like
 * `font-family="'My Font'"`), so the URI can sit inside `url("…")` or `src="…"`;
 * `&` is escaped so that an HTML attribute doesn't read `&amp;` as an entity.
 */
export function svgDataUri(svg: string): string {
  const s = svg.trim().replace(/\s+/g, ' ');
  return 'data:image/svg+xml,' + s.replace(/["&%#()<>?[\\\]^`{|}]/g, encodeURIComponent);
}

export function svgBase64Uri(svg: string): string {
  const bytes = new TextEncoder().encode(svg);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return 'data:image/svg+xml;base64,' + btoa(bin);
}

export const byteLength = (s: string) => new TextEncoder().encode(s).length;
