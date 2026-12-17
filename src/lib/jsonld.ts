// Structured data shared by the tool and category pages (#13).
import type { Category, ToolMeta } from '@pshetye/tools/registry';
import type { FlowMeta } from '@pshetye/tools/flows';
import { categoryHref, link, toolHref } from '../../design-system/components/links';
import { t } from '../../design-system/components/text';
import { messages } from '@pshetye/tools/i18n';
import en from '../i18n/en/tool';
import { ogImageUrl } from './og';

export const SITE = 'https://tinybench.tools';
export const abs = (path: string) => new URL(path, SITE).href;
/** The maker, as one Person shared by all of his sites, so search engines can tie them together. */
export const PERSON = { '@type': 'Person', '@id': 'https://prathamesh.dev/about/#person', name: 'Prathamesh Shetye', url: 'https://prathamesh.dev/about/' };
const tool = messages('tool', en);
type Faq = NonNullable<ToolMeta['faq']>[number];

/** BreadcrumbList from pages' names and their addresses. */
export const trail = (crumbs: { name: string; href: string }[]) => ({
  '@type': 'BreadcrumbList',
  itemListElement: [{ name: t('home'), href: link('/').href }, ...crumbs].map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, item: abs(c.href) })),
});

/** FAQPage, when there are questions. */
export const faqPage = (faq?: Faq[]) => (faq?.length
  ? [{ '@type': 'FAQPage', mainEntity: faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) }]
  : []);

/** Matches the visible trail in ShellTop: Home / Category [/ Tool]. */
export const breadcrumbs = (cat: Category, of?: ToolMeta) => trail([
  { name: cat.name, href: categoryHref(cat.id) },
  ...(of ? [{ name: of.name, href: toolHref(of.slug) }] : []),
]);

const APP_CATEGORY: Partial<Record<string, string>> = {
  images: 'MultimediaApplication',
  media: 'MultimediaApplication',
  developer: 'DeveloperApplication',
  design: 'DesignApplication',
  security: 'SecurityApplication',
};

/** WebApplication for a tool or flow page. No ratings or reviews: TinyBench has none, and none are made up. */
function application(name: string, description: string | undefined, href: string, category: string, image?: string) {
  return {
    '@type': 'WebApplication', name, description, url: abs(href), ...(image && { image }),
    applicationCategory: category,
    operatingSystem: 'Any',
    browserRequirements: tool('needsBrowser'),
    isAccessibleForFree: true,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    author: PERSON,
  };
}
export const webApplication = (x: ToolMeta) => // the same card the page's og:image uses
  application(x.name, x.description, toolHref(x.slug), APP_CATEGORY[x.category] ?? 'UtilitiesApplication', ogImageUrl(x.slug, new URL(SITE)));
export const flowApplication = (f: FlowMeta) =>
  application(f.name, f.description, link(`/flows/${f.slug}/`).href, 'MultimediaApplication');
