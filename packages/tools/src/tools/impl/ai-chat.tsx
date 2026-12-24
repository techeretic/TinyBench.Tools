import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Button, Checkbox, downloadBlob, ErrorText, Field, Fixed, IconButton, Note, Panel, Row, Stack } from '../../components/ds';
import ChatMarkdown from '../../components/ChatMarkdown';
import NetworkNote from '../../components/NetworkNote';
import ProviderWarning from '../../components/ProviderWarning';
import {
  DEFAULT_MODEL, PRESETS, addNode, allConversations, deepest, deleteConversation, explainError, exportJson, forgetAllKeys, getKey, isLocal, keyFor,
  listModels, loadProfiles, newConversation, onKeysChange, parseImport, path, putConversation, saveProfiles, setKey, siblings, streamChat,
  titleFrom, toMarkdown, uid, type Attachment, type ChatNode, type Conversation, type Profile,
} from '../../lib/ai-chat';

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
const MAX_TEXT = 400_000;

const fileToAttachment = (f: File): Promise<Attachment> => new Promise((res, rej) => {
  const r = new FileReader();
  r.onerror = () => rej(r.error);
  if (IMAGE_TYPES.includes(f.type)) {
    r.onload = () => res({ kind: 'image', name: f.name, mime: f.type, data: String(r.result).split(',')[1] });
    r.readAsDataURL(f);
  } else {
    r.onload = () => {
      const t = String(r.result);
      if (t.includes('\u0000') || t.length > MAX_TEXT) rej(new Error(`${f.name}: only images (PNG, JPEG, GIF, WebP) and text files up to 400 KB can be attached.`));
      else res({ kind: 'text', name: f.name, mime: f.type || 'text/plain', data: t });
    };
    r.readAsText(f);
  }
});

