// Social card URLs carry a version that changes whenever any card could look different
// (card template, tokens, tool names/summaries), so link previews fetch the new image.
// The PNGs are written by scripts/og-cards.mjs.
import { createHash } from 'node:crypto';
import template from '../pages/og/[slug].astro?raw';
import tokens from '../../design-system/tokens.css?raw';
import { tools, categories } from '@pshetye/tools/registry';

export const OG_VERSION = createHash('sha256')
  .update(template)
  .update(tokens)
  .update(JSON.stringify(tools.map((t) => [t.slug, t.name, t.summary, t.category])))
  .update(JSON.stringify(categories))
  .digest('hex')
  .slice(0, 10);

/** Absolute URL of a card, e.g. https://tinybench.tools/og/merge-pdf.png?v=1a2b3c4d5e */
export const ogImageUrl = (slug: string, site: URL | undefined) => new URL(`/og/${slug}.png?v=${OG_VERSION}`, site).href;
