// Site-specific values the tools need. A site calls configureTools() once, before any tool
// renders (e.g. at the top of its tool page script). Everything has a working default, so
// the playground and tests need no setup.

export type HrefTarget = { tool: string } | { page: 'settings' };

export interface ToolsConfig {
  /** Shown inside tools: default TOTP issuer, PDF producer, MCP client name. */
  siteName: string;
  /** The site's own origin, e.g. https://tinybench.tools. Used in hints and sample values. */
  origin: string;
  /**
   * Where the runtime files from `tools-assets` are served, ending in '/'.
   * The tools load `${assetBase}vendor/…` and `${assetBase}qpdf-worker.js`.
   */
  assetBase: string;
  /** URL of another tool or a site page, for links inside tools. */
  href: (target: HrefTarget) => string;
}

const defaults: ToolsConfig = {
  siteName: 'TinyBench',
  origin: 'https://tinybench.tools',
  assetBase: '/',
  href: (t) => ('tool' in t ? `/tools/${t.tool}/` : `/${t.page}/`),
};

let current: ToolsConfig = { ...defaults };

export function configureTools(partial: Partial<ToolsConfig>): void {
  current = { ...current, ...partial };
}

export const toolsConfig = (): Readonly<ToolsConfig> => current;

/** `${assetBase}${path}` without a doubled slash. */
export const assetUrl = (path: string) => current.assetBase.replace(/\/?$/, '/') + path.replace(/^\//, '');
