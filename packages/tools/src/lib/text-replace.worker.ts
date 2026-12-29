// Find and replace for Make your own flow (#53), off the page's thread: a pattern from a shared
// link can take forever on the wrong text, and a worker can be stopped where the page could not.
import { compile, type Rule } from './find-replace';

self.onmessage = (e: MessageEvent<{ text: string; rule: Rule }>) => {
  const { text, rule } = e.data;
  let re: RegExp;
  try { re = compile(rule, false); } catch (er) { self.postMessage({ bad: (er as Error).message }); return; }
  // Patterns use the native replacement syntax ($1, $&); plain text goes in as it is.
  self.postMessage({ text: rule.regex ? text.replace(re, rule.replace) : text.replace(re, () => rule.replace) });
};
