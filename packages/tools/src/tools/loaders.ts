// One lazy loader per tool, so each tool (and its heavy libraries) is its own chunk and
// loads only on its page. Keys are tool slugs, matching the registry.
import type { ComponentType } from 'react';

type ToolModule = { default: ComponentType };
const modules = import.meta.glob<ToolModule>('./impl/*.tsx');

export const loaders: Record<string, () => Promise<ToolModule>> = Object.fromEntries(
  Object.entries(modules).map(([path, load]) => [path.slice('./impl/'.length, -'.tsx'.length), load]),
);
