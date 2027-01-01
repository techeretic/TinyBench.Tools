// What search looks through, loaded when it opens (design-system/components/CommandPalette.tsx).
import { tools as english } from '@pshetye/tools/registry';
import type { SearchList } from '../../../design-system/components/search';
import { messages } from '@pshetye/tools/i18n';
import en from '../../i18n/en/search';
import { registry, versions } from '../../lib/languages';

const t = messages('search', en);

export const getStaticPaths = () => versions('/');

export function GET() {
  const items: SearchList['items'] = registry().tools.map(({ slug, name, category, summary, keywords }, i) => ({
    slug, name, category, summary, keywords, ...(name !== english[i].name && { english: english[i].name }),
  }));
  return new Response(JSON.stringify({ items, skip: t('searchSkip'), same: t('searchSame') } satisfies SearchList));
}