export default function AiChat() {
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [convs, setConvs] = useState<Conversation[]>([]);
  const [conv, setConv] = useState<Conversation | null>(null);
  const [models, setModels] = useState<string[]>([]);
  const [modelErr, setModelErr] = useState<string[]>([]);
  const [loadingModels, setLoadingModels] = useState(false);
  const [keyText, setKeyText] = useState('');
  const [input, setInput] = useState('');
  const [files, setFiles] = useState<Attachment[]>([]);
  const [fileErr, setFileErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [live, setLive] = useState<{ id: string; text: string; thinking: string } | null>(null);
  const [failure, setFailure] = useState<string[]>([]);
  const [announce, setAnnounce] = useState('');
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [manage, setManage] = useState(false);
  /** A chat moved to another connection, and the one it came from, until the next message. */
  const [moved, setMoved] = useState<{ chat: string; from: string } | null>(null);
  /** Deleted chats, so a reply that ends later doesn't save one again. */
  const deleted = useRef(new Set<string>());
  const abort = useRef<AbortController | null>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const ps = loadProfiles();
    setProfiles(ps);
    allConversations().then((cs) => {
      setConvs(cs);
      setConv(cs[0] ?? newConversation(ps[0]));
    }).catch(() => setConv(newConversation(ps[0])));
  }, []);

  const profile = profiles.find((p) => p.id === conv?.profileId) ?? profiles[0];
  useEffect(() => { if (profile) { setKeyText(getKey(profile.id)); setModels([]); setModelErr([]); } }, [profile?.id]);
  useEffect(() => (profile ? onKeysChange(() => setKeyText(getKey(profile.id))) : undefined), [profile?.id]);

  const msgs = useMemo(() => (conv ? path(conv) : []), [conv]);
  // The chat's connection was deleted, or it was imported. It never moves to another one by itself:
  // what was said to a local server would go to a provider.
  const adrift = !!conv && msgs.length > 0 && !profiles.some((p) => p.id === conv.profileId);
  useEffect(() => { endRef.current?.scrollIntoView?.({ block: 'nearest' }); }, [msgs.length, live?.text.length]);

  const updateProfile = (p: Profile) => { const ps = profiles.map((x) => (x.id === p.id ? p : x)); setProfiles(ps); saveProfiles(ps); };
  const save = async (c: Conversation) => {
    if (deleted.current.has(c.id)) return c;
    const next = { ...c, updated: Date.now() };
    setConv(next);
    if (Object.keys(next.nodes).length) {
      await putConversation(next);
      setConvs((cs) => [next, ...cs.filter((x) => x.id !== next.id)]);
    }
    return next;
  };
  const setConvField = (patch: Partial<Conversation>) => conv && save({ ...conv, ...patch });

  /* ---------- Sending ---------- */

  const generate = async (base: Conversation) => {
    if (!profile || adrift) return;
    const key = keyFor(profile);
    const c: Conversation = structuredClone(base);
    c.profileId = profile.id;
    saveProfiles(profiles); // the chat names its connection, so that must still exist next time
    setMoved(null);
    const history = path(c);
    const node = addNode(c, { parent: c.leaf, role: 'assistant', text: '', model: c.model });
    setConv(c);
    setBusy(true); setFailure([]); setAnnounce('Waiting for the reply…');
    const ctrl = new AbortController();
    abort.current = ctrl;
    let text = '', thinking = '', frame = 0;
    const flush = () => { frame = 0; setLive({ id: node.id, text, thinking }); };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(flush); };
    setLive({ id: node.id, text: '', thinking: '' });
    try {
      const r = await streamChat({
        profile, key, model: c.model, system: c.system, params: c.params, messages: history, signal: ctrl.signal,
        onText: (t) => { text += t; schedule(); }, onThinking: (t) => { thinking += t; schedule(); },
      });
      Object.assign(node, { text, thinking: thinking || undefined, usage: r.usage, stop: r.stop, model: r.model ?? c.model });
      setAnnounce(r.stop === 'refusal' ? 'The model declined to answer.' : `Reply finished. ${text.slice(0, 400)}`);
    } catch (e) {
      if (ctrl.signal.aborted) {
        Object.assign(node, { text, thinking: thinking || undefined, stop: 'stopped' });
        setAnnounce('Stopped.');
      } else {
        const why = explainError(e, profile);
        Object.assign(node, { text, error: why[0] });
        setFailure(why);
        setAnnounce(`Error: ${why[0]}`);
      }
    } finally {
      cancelAnimationFrame(frame);
      setLive(null); setBusy(false); abort.current = null;
      await save(c);
      composer.current?.focus();
    }
  };

  const send = async () => {
    if (!conv || busy || adrift || (!input.trim() && !files.length)) return;
    const c: Conversation = structuredClone(conv);
    if (!Object.keys(c.nodes).length) c.title = titleFrom(input || files[0]?.name || '');
    addNode(c, { parent: c.leaf, role: 'user', text: input, attachments: files.length ? files : undefined });
    setInput(''); setFiles([]);
    await generate(c);
  };

  const stop = () => abort.current?.abort();

  const saveEdit = async () => {
    if (!conv || !editing || busy || adrift) return;
    const old = conv.nodes[editing.id];
    const c: Conversation = structuredClone(conv);
    addNode(c, { parent: old.parent, role: 'user', text: editing.text, attachments: old.attachments });
    setEditing(null);
    await generate(c);
  };

  const retry = async (n: ChatNode) => {
    if (!conv || busy) return;
    await generate({ ...conv, leaf: n.parent });
  };

  const showSibling = (n: ChatNode, dir: number) => {
    if (!conv) return;
    const sibs = siblings(conv, n);
    const next = sibs[sibs.findIndex((s) => s.id === n.id) + dir];
    if (next) save({ ...conv, leaf: deepest(conv, next.id) });
  };

  const onComposerKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); }
  };
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape' && abort.current) { e.preventDefault(); stop(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  /* ---------- Connections ---------- */

  const loadModelList = async () => {
    if (!profile) return;
    setLoadingModels(true); setModelErr([]);
    try {
      const ms = await listModels(profile, keyFor(profile));
      setModels(ms);
      if (conv && (!conv.model || !ms.includes(conv.model))) {
        const pick = ms.includes(profile.model) ? profile.model : ms.includes(DEFAULT_MODEL) ? DEFAULT_MODEL : ms[0] ?? conv.model;
        setConvField({ model: pick });
        updateProfile({ ...profile, model: pick });
      }
      setAnnounce(`${ms.length} models loaded.`);
    } catch (e) {
      setModelErr(explainError(e, profile));
    } finally { setLoadingModels(false); }
  };

  const pickProfile = (id: string) => {
    const p = profiles.find((x) => x.id === id);
    if (p) moveTo(p);
  };
  const moveTo = (p: Profile) => {
    if (!conv) return;
    const from = moved?.chat === conv.id ? moved.from : conv.profileId;
    setMoved(msgs.length && from !== p.id ? { chat: conv.id, from } : null);
    setConvField({ profileId: p.id, model: p.model });
  };
  const addPreset = (i: number) => {
    const p: Profile = { id: uid(), ...PRESETS[i].profile };
    const ps = [...profiles, p];
    setProfiles(ps); saveProfiles(ps);
    moveTo(p);
  };
  const removeProfile = () => {
    if (!profile || profiles.length < 2 || !confirm(`Delete the connection “${profile.name}”?`)) return;
    setKey(profile, '');
    const ps = profiles.filter((p) => p.id !== profile.id);
    setProfiles(ps); saveProfiles(ps);
    if (conv && !msgs.length) setConvField({ profileId: ps[0].id, model: ps[0].model }); // one with messages asks which to use
  };
  const changeKey = (k: string) => { setKeyText(k); if (profile) setKey(profile, k); };
  const toggleSaveKey = (on: boolean) => { if (!profile) return; const p = { ...profile, saveKey: on }; updateProfile(p); setKey(p, keyText); };

  /* ---------- Conversations ---------- */

  const newChat = () => { if (busy) return; setConv(newConversation(profile ?? profiles[0])); setFailure([]); composer.current?.focus(); };
  const openChat = (c: Conversation) => { if (busy) return; setConv(c); setFailure([]); setEditing(null); };
  const removeChat = async (c: Conversation) => {
    if (!confirm(`Delete “${c.title}”?`)) return;
    deleted.current.add(c.id);
    if (conv?.id === c.id) abort.current?.abort();
    await deleteConversation(c.id);
    const rest = convs.filter((x) => x.id !== c.id);
    setConvs(rest);
    if (conv?.id === c.id) setConv(rest[0] ?? newConversation(profile));
  };
  const rename = async (c: Conversation, title: string) => {
    setRenaming(null);
    const t = title.trim() || c.title;
    const next = { ...c, title: t };
    await putConversation(next);
    setConvs((cs) => cs.map((x) => (x.id === c.id ? next : x)));
    if (conv?.id === c.id) setConv(next);
  };
  const importFile = async (f: File) => {
    try {
      const list = parseImport(await f.text());
      for (const c of list) await putConversation(c);
      const cs = await allConversations();
      setConvs(cs); setConv(list[0]);
      setAnnounce(`Imported ${list.length} conversation${list.length === 1 ? '' : 's'}.`);
    } catch (e) { setFailure([(e as Error).message]); }
  };
  const fileBase = (c: Conversation) => c.title.replace(/[^\w-]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'chat';

  const shown = convs.filter((c) => !query.trim() || c.title.toLowerCase().includes(query.toLowerCase())
    || Object.values(c.nodes).some((n) => n.text.toLowerCase().includes(query.toLowerCase())));

  if (!conv || !profile) return <Note>Loading…</Note>;

  const lastAssistant = [...msgs].reverse().find((m) => m.role === 'assistant');

  return (
    <Stack>
      <Panel>
        <Stack>
          <Row align="end">
            <Field label="Connection" htmlFor="ai-profile">
              <select id="ai-profile" value={adrift ? '' : profile.id} disabled={busy} onChange={(e) => pickProfile(e.target.value)}>
                {adrift && <option value="" disabled>Choose a connection</option>}
                {profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </Field>
            <Field label="Model" htmlFor="ai-model">
              <input id="ai-model" list="ai-models" spellCheck={false} autoComplete="off" value={conv.model} disabled={busy || adrift}
                placeholder={profile.adapter === 'anthropic' ? 'claude-opus-5-5' : 'Load models, or type a name'}
                onChange={(e) => { setConvField({ model: e.target.value }); updateProfile({ ...profile, model: e.target.value }); }} />
              <datalist id="ai-models">{models.map((m) => <option key={m} value={m} />)}</datalist>
            </Field>
            <Fixed><Button onClick={loadModelList} disabled={loadingModels || busy || adrift}>{loadingModels ? 'Loading…' : 'Load models'}</Button></Fixed>
            <Fixed><Button variant={manage ? 'primary' : 'default'} aria-expanded={manage} onClick={() => setManage(!manage)}>Connections</Button></Fixed>
          </Row>
          {!profile.keyless && (
            <Row align="end">
              <Field label={`API key for ${profile.name}`} htmlFor="ai-key">
                <input id="ai-key" type="password" autoComplete="off" spellCheck={false} value={keyText} onChange={(e) => changeKey(e.target.value)} placeholder="Kept for this tab only" />
              </Field>
              <Checkbox atInput label="Save the key in this browser" checked={!!profile.saveKey} onChange={(e) => toggleSaveKey(e.target.checked)} />
            </Row>
          )}
          {adrift && <Note role="status" data-testid="ai-moved">This chat’s connection isn’t in this browser. Choose one above to go on. Your next message sends it the whole chat.</Note>}
          {!adrift && moved?.chat === conv.id && <Note role="status" data-testid="ai-moved">This chat was started with another connection. Your next message sends the whole chat to {profile.name}.</Note>}
          <NetworkNote what="the whole chat up to that point, with its attachments, their file names and the system prompt," />
          <ProviderWarning baseUrl={profile.baseUrl} />
          {modelErr.length > 0 && <div className="api-fail" role="alert"><ErrorText>{modelErr[0]}</ErrorText><ul>{modelErr.slice(1).map((m) => <li key={m}>{m}</li>)}</ul></div>}
          {manage && (
            <fieldset className="sf-object ai-manage">
              <legend>Connection settings</legend>
              <Row>
                <Field label="Name" htmlFor="ai-p-name"><input id="ai-p-name" value={profile.name} onChange={(e) => updateProfile({ ...profile, name: e.target.value })} /></Field>
                <Field label="API type" htmlFor="ai-p-adapter">
                  <select id="ai-p-adapter" value={profile.adapter} onChange={(e) => updateProfile({ ...profile, adapter: e.target.value as Profile['adapter'] })}>
                    <option value="anthropic">Anthropic Messages API</option>
                    <option value="openai">OpenAI-compatible Chat Completions</option>
                  </select>
                </Field>
              </Row>
              <Field label="Base URL" htmlFor="ai-p-url" hint={profile.adapter === 'openai' ? 'Up to and including /v1, e.g. http://localhost:11434/v1' : 'Leave as is unless you use a gateway.'}>
                <input id="ai-p-url" type="url" spellCheck={false} value={profile.baseUrl} onChange={(e) => updateProfile({ ...profile, baseUrl: e.target.value })} />
              </Field>
              <Checkbox label="No key needed (local server)" checked={!!profile.keyless} onChange={(e) => updateProfile({ ...profile, keyless: e.target.checked })} />
              <Row align="center">
                <span className="note">Add:</span>
                {PRESETS.map((p, i) => <Button key={p.label} compact onClick={() => addPreset(i)}>{p.label}</Button>)}
              </Row>
              <Row align="center">
                <Button compact disabled={profiles.length < 2} onClick={removeProfile}>Delete this connection</Button>
                <Button compact onClick={() => { forgetAllKeys(); setKeyText(''); updateProfile({ ...profile, saveKey: false }); setAnnounce('All keys forgotten.'); }}>Forget all keys</Button>
              </Row>
              <Note>Keys stay in this browser. Unless you choose to save one, it is kept for this tab only. A browser that reopens your tabs can bring it back, so on a shared computer use “Forget all keys”. A saved key can be read by anyone who can use this browser profile, so prefer keys with a spending limit.</Note>
              {isLocal(profile.baseUrl) && <Note>Local servers must allow this site (CORS). Ollama: set OLLAMA_ORIGINS={typeof location !== 'undefined' ? location.origin : ''} and restart it. LM Studio: turn on “Enable CORS” in the server settings.</Note>}
            </fieldset>
          )}
        </Stack>
      </Panel>
      <p className="sr-only" role="status" aria-live="polite">{announce}</p>

      <div className="ai-layout">
        <nav className="ai-side" aria-label="Conversations">
          <Button variant="primary" icon="plus" onClick={newChat} disabled={busy}>New chat</Button>
          <input type="search" aria-label="Search conversations" placeholder="Search chats" value={query} onChange={(e) => setQuery(e.target.value)} />
          <ul className="ai-convs">
            {shown.map((c) => (
              <li key={c.id} className={c.id === conv.id ? 'on' : ''}>
                {renaming === c.id ? (
                  <input aria-label="Chat name" autoFocus defaultValue={c.title} onBlur={(e) => rename(c, e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') rename(c, e.currentTarget.value); if (e.key === 'Escape') setRenaming(null); }} />
                ) : (
                  <button type="button" className="ai-conv" aria-current={c.id === conv.id} onClick={() => openChat(c)}>{c.title}</button>
                )}
                <IconButton icon="edit" label={`Rename ${c.title}`} className="ghost compact" onClick={() => setRenaming(c.id)} />
                <IconButton icon="trash" label={`Delete ${c.title}`} className="ghost compact" onClick={() => removeChat(c)} />
              </li>
            ))}
            {!shown.length && <li className="note">{convs.length ? 'No matches.' : 'Your chats are kept in this browser.'}</li>}
          </ul>
          <div className="ai-io">
            <Button compact icon="download" disabled={!convs.length} onClick={() => downloadBlob(new Blob([exportJson(convs)], { type: 'application/json' }), 'chats.json')}>Export all</Button>
            <label className="btn compact">Import<input type="file" accept=".json,application/json" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) importFile(f); e.target.value = ''; }} /></label>
          </div>
        </nav>

        <section className="ai-main" aria-label="Chat">
          <details className="ai-settings">
            <summary>Chat settings{conv.system.trim() ? ' · system prompt set' : ''}</summary>
            <Stack>
              <Field label="System prompt" htmlFor="ai-system"><textarea id="ai-system" value={conv.system} onChange={(e) => setConvField({ system: e.target.value })} placeholder="Optional instructions for the whole chat" /></Field>
              <Row>
                <Field label="Temperature" htmlFor="ai-temp" hint="Blank = the model’s default. Newer Claude models don’t accept it.">
                  <input id="ai-temp" type="number" min={0} max={2} step={0.1} value={conv.params.temperature ?? ''} onChange={(e) => setConvField({ params: { ...conv.params, temperature: e.target.value === '' ? undefined : Number(e.target.value) } })} />
                </Field>
                <Field label="Max tokens" htmlFor="ai-max" hint="Blank = a sensible default.">
                  <input id="ai-max" type="number" min={1} step={1} value={conv.params.maxTokens ?? ''} onChange={(e) => setConvField({ params: { ...conv.params, maxTokens: e.target.value === '' ? undefined : Math.max(1, Math.trunc(Number(e.target.value))) } })} />
                </Field>
              </Row>
              <Row align="center">
                <Button compact icon="download" disabled={!msgs.length} onClick={() => downloadBlob(new Blob([toMarkdown(conv)], { type: 'text/markdown' }), `${fileBase(conv)}.md`)}>Export Markdown</Button>
                <Button compact icon="download" disabled={!msgs.length} onClick={() => downloadBlob(new Blob([exportJson([conv])], { type: 'application/json' }), `${fileBase(conv)}.json`)}>Export JSON</Button>
              </Row>
            </Stack>
          </details>

          <ol className="ai-thread" aria-label="Messages">
            {msgs.length === 0 && <li className="ai-empty note">Ask anything. Enter sends, Shift+Enter adds a line, Esc stops a reply.</li>}
            {msgs.map((m) => {
              const sibs = siblings(conv, m);
              const idx = sibs.findIndex((s) => s.id === m.id);
              const isLive = live?.id === m.id;
              const text = isLive ? live.text : m.text;
              const thinking = isLive ? live.thinking : m.thinking;
              return (
                <li key={m.id} className={`ai-msg ${m.role}`} data-testid={`msg-${m.role}`}>
                  <div className="ai-who">{m.role === 'user' ? 'You' : (m.model || 'Assistant')}</div>
                  {editing?.id === m.id ? (
                    <Stack>
                      <textarea aria-label="Edit message" value={editing.text} autoFocus onChange={(e) => setEditing({ ...editing, text: e.target.value })}
                        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); saveEdit(); } if (e.key === 'Escape') { e.stopPropagation(); setEditing(null); } }} />
                      <Row align="center"><Button variant="primary" compact onClick={saveEdit}>Save and send</Button><Button compact onClick={() => setEditing(null)}>Cancel</Button></Row>
                    </Stack>
                  ) : (
                    <>
                      {m.attachments?.map((a) => a.kind === 'image'
                        ? <img key={a.name} className="ai-img" src={`data:${a.mime};base64,${a.data}`} alt={a.name} />
                        : <span key={a.name} className="chip static">{a.name}</span>)}
                      {thinking && <details className="ai-thinking"><summary>Reasoning</summary><p>{thinking}</p></details>}
                      {m.role === 'user' ? <p className="ai-user-text">{m.text}</p> : text ? <ChatMarkdown text={text} /> : isLive ? <Note>…</Note> : null}
                      {m.error && <p className="error">{m.error}</p>}
                      {m.stop === 'stopped' && <Note>Stopped.</Note>}
                      {m.stop === 'refusal' && <Note>The model declined to answer this.</Note>}
                      {(m.stop === 'max_tokens' || m.stop === 'length') && <Note>Cut off at the token limit.</Note>}
                    </>
                  )}
                  {!isLive && editing?.id !== m.id && (
                    <div className="ai-tools">
                      {sibs.length > 1 && (
                        <span className="ai-branch">
                          <IconButton icon="chevronLeft" label="Previous version" className="ghost compact" disabled={idx === 0 || busy} onClick={() => showSibling(m, -1)} />
                          <span aria-label={`Version ${idx + 1} of ${sibs.length}`}>{idx + 1}/{sibs.length}</span>
                          <IconButton icon="chevronRight" label="Next version" className="ghost compact" disabled={idx === sibs.length - 1 || busy} onClick={() => showSibling(m, 1)} />
                        </span>
                      )}
                      {m.role === 'user' && <Button compact className="ghost" disabled={busy || adrift} onClick={() => setEditing({ id: m.id, text: m.text })}>Edit</Button>}
                      {m.role === 'assistant' && m.id === lastAssistant?.id && <Button compact className="ghost" disabled={busy || adrift} onClick={() => retry(m)}>Retry</Button>}
                      {m.role === 'assistant' && m.text && <CopyText text={m.text} />}
                      {m.usage && (m.usage.input !== undefined || m.usage.output !== undefined) && (
                        <span className="note ai-usage">{m.usage.input ?? '?'} in · {m.usage.output ?? '?'} out tokens</span>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
          <div ref={endRef} />

          {failure.length > 0 && (
            <div className="api-fail" role="alert">
              <ErrorText>{failure[0]}</ErrorText>
              {failure.length > 1 && <ul>{failure.slice(1).map((f) => <li key={f}>{f}</li>)}</ul>}
            </div>
          )}

          <div className="ai-composer">
            {files.length > 0 && (
              <div className="chips flush">
                {files.map((f, i) => <button key={i} type="button" className="chip" aria-label={`Remove ${f.name}`} onClick={() => setFiles(files.filter((_, j) => j !== i))}>{f.name} ×</button>)}
              </div>
            )}
            <ErrorText>{fileErr}</ErrorText>
            <label htmlFor="ai-input" className="sr-only">Message</label>
            <textarea id="ai-input" ref={composer} rows={3} value={input} placeholder={profile.keyless || keyText ? 'Message' : 'Add an API key above, then type a message'}
              onChange={(e) => setInput(e.target.value)} onKeyDown={onComposerKey}
              onPaste={async (e) => {
                const imgs = [...e.clipboardData.files].filter((f) => IMAGE_TYPES.includes(f.type));
                if (imgs.length) { e.preventDefault(); setFiles([...files, ...(await Promise.all(imgs.map(fileToAttachment)))]); }
              }} />
            <Row align="center">
              <label className="btn compact">Attach<input type="file" multiple className="sr-only" onChange={async (e) => {
                const list = [...(e.target.files ?? [])];
                e.target.value = '';
                setFileErr('');
                const ok: Attachment[] = [];
                for (const f of list) { try { ok.push(await fileToAttachment(f)); } catch (err) { setFileErr((err as Error).message); } }
                setFiles((fs) => [...fs, ...ok]);
              }} /></label>
              <Fixed push>
                {busy ? <Button onClick={stop} icon="stop">Stop</Button>
                  : <Button variant="primary" icon="send" disabled={adrift || (!input.trim() && !files.length)} onClick={send}>Send</Button>}
              </Fixed>
            </Row>
          </div>
        </section>
      </div>
    </Stack>
  );
}

function CopyText({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return <Button compact className="ghost" onClick={() => navigator.clipboard?.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); })}>{done ? 'Copied' : 'Copy'}</Button>;
}
