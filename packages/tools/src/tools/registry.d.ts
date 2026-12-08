import type { Category, CategoryId, Faq, ToolMeta } from './types';

export type { Category, CategoryId, Faq, ToolMeta };
export declare const categories: Category[];
export declare const tools: ToolMeta[];
export declare const toolBySlug: Map<string, ToolMeta>;
export declare const categoryById: Map<CategoryId, Category>;
export declare const toolsIn: (id: CategoryId) => ToolMeta[];
/** Categories with at least one tool. */
export declare const liveCategories: Category[];
