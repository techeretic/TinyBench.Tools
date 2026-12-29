import type { Faq } from '../tools/types';

export interface FlowMeta {
  slug: string;
  name: string;
  /** live: has a page and a component in flows/impl. planned: listed as coming soon. */
  status: 'live' | 'planned';
  /** What it works on; 'any' for flows that mix tools. */
  kind: 'images' | 'pdf' | 'any';
  summary: string;
  /** The steps it offers, for the Flows section's cards. */
  steps: string[];
  description?: string;
  keywords?: string[];
  howTo?: string[];
  faq?: Faq[];
  /** Where the browser keeps the flows saved on this page (localStorage), so a site can list them. */
  storage?: string;
  /** GitHub issue tracking a planned flow. */
  issue?: number;
}
export declare const flows: FlowMeta[];
export declare const flowBySlug: Map<string, FlowMeta>;
export declare const liveFlows: FlowMeta[];
