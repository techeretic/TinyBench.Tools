// Types for the tool registry (registry.js). Kept in TypeScript; the data is plain JS so
// Node can import it from node_modules (sites' build scripts and tests do).

import type { IconName } from '../lib/icons';

export type CategoryId = 'pdf' | 'developer' | 'text' | 'design' | 'images' | 'utilities' | 'security' | 'media' | 'ai';

export interface Category {
  id: CategoryId;
  name: string;
  blurb: string;
  icon: IconName;
}

export interface Faq {
  q: string;
  a: string;
}

export interface ToolMeta {
  slug: string;
  name: string;
  icon: IconName;
  category: CategoryId;
  /** One line, shown on cards and in search. */
  summary: string;
  /** Longer description for the tool page and meta description. */
  description: string;
  keywords: string[];
  howTo: string[];
  faq?: Faq[];
  /** Sends requests to an address the user enters (API Tester, AI Chat, MCP Server Tester). Listed on the site's Privacy page. */
  network?: true;
}
