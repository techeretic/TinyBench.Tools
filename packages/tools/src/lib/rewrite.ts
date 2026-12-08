// Summarize & Rewrite (TOOL-113): the actions, their instructions, and how long texts are split.

export type ActionId = 'summary' | 'bullets' | 'tldr' | 'shorter' | 'friendlier' | 'formal' | 'grammar' | 'email' | 'post' | 'actions';

export interface Action {
  id: ActionId;
  label: string;
  group: 'Summarize' | 'Rewrite' | 'Turn into';
  /** What the model is asked to do. */
  instruction: string;
  /** The result is the same text changed, so a diff makes sense (and long texts go part by part). */
  edit: boolean;
  /** Most words to write, as a share of the input's (and at least `min`). */
  share: number;
  min: number;
}

export const ACTIONS: Action[] = [
  { id: 'summary', label: 'Short summary', group: 'Summarize', instruction: 'Summarize the text in one short paragraph of 3 to 5 sentences. Keep the key facts, names and numbers.', edit: false, share: 0.25, min: 120 },
  { id: 'bullets', label: 'Key points', group: 'Summarize', instruction: 'List the key points of the text as 3 to 7 short bullet points, each starting with "- ". Keep names and numbers.', edit: false, share: 0.3, min: 150 },
  { id: 'tldr', label: 'TL;DR', group: 'Summarize', instruction: 'Write one sentence of at most 25 words that sums up the text above. Reply with only that sentence.', edit: false, share: 0, min: 60 },
  { id: 'shorter', label: 'Shorter', group: 'Rewrite', instruction: 'Rewrite the text to be about half as long. Keep the meaning, the facts and the language it is written in.', edit: true, share: 0.8, min: 80 },
  { id: 'friendlier', label: 'Friendlier', group: 'Rewrite', instruction: 'Rewrite the text in a warmer, friendlier tone. Keep the meaning, the facts and the language it is written in.', edit: true, share: 1.4, min: 80 },
  { id: 'formal', label: 'More formal', group: 'Rewrite', instruction: 'Rewrite the text above in a more formal, professional tone. Keep the meaning and every fact; do not add facts, names or dates. Reply with only the rewritten text.', edit: true, share: 1.4, min: 80 },
  { id: 'grammar', label: 'Fix grammar', group: 'Rewrite', instruction: 'Rewrite the text above with its spelling, grammar and punctuation corrected. Change as little as possible: keep the wording, tone and line breaks. Reply with only the corrected text, with no explanation.', edit: true, share: 1.3, min: 80 },
  { id: 'email', label: 'Email', group: 'Turn into', instruction: 'Turn the text above into a clear, polite email: a subject line starting with "Subject: ", a greeting, a short body and a sign-off. Use only facts from the text; do not add dates, names or details.', edit: false, share: 0.8, min: 200 },
  { id: 'post', label: 'Short post', group: 'Turn into', instruction: 'Turn the text into one short social media post of at most 280 characters. No hashtags unless the text has them.', edit: false, share: 0, min: 90 },
  { id: 'actions', label: 'Action items', group: 'Turn into', instruction: 'List every task in the text above: each thing someone has to do, send or decide. One line per task, in the form "- [ ] Who: what, by when" (leave out who or when if the text does not say). If there are none, reply "No action items found."', edit: false, share: 0.3, min: 150 },
];

export const action = (id: ActionId) => ACTIONS.find((a) => a.id === id)!;

export const SYSTEM = 'You are a careful writing assistant. Follow the instruction exactly. Reply with only the result: no introduction, no notes, no quotes around it.';

export const words = (s: string) => (s.match(/\S+/g) ?? []).length;

/** The user message for one action on one piece of text. */
export const promptFor = (a: Action, text: string) => `Text:\n"""\n${text.trim()}\n"""\n\n${a.instruction}`;

/** Token budget for the answer (about 1.4 tokens a word, plus room). */
export const maxTokens = (a: Action, text: string) => Math.min(2000, Math.round(Math.max(a.min, words(text) * a.share) * 1.4) + 40);

/**
 * Splits a long text into parts of at most `max` words, at paragraph breaks where it can
 * (then sentences, then words).
 */
export function split(text: string, max: number): string[] {
  const paras = text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const pieces: string[] = [];
  for (const p of paras) {
    if (words(p) <= max) { pieces.push(p); continue; }
    let cur = '';
    for (const s of p.match(/[^.!?]+[.!?]+["')\]]*\s*|[^.!?]+$/g) ?? [p]) {
      if (words(s) > max) {
        const w = s.match(/\S+/g)!;
        for (let i = 0; i < w.length; i += max) { if (cur) { pieces.push(cur.trim()); cur = ''; } pieces.push(w.slice(i, i + max).join(' ')); }
      } else if (words(cur) + words(s) > max) { pieces.push(cur.trim()); cur = s; } else cur += s;
    }
    if (cur.trim()) pieces.push(cur.trim());
  }
  // Join neighbouring pieces back together up to the limit.
  const parts: string[] = [];
  for (const p of pieces) {
    const last = parts[parts.length - 1];
    if (last !== undefined && words(last) + words(p) <= max) parts[parts.length - 1] = `${last}\n\n${p}`; else parts.push(p);
  }
  return parts;
}

/** Removes what small models like to add around the answer: a preamble, quotes, fences. */
export function tidy(out: string): string {
  let t = out.trim();
  t = t.replace(/^(sure|certainly|of course|here(’|')s|here is|here are)[^\n]*:\s*\n+/i, '');
  t = t.replace(/^```[a-z]*\n([\s\S]*?)\n```$/i, '$1').replace(/\n```\s*$/, '').replace(/^```[a-z]*\n/i, '');
  t = t.replace(/^"""\s*([\s\S]*?)\s*"""$/, '$1');
  if (/^".*"$/s.test(t) && !t.slice(1, -1).includes('"')) t = t.slice(1, -1);
  return t.trim();
}
