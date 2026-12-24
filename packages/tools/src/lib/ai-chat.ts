// AI Chat (TOOL-58): connection profiles, the two provider adapters, the branching
// conversation tree and its IndexedDB store. Requests go straight from the browser to the
// endpoint in the profile; nothing else is contacted.
//
// Adapters
// - 'anthropic': the Anthropic Messages API through the official SDK, loaded only when used,
//   with dangerouslyAllowBrowser (it sends the documented direct-browser-access header).
// - 'openai': any OpenAI-compatible Chat Completions endpoint (hosted, Ollama, LM Studio…),
//   with plain fetch and the SSE stream format.
import { messages } from '../i18n';
import en from '../i18n/en/ai-chat';

const t = messages('ai-chat', en);

export type Adapter = 'anthropic' | 'openai';

export interface Profile {
  id: string;
  name: string;
  adapter: Adapter;
  baseUrl: string;
  model: string;
  /** Opt-in: keep the key in localStorage. Otherwise it lives in sessionStorage only. */
  saveKey?: boolean;
  /** Local servers need no key. */
  keyless?: boolean;
}

export interface Attachment { kind: 'image' | 'text'; name: string; mime: string; data: string }
export interface Usage { input?: number; output?: number }

export interface ChatNode {
  id: string;
  parent: string | null;
  role: 'user' | 'assistant';
  text: string;
  attachments?: Attachment[];
  thinking?: string;
  model?: string;
  usage?: Usage;
  stop?: string;
  /** What went wrong, as a FaultId with a status ("key:401"). Chats saved earlier have the English sentence. */
  error?: string;
  at: number;
}

export interface Params { temperature?: number; maxTokens?: number }

export interface Conversation {
  id: string;
  title: string;
  profileId: string;
  model: string;
  system: string;
  params: Params;
  nodes: Record<string, ChatNode>;
  leaf: string | null;
  created: number;
  updated: number;
}

export const DEFAULT_MODEL = 'claude-opus-5-5';
export const ANTHROPIC_URL = 'https://api.anthropic.com';

/** `label` is made while drawing; the profile is saved, so it holds only names. */
export const PRESETS: { label: () => string; profile: Omit<Profile, 'id'> }[] = [
  { label: () => 'Anthropic Messages API', profile: { name: 'Anthropic', adapter: 'anthropic', baseUrl: ANTHROPIC_URL, model: DEFAULT_MODEL } },
  { label: () => t('presetAny', { api: 'OpenAI-compatible' }), profile: { name: 'OpenAI-compatible', adapter: 'openai', baseUrl: 'https://', model: '' } },
  { label: () => t('presetLocal', { app: 'Ollama' }), profile: { name: 'Ollama', adapter: 'openai', baseUrl: 'http://localhost:11434/v1', model: '', keyless: true } },
  { label: () => t('presetLocal', { app: 'LM Studio' }), profile: { name: 'LM Studio', adapter: 'openai', baseUrl: 'http://localhost:1234/v1', model: '', keyless: true } },
];

