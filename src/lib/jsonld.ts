// Structured data shared by the tool and category pages (#13).
import type { Category, ToolMeta } from '@pshetye/tools/registry';
import { toolHref, categoryHref } from '../../design-system/components/links';
import { ogImageUrl } from './og';

export const SITE = 'https://tinybench.tools';
const abs = (path: string) => new URL(path, SITE).href;

/** BreadcrumbList matching the visible trail in ShellTop: Home / Category [/ Tool]. */
export function breadcrumbs(cat: Category, tool?: ToolMeta) {
  const trail = [
    { name: 'Home', url: abs('/') },
    { name: cat.name, url: abs(categoryHref(cat.id)) },
    ...(tool ? [{ name: tool.name, url: abs(toolHref(tool.slug)) }] : []),
  ];
  return {
    '@type': 'BreadcrumbList',
    itemListElement: trail.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, item: c.url })),
  };
}

const APP_CATEGORY: Partial<Record<string, string>> = {
  images: 'MultimediaApplication',
  media: 'MultimediaApplication',
  developer: 'DeveloperApplication',
  design: 'DesignApplication',
  security: 'SecurityApplication',
};

/** WebApplication for a tool page. No ratings or reviews: TinyBench has none, and none are made up. */
export function webApplication(tool: ToolMeta) {
  return {
    '@type': 'WebApplication',
    name: tool.name,
    description: tool.description,
    url: abs(toolHref(tool.slug)),
    image: ogImageUrl(tool.slug, new URL(SITE)), // the same card the page's og:image uses
    applicationCategory: APP_CATEGORY[tool.category] ?? 'UtilitiesApplication',
    operatingSystem: 'Any',
    browserRequirements: 'Requires JavaScript and a current web browser.',
    isAccessibleForFree: true,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
  };
}