export const uid = () => (crypto.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`);
const trimUrl = (u: string) => u.trim().replace(/\/+$/, '');
/** On this device. The whole name counts: localhost.example.com is someone else's server. */
export const isLocal = (u: string) => { try { return /^((.+\.)?localhost|127\.\d+\.\d+\.\d+|\[::1\]|0\.0\.0\.0)$/.test(new URL(u).hostname); } catch { return false; } };

/* ---------- Profiles and keys ---------- */

const PROFILES = 'pa:ai:profiles';
const keyName = (id: string) => `pa:ai:key:${id}`;

export function loadProfiles(): Profile[] {
  try { const v = JSON.parse(localStorage.getItem(PROFILES) || '[]'); if (Array.isArray(v) && v.length) return v; } catch { /* fall through */ }
  return [{ id: uid(), ...PRESETS[0].profile }];
}
export const saveProfiles = (p: Profile[]) => localStorage.setItem(PROFILES, JSON.stringify(p));

/**
 * Session-only keys live in each tab's own sessionStorage, which other tabs can't clear. So each
 * tab notes which "session" its keys belong to, and forgetting all keys ends that session for every
 * tab, also for one the browser reopens later.
 */
const SESSION = 'pa:ai:session';
const sessionLive = () => { const s = sessionStorage.getItem(SESSION); return !!s && s === localStorage.getItem(SESSION); };

export const getKey = (id: string) => localStorage.getItem(keyName(id)) ?? (sessionLive() ? sessionStorage.getItem(keyName(id)) : null) ?? '';
/** The key to send: none for a connection that needs none, even if one was entered before. */
export const keyFor = (p: Profile) => (p.keyless ? '' : getKey(p.id));
export function setKey(p: Profile, key: string) {
  localStorage.removeItem(keyName(p.id));
  sessionStorage.removeItem(keyName(p.id));
  if (!key) return;
  if (p.saveKey) { localStorage.setItem(keyName(p.id), key); return; }
  if (!sessionLive()) {
    clearKeys(sessionStorage); // keys of a session that was ended
    let s = localStorage.getItem(SESSION);
    if (!s) localStorage.setItem(SESSION, (s = uid()));
    sessionStorage.setItem(SESSION, s);
  }
  sessionStorage.setItem(keyName(p.id), key);
}
const clearKeys = (s: Storage) => { for (const k of Object.keys(s)) if (k.startsWith('pa:ai:key:')) s.removeItem(k); };
/** Remove every stored key, saved or session-only, in every tab. */
export function forgetAllKeys() {
  for (const s of [localStorage, sessionStorage]) { clearKeys(s); s.removeItem(SESSION); }
}
/** Calls `fn` when another tab changed or forgot keys. Returns the unsubscribe function. */
export function onKeysChange(fn: () => void) {
  const on = (e: StorageEvent) => { if (!e.key || e.key === SESSION || e.key.startsWith('pa:ai:key:')) fn(); };
  window.addEventListener('storage', on);
  return () => window.removeEventListener('storage', on);
}

/* ---------- The conversation tree ---------- */

/** Messages from the root to the current leaf. */
export function path(c: Conversation, leaf = c.leaf): ChatNode[] {
  const out: ChatNode[] = [];
  for (let id = leaf; id; id = c.nodes[id]?.parent ?? null) out.unshift(c.nodes[id]);
  return out;
}
export const siblings = (c: Conversation, n: ChatNode) => Object.values(c.nodes).filter((x) => x.parent === n.parent && x.role === n.role).sort((a, b) => a.at - b.at);
/** Follow the newest child down to a leaf. */
export function deepest(c: Conversation, id: string): string {
  for (;;) {
    const kids = Object.values(c.nodes).filter((x) => x.parent === id).sort((a, b) => b.at - a.at);
    if (!kids.length) return id;
    id = kids[0].id;
  }
}
export function addNode(c: Conversation, n: Omit<ChatNode, 'id' | 'at'>): ChatNode {
  const node = { ...n, id: uid(), at: Date.now() + Object.keys(c.nodes).length / 1000 };
  c.nodes[node.id] = node;
  c.leaf = node.id;
  return node;
}

/** Titles this tool gave. They are saved in English, and shown in the page's language. */
const UNTITLED = 'New chat', IMPORTED = 'Imported chat';
export const chatTitle = (c: Conversation) => (c.title === UNTITLED ? t('newChat') : c.title === IMPORTED ? t('importedChat') : c.title);

export function newConversation(p: Profile): Conversation {
  const now = Date.now();
  return { id: uid(), title: UNTITLED, profileId: p.id, model: p.model, system: '', params: {}, nodes: {}, leaf: null, created: now, updated: now };
}

/* ---------- Requests ---------- */

export interface StreamArgs {
  profile: Profile;
  key: string;
  model: string;
  system: string;
  params: Params;
  messages: ChatNode[];
  signal: AbortSignal;
  onText: (t: string) => void;
  onThinking?: (t: string) => void;
}
export interface StreamResult { usage?: Usage; stop?: string; model?: string }

/** A text file inside a message. What a model reads stays in English. */
const textOf = (a: Attachment, head = `File: ${a.name}`) => `${head}\n\`\`\`\n${a.data}\n\`\`\``;

export function anthropicMessages(msgs: ChatNode[]) {
  return msgs.filter((m) => !m.error || m.text).map((m) => {
    if (m.role === 'assistant' || !m.attachments?.length) return { role: m.role, content: m.text || '…' };
    return {
      role: m.role,
      content: [
        ...m.attachments.map((a) => a.kind === 'image'
          ? { type: 'image' as const, source: { type: 'base64' as const, media_type: a.mime as 'image/png', data: a.data } }
          : { type: 'text' as const, text: textOf(a) }),
        ...(m.text ? [{ type: 'text' as const, text: m.text }] : []),
      ],
    };
  });
}

export function openaiMessages(system: string, msgs: ChatNode[]) {
  return [
    ...(system.trim() ? [{ role: 'system', content: system }] : []),
    ...msgs.filter((m) => !m.error || m.text).map((m) => {
      if (m.role === 'assistant' || !m.attachments?.length) return { role: m.role, content: m.text };
      return {
        role: m.role,
        content: [
          ...m.attachments.map((a) => a.kind === 'image'
            ? { type: 'image_url', image_url: { url: `data:${a.mime};base64,${a.data}` } }
            : { type: 'text', text: textOf(a) }),
          ...(m.text ? [{ type: 'text', text: m.text }] : []),
        ],
      };
    }),
  ];
}

/** Models that accept server-side refusal fallbacks ("default" routing). */
const FALLBACK_MODELS = /^claude-(fable-5-[12]|opus-5(-5)?|sonnet-5-5)$/;
/** Output caps learned from the models list, so the default max_tokens fits each model. */
const modelCaps = new Map<string, number>();

let sdk: Promise<typeof import('@anthropic-ai/sdk')> | null = null;
const loadSdk = () => (sdk ??= import('@anthropic-ai/sdk'));

async function anthropicClient(p: Profile, key: string) {
  const { default: Anthropic } = await loadSdk();
  return new Anthropic({ apiKey: key, baseURL: trimUrl(p.baseUrl) || ANTHROPIC_URL, dangerouslyAllowBrowser: true, maxRetries: 0 });
}

export async function listModels(p: Profile, key: string): Promise<string[]> {
  if (p.adapter === 'anthropic') {
    const client = await anthropicClient(p, key);
    const out: string[] = [];
    for await (const m of client.models.list({ limit: 100 })) {
      out.push(m.id);
      const cap = (m as { max_tokens?: number }).max_tokens;
      if (cap) modelCaps.set(m.id, cap);
    }
    return out;
  }
  const r = await fetch(`${trimUrl(p.baseUrl)}/models`, { headers: key ? { Authorization: `Bearer ${key}` } : {} });
  if (!r.ok) throw new HttpError(r.status, await r.text().catch(() => ''));
  const j = await r.json();
  return ((j.data ?? j.models ?? []) as { id?: string; name?: string }[]).map((m) => m.id ?? m.name ?? '').filter(Boolean);
}

export class HttpError extends Error {
  constructor(public status: number, public body: string) {
    super(`HTTP ${status}${body ? `: ${errorText(body)}` : ''}`);
  }
}
/** The server started an answer, and then sent an error instead of the rest. */
class Broken extends Error {}
function errorText(body: string) {
  try { const j = JSON.parse(body); return j.error?.message ?? j.message ?? j.error ?? body; } catch { return body.slice(0, 300); }
}

export async function streamChat(a: StreamArgs): Promise<StreamResult> {
  return a.profile.adapter === 'anthropic' ? streamAnthropic(a) : streamOpenAI(a);
}

async function streamAnthropic(a: StreamArgs): Promise<StreamResult> {
  const client = await anthropicClient(a.profile, a.key);
  const fallback = FALLBACK_MODELS.test(a.model);
  const body = {
    model: a.model,
    max_tokens: a.params.maxTokens ?? Math.min(64000, modelCaps.get(a.model) ?? 64000),
    ...(a.system.trim() ? { system: a.system } : {}),
    ...(a.params.temperature !== undefined ? { temperature: a.params.temperature } : {}),
    // Newer models stream thinking with empty text by default; ask for a readable summary.
    ...(/^claude-(opus|sonnet|fable|haiku)-5/.test(a.model) ? { thinking: { type: 'adaptive' as const, display: 'summarized' as const } } : {}),
    ...(fallback ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
    messages: anthropicMessages(a.messages),
  };
  const stream = client.beta.messages.stream(body as Parameters<typeof client.beta.messages.stream>[0], { signal: a.signal });
  for await (const ev of stream) {
    if (ev.type === 'content_block_delta') {
      if (ev.delta.type === 'text_delta') a.onText(ev.delta.text);
      else if (ev.delta.type === 'thinking_delta') a.onThinking?.(ev.delta.thinking);
    }
  }
  const msg = await stream.finalMessage();
  return { usage: { input: msg.usage.input_tokens, output: msg.usage.output_tokens }, stop: msg.stop_reason ?? undefined, model: msg.model };
}

async function streamOpenAI(a: StreamArgs): Promise<StreamResult> {
  const body = {
    model: a.model,
    stream: true,
    stream_options: { include_usage: true },
    messages: openaiMessages(a.system, a.messages),
    ...(a.params.temperature !== undefined ? { temperature: a.params.temperature } : {}),
    ...(a.params.maxTokens !== undefined ? { max_tokens: a.params.maxTokens } : {}),
  };
  const r = await fetch(`${trimUrl(a.profile.baseUrl)}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(a.key ? { Authorization: `Bearer ${a.key}` } : {}) },
    body: JSON.stringify(body),
    signal: a.signal,
  });
  if (!r.ok) throw new HttpError(r.status, await r.text().catch(() => ''));
  const out: StreamResult = {};
  if (!r.headers.get('content-type')?.includes('event-stream')) {
    const j = await r.json();
    a.onText(j.choices?.[0]?.message?.content ?? '');
    return { stop: j.choices?.[0]?.finish_reason, model: j.model, usage: j.usage && { input: j.usage.prompt_tokens, output: j.usage.completion_tokens } };
  }
  for await (const data of sseData(r.body!)) {
    if (data === '[DONE]') break;
    let j;
    try { j = JSON.parse(data); } catch { continue; }
    if (j.error) throw new Broken(j.error.message ?? String(j.error));
    const ch = j.choices?.[0];
    const delta = ch?.delta;
    if (delta?.reasoning_content || delta?.reasoning) a.onThinking?.(delta.reasoning_content ?? delta.reasoning);
    if (delta?.content) a.onText(delta.content);
    if (ch?.finish_reason) out.stop = ch.finish_reason;
    if (j.model) out.model = j.model;
    if (j.usage) out.usage = { input: j.usage.prompt_tokens, output: j.usage.completion_tokens };
  }
  return out;
}

/** The `data:` payloads of a server-sent event stream. */
export async function* sseData(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (value) buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.search(/\r?\n\r?\n/)) >= 0) {
      const ev = buf.slice(0, i);
      buf = buf.slice(i).replace(/^\r?\n\r?\n/, '');
      const data = ev.split(/\r?\n/).filter((l) => l.startsWith('data:')).map((l) => l.slice(5).replace(/^ /, '')).join('\n');
      if (data) yield data;
    }
    if (done) { if (buf.trim().startsWith('data:')) yield buf.trim().slice(5).trim(); return; }
  }
}

type FaultId = 'key' | 'missing' | 'missingOpenai' | 'limit' | 'status' | 'broke' | 'noReply';

/** What went wrong, to save with the message: "key:401". */
export function faultOf(e: unknown, p: Profile): string {
  const status = (e as { status?: number } | null)?.status;
  const id: FaultId = status === 401 || status === 403 ? 'key'
    : status === 404 ? (p.adapter === 'openai' ? 'missingOpenai' : 'missing')
    : status === 429 ? 'limit'
    : status && status >= 400 ? 'status'
    // The SDK keeps what the server sent in `error`.
    : e instanceof Broken || (e as { error?: unknown } | null)?.error ? 'broke'
    // No status: the request never got a readable reply. In a browser that is almost always CORS.
    : 'noReply';
  return status ? `${id}:${status}` : id;
}

/** The sentences chats were saved with before they were ids. */
const OLDER: [RegExp, FaultId][] = [
  [/^The server refused the key \((\d+)\)/, 'key'], [/^Not found \(404\)\. Check the base URL \(/, 'missingOpenai'], [/^Not found \(404\)/, 'missing'],
  [/^Rate limited or out of credit/, 'limit'], [/^The server returned (\d+)\.$/, 'status'], [/^The request didn’t get a readable reply/, 'noReply'],
];

/** A saved fault in the page's language. */
export function faultText(saved: string): string {
  let [, id, status = ''] = /^(\w+)(?::(\d+))?$/.exec(saved) ?? [];
  for (const [re, was] of id ? [] : OLDER) { const m = re.exec(saved); if (m) { id = was; status = m[1] ?? ''; break; } }
  switch (id as FaultId) {
    case 'key': return t('key', { status });
    case 'status': return t('status', { status });
    case 'missingOpenai': return t('missingOpenai', { path: '/v1' });
    case 'missing': case 'limit': case 'broke': case 'noReply': return t(id as 'missing' | 'limit' | 'broke' | 'noReply');
    default: return saved;
  }
}

/** Plain-language explanation of a failed request, with CORS help for the profile's server. */
export function explainError(e: unknown, p: Profile): string[] {
  const fault = faultOf(e, p);
  // The server's own words, as it wrote them.
  if (fault !== 'noReply') return [faultText(fault), ((e as Error).message ?? String(e)).replace(/^\d{3} /, '')];
  const origin = typeof location !== 'undefined' ? location.origin : '';
  const out = [faultText(fault)];
  if (p.adapter === 'anthropic') out.push(t('helpAnthropic'));
  else if (isLocal(p.baseUrl)) out.push(t('helpOllama', { variable: 'OLLAMA_ORIGINS', example: `OLLAMA_ORIGINS=${origin}` }), t('helpLmStudio'), t('helpNetwork'));
  else out.push(t('helpHosted'));
  return out;
}

/* ---------- Storage (IndexedDB) ---------- */

const DB = 'pa-ai-chat';
const STORE = 'conversations';
let dbp: Promise<IDBDatabase> | null = null;
function db() {
  return (dbp ??= new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
}
function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return db().then((d) => new Promise((res, rej) => {
    const req = fn(d.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  }));
}
export const allConversations = () => tx<Conversation[]>('readonly', (s) => s.getAll()).then((l) => l.sort((a, b) => b.updated - a.updated));
export const putConversation = (c: Conversation) => tx('readwrite', (s) => s.put(c));
export const deleteConversation = (id: string) => tx('readwrite', (s) => s.delete(id));
/** Deletes every chat and every key, also those kept for this session only (for "erase everything" buttons). */
export async function eraseChats(): Promise<void> {
  forgetAllKeys();
  try { await tx('readwrite', (s) => s.clear()); } catch { /* storage blocked: nothing was saved */ }
}

/* ---------- Export / import ---------- */

export function toMarkdown(c: Conversation): string {
  const lines = [`# ${chatTitle(c)}`, '', t('mdModel', { model: c.model }), ''];
  if (c.system.trim()) lines.push(`## ${t('mdSystem')}`, '', c.system, '');
  for (const n of path(c)) {
    lines.push(`## ${n.role === 'user' ? t('you') : t('assistant')}`, '');
    for (const a of n.attachments ?? []) lines.push(a.kind === 'image' ? `*[${t('mdImage', { name: a.name })}]*` : textOf(a, t('mdFile', { name: a.name })), '');
    lines.push(n.text || (n.error ? `*${t('error', { reason: faultText(n.error) })}*` : ''), '');
  }
  return lines.join('\n');
}

export const exportJson = (cs: Conversation[]) => JSON.stringify({ format: 'pa-ai-chat', version: 1, conversations: cs }, null, 2);

/** Accepts this tool's export (one or many conversations). New ids avoid overwriting. */
export function parseImport(text: string): Conversation[] {
  let j;
  try { j = JSON.parse(text); } catch { throw new Error(t('notExport')); }
  const list: unknown[] = Array.isArray(j) ? j : Array.isArray(j?.conversations) ? j.conversations : [j];
  return list.map((x) => {
    const c = x as Conversation;
    if (!c || typeof c !== 'object' || !c.nodes || typeof c.nodes !== 'object' || !('leaf' in c)) throw new Error(t('notExport'));
    return { ...c, id: uid(), title: c.title || IMPORTED, params: c.params ?? {}, system: c.system ?? '' };
  });
}

export const titleFrom = (text: string) => text.replace(/\s+/g, ' ').trim().slice(0, 60) || UNTITLED;
