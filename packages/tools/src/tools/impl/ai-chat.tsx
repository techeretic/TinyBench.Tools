import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Button, Checkbox, downloadBlob, ErrorText, Field, Fixed, IconButton, Note, OptionalNumberInput, Panel, Row, Stack } from '../../components/ds';
import ChatMarkdown from '../../components/ChatMarkdown';
import NetworkNote from '../../components/NetworkNote';
import ProviderWarning from '../../components/ProviderWarning';
import {
  DEFAULT_MODEL, PRESETS, addNode, allConversations, chatTitle, deepest, deleteConversation, explainError, exportJson, faultOf, faultText, forgetAllKeys, getKey, isLocal, keyFor,
  listModels, loadProfiles, newConversation, onKeysChange, parseImport, path, putConversation, saveProfiles, setKey, siblings, streamChat,
  titleFrom, toMarkdown, uid, type Attachment, type ChatNode, type Conversation, type Profile,
} from '../../lib/ai-chat';
import { tu } from '../../components/ui';
import { messages } from '../../i18n';
import en from '../../i18n/en/ai-chat';

const t = messages('ai-chat', en);

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
const MAX_TEXT = 400_000;
/** Names of APIs, the same in every language. */
const ADAPTERS = { anthropic: 'Anthropic Messages API', openai: 'OpenAI-compatible Chat Completions' };

const fileToAttachment = (f: File): Promise<Attachment> => new Promise((res, rej) => {
  const r = new FileReader();
  r.onerror = () => rej(r.error);
  if (IMAGE_TYPES.includes(f.type)) {
    r.onload = () => res({ kind: 'image', name: f.name, mime: f.type, data: String(r.result).split(',')[1] });
    r.readAsDataURL(f);
  } else {
    r.onload = () => {
      const text = String(r.result);
      if (text.includes('\u0000') || text.length > MAX_TEXT) rej(new Error(t('wrongFile', { name: f.name })));
      else res({ kind: 'text', name: f.name, mime: f.type || 'text/plain', data: text });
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
    setBusy(true); setFailure([]); setAnnounce(t('waiting'));
    const ctrl = new AbortController();
    abort.current = ctrl;
    let text = '', thinking = '', frame = 0;
    const flush = () => { frame = 0; setLive({ id: node.id, text, thinking }); };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(flush); };
    setLive({ id: node.id, text: '', thinking: '' });
    try {
      const r = await streamChat({
        profile, key, model: c.model, system: c.system, params: c.params, messages: history, signal: ctrl.signal,
        onText: (s) => { text += s; schedule(); }, onThinking: (s) => { thinking += s; schedule(); },
      });
      Object.assign(node, { text, thinking: thinking || undefined, usage: r.usage, stop: r.stop, model: r.model ?? c.model });
      setAnnounce(r.stop === 'refusal' ? t('declined') : t('finished', { text: text.slice(0, 400) }));
    } catch (e) {
      if (ctrl.signal.aborted) {
        Object.assign(node, { text, thinking: thinking || undefined, stop: 'stopped' });
        setAnnounce(t('stopped'));
      } else {
        const why = explainError(e, profile);
        Object.assign(node, { text, error: faultOf(e, profile) });
        setFailure(why);
        setAnnounce(t('error', { reason: why[0] }));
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
      setAnnounce(t('modelsLoaded', { n: ms.length }));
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
    if (!profile || profiles.length < 2 || !confirm(t('confirmConnection', { name: profile.name }))) return;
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
    if (!confirm(t('confirmDelete', { name: chatTitle(c) }))) return;
    deleted.current.add(c.id);
    if (conv?.id === c.id) abort.current?.abort();
    await deleteConversation(c.id);
    const rest = convs.filter((x) => x.id !== c.id);
    setConvs(rest);
    if (conv?.id === c.id) setConv(rest[0] ?? newConversation(profile));
  };
  const rename = async (c: Conversation, title: string) => {
    setRenaming(null);
    // Leaving the name as it is keeps the saved one, which can be an id of ours ("New chat").
    const name = title.trim();
    const next = { ...c, title: !name || name === chatTitle(c) ? c.title : name };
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
      setAnnounce(t('imported', { n: list.length }));
    } catch (e) { setFailure([(e as Error).message]); }
  };
  const fileBase = (c: Conversation) => chatTitle(c).normalize('NFKD').replace(/\p{M}/gu, '').replace(/[^\w-]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || t('oneFile');

  const shown = convs.filter((c) => !query.trim() || chatTitle(c).toLowerCase().includes(query.toLowerCase())
    || Object.values(c.nodes).some((n) => n.text.toLowerCase().includes(query.toLowerCase())));

  if (!conv || !profile) return <Note>{t('loading')}</Note>;

  const lastAssistant = [...msgs].reverse().find((m) => m.role === 'assistant');

  return (
    <Stack>
      <Panel>
        <Stack>
          <Row align="end">
            <Field label={t('connection')} htmlFor="ai-profile">
              <select id="ai-profile" value={adrift ? '' : profile.id} disabled={busy} onChange={(e) => pickProfile(e.target.value)}>
                {adrift && <option value="" disabled>{t('chooseConnection')}</option>}
                {profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </Field>
            <Field label={t('model')} htmlFor="ai-model">
              <input id="ai-model" list="ai-models" spellCheck={false} autoComplete="off" value={conv.model} disabled={busy || adrift}
                placeholder={profile.adapter === 'anthropic' ? DEFAULT_MODEL : t('modelPlaceholder')}
                onChange={(e) => { setConvField({ model: e.target.value }); updateProfile({ ...profile, model: e.target.value }); }} />
              <datalist id="ai-models">{models.map((m) => <option key={m} value={m} />)}</datalist>
            </Field>
            <Fixed><Button onClick={loadModelList} disabled={loadingModels || busy || adrift}>{loadingModels ? t('loading') : t('loadModels')}</Button></Fixed>
            <Fixed><Button variant={manage ? 'primary' : 'default'} aria-expanded={manage} onClick={() => setManage(!manage)}>{t('connections')}</Button></Fixed>
          </Row>
          {!profile.keyless && (
            <Row align="end">
              <Field label={t('apiKey', { name: profile.name })} htmlFor="ai-key">
                <input id="ai-key" type="password" autoComplete="off" spellCheck={false} value={keyText} onChange={(e) => changeKey(e.target.value)} placeholder={t('keyPlaceholder')} />
              </Field>
              <Checkbox atInput label={t('saveKey')} checked={!!profile.saveKey} onChange={(e) => toggleSaveKey(e.target.checked)} />
            </Row>
          )}
          {adrift && <Note role="status" data-testid="ai-moved">{t('connectionGone')}</Note>}
          {!adrift && moved?.chat === conv.id && <Note role="status" data-testid="ai-moved">{t('connectionChanged', { name: profile.name })}</Note>}
          <NetworkNote what={t('wholeChat')} />
          <ProviderWarning baseUrl={profile.baseUrl} />
          {modelErr.length > 0 && <div className="api-fail" role="alert"><ErrorText>{modelErr[0]}</ErrorText><ul>{modelErr.slice(1).map((m) => <li key={m}>{m}</li>)}</ul></div>}
          {manage && (
            <fieldset className="sf-object ai-manage">
              <legend>{t('settings')}</legend>
              <Row>
                <Field label={t('name')} htmlFor="ai-p-name"><input id="ai-p-name" value={profile.name} onChange={(e) => updateProfile({ ...profile, name: e.target.value })} /></Field>
                <Field label={t('apiType')} htmlFor="ai-p-adapter">
                  <select id="ai-p-adapter" value={profile.adapter} onChange={(e) => updateProfile({ ...profile, adapter: e.target.value as Profile['adapter'] })}>
                    <option value="anthropic">{ADAPTERS.anthropic}</option>
                    <option value="openai">{ADAPTERS.openai}</option>
                  </select>
                </Field>
              </Row>
              <Field label={t('baseUrl')} htmlFor="ai-p-url" hint={profile.adapter === 'openai' ? t('baseUrlOpenai', { path: '/v1', example: 'http://localhost:11434/v1' }) : t('baseUrlAnthropic')}>
                <input id="ai-p-url" type="url" spellCheck={false} value={profile.baseUrl} onChange={(e) => updateProfile({ ...profile, baseUrl: e.target.value })} />
              </Field>
              <Checkbox label={t('keyless')} checked={!!profile.keyless} onChange={(e) => updateProfile({ ...profile, keyless: e.target.checked })} />
              <Row align="center">
                <span className="note">{t('add')}</span>
                {PRESETS.map((p, i) => <Button key={i} compact onClick={() => addPreset(i)}>{p.label()}</Button>)}
              </Row>
              <Row align="center">
                <Button compact disabled={profiles.length < 2} onClick={removeProfile}>{t('deleteConnection')}</Button>
                <Button compact onClick={() => { forgetAllKeys(); setKeyText(''); updateProfile({ ...profile, saveKey: false }); setAnnounce(t('keysForgotten')); }}>{t('forgetKeys')}</Button>
              </Row>
              <Note>{t('keyNote')}</Note>
              {isLocal(profile.baseUrl) && <Note>{t('localNote', { setting: `OLLAMA_ORIGINS=${location.origin}` })}</Note>}
            </fieldset>
          )}
        </Stack>
      </Panel>
      <p className="sr-only" role="status" aria-live="polite">{announce}</p>

      <div className="ai-layout">
        <nav className="ai-side" aria-label={t('conversations')}>
          <Button variant="primary" icon="plus" onClick={newChat} disabled={busy}>{t('newChat')}</Button>
          <input type="search" aria-label={t('searchLabel')} placeholder={t('searchPlaceholder')} value={query} onChange={(e) => setQuery(e.target.value)} />
          <ul className="ai-convs">
            {shown.map((c) => (
              <li key={c.id} className={c.id === conv.id ? 'on' : ''}>
                {renaming === c.id ? (
                  <input aria-label={t('chatName')} autoFocus defaultValue={chatTitle(c)} onBlur={(e) => rename(c, e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') rename(c, e.currentTarget.value); if (e.key === 'Escape') setRenaming(null); }} />
                ) : (
                  <button type="button" className="ai-conv" aria-current={c.id === conv.id} onClick={() => openChat(c)}>{chatTitle(c)}</button>
                )}
                <IconButton icon="edit" label={t('rename', { name: chatTitle(c) })} className="ghost compact" onClick={() => setRenaming(c.id)} />
                <IconButton icon="trash" label={t('delete', { name: chatTitle(c) })} className="ghost compact" onClick={() => removeChat(c)} />
              </li>
            ))}
            {!shown.length && <li className="note">{convs.length ? t('noMatches') : t('noChats')}</li>}
          </ul>
          <div className="ai-io">
            <Button compact icon="download" disabled={!convs.length} onClick={() => downloadBlob(new Blob([exportJson(convs)], { type: 'application/json' }), `${t('allFile')}.json`)}>{t('exportAll')}</Button>
            <label className="btn compact">{t('import')}<input type="file" accept=".json,application/json" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) importFile(f); e.target.value = ''; }} /></label>
          </div>
        </nav>

        <section className="ai-main" aria-label={t('chat')}>
          <details className="ai-settings">
            <summary>{conv.system.trim() ? t('chatSettingsSystem') : t('chatSettings')}</summary>
            <Stack>
              <Field label={t('system')} htmlFor="ai-system"><textarea id="ai-system" value={conv.system} onChange={(e) => setConvField({ system: e.target.value })} placeholder={t('systemPlaceholder')} /></Field>
              <Row>
                <Field label={t('temperature')} htmlFor="ai-temp" hint={t('temperatureHint')}>
                  <OptionalNumberInput id="ai-temp" min={0} max={2} value={conv.params.temperature} onValue={(temperature) => setConvField({ params: { ...conv.params, temperature } })} />
                </Field>
                <Field label={t('maxTokens')} htmlFor="ai-max" hint={t('maxTokensHint')}>
                  <OptionalNumberInput id="ai-max" whole min={1} value={conv.params.maxTokens} onValue={(maxTokens) => setConvField({ params: { ...conv.params, maxTokens } })} />
                </Field>
              </Row>
              <Row align="center">
                <Button compact icon="download" disabled={!msgs.length} onClick={() => downloadBlob(new Blob([toMarkdown(conv)], { type: 'text/markdown' }), `${fileBase(conv)}.md`)}>{t('exportMarkdown')}</Button>
                <Button compact icon="download" disabled={!msgs.length} onClick={() => downloadBlob(new Blob([exportJson([conv])], { type: 'application/json' }), `${fileBase(conv)}.json`)}>{t('exportJson')}</Button>
              </Row>
            </Stack>
          </details>

          <ol className="ai-thread" aria-label={t('messages')}>
            {msgs.length === 0 && <li className="ai-empty note">{t('empty')}</li>}
            {msgs.map((m) => {
              const sibs = siblings(conv, m);
              const idx = sibs.findIndex((s) => s.id === m.id);
              const isLive = live?.id === m.id;
              const text = isLive ? live.text : m.text;
              const thinking = isLive ? live.thinking : m.thinking;
              return (
                <li key={m.id} className={`ai-msg ${m.role}`} data-testid={`msg-${m.role}`}>
                  <div className="ai-who">{m.role === 'user' ? t('you') : (m.model || t('assistant'))}</div>
                  {editing?.id === m.id ? (
                    <Stack>
                      <textarea aria-label={t('editMessage')} value={editing.text} autoFocus onChange={(e) => setEditing({ ...editing, text: e.target.value })}
                        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); saveEdit(); } if (e.key === 'Escape') { e.stopPropagation(); setEditing(null); } }} />
                      <Row align="center"><Button variant="primary" compact onClick={saveEdit}>{t('saveAndSend')}</Button><Button compact onClick={() => setEditing(null)}>{tu('cancel')}</Button></Row>
                    </Stack>
                  ) : (
                    <>
                      {m.attachments?.map((a) => a.kind === 'image'
                        ? <img key={a.name} className="ai-img" src={`data:${a.mime};base64,${a.data}`} alt={a.name} />
                        : <span key={a.name} className="chip static">{a.name}</span>)}
                      {thinking && <details className="ai-thinking"><summary>{t('reasoning')}</summary><p>{thinking}</p></details>}
                      {m.role === 'user' ? <p className="ai-user-text">{m.text}</p> : text ? <ChatMarkdown text={text} /> : isLive ? <Note>…</Note> : null}
                      {m.error && <p className="error">{faultText(m.error)}</p>}
                      {m.stop === 'stopped' && <Note>{t('stopped')}</Note>}
                      {m.stop === 'refusal' && <Note>{t('refused')}</Note>}
                      {(m.stop === 'max_tokens' || m.stop === 'length') && <Note>{t('cutOff')}</Note>}
                    </>
                  )}
                  {!isLive && editing?.id !== m.id && (
                    <div className="ai-tools">
                      {sibs.length > 1 && (
                        <span className="ai-branch">
                          <IconButton icon="chevronLeft" label={t('previousVersion')} className="ghost compact" disabled={idx === 0 || busy} onClick={() => showSibling(m, -1)} />
                          <span aria-label={t('versionOf', { number: idx + 1, total: sibs.length })}>{idx + 1}/{sibs.length}</span>
                          <IconButton icon="chevronRight" label={t('nextVersion')} className="ghost compact" disabled={idx === sibs.length - 1 || busy} onClick={() => showSibling(m, 1)} />
                        </span>
                      )}
                      {m.role === 'user' && <Button compact className="ghost" disabled={busy || adrift} onClick={() => setEditing({ id: m.id, text: m.text })}>{t('edit')}</Button>}
                      {m.role === 'assistant' && m.id === lastAssistant?.id && <Button compact className="ghost" disabled={busy || adrift} onClick={() => retry(m)}>{t('retry')}</Button>}
                      {m.role === 'assistant' && m.text && <CopyText text={m.text} />}
                      {m.usage && (m.usage.input !== undefined || m.usage.output !== undefined) && (
                        <span className="note ai-usage">{t('usage', { input: m.usage.input ?? '?', output: m.usage.output ?? '?' })}</span>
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
                {files.map((f, i) => <button key={i} type="button" className="chip" aria-label={tu('removeItem', { item: f.name })} onClick={() => setFiles(files.filter((_, j) => j !== i))}>{f.name} ×</button>)}
              </div>
            )}
            <ErrorText>{fileErr}</ErrorText>
            <label htmlFor="ai-input" className="sr-only">{t('message')}</label>
            <textarea id="ai-input" ref={composer} rows={3} value={input} placeholder={profile.keyless || keyText ? t('message') : t('needKey')}
              onChange={(e) => setInput(e.target.value)} onKeyDown={onComposerKey}
              onPaste={async (e) => {
                const imgs = [...e.clipboardData.files].filter((f) => IMAGE_TYPES.includes(f.type));
                if (imgs.length) { e.preventDefault(); setFiles([...files, ...(await Promise.all(imgs.map(fileToAttachment)))]); }
              }} />
            <Row align="center">
              <label className="btn compact">{t('attach')}<input type="file" multiple className="sr-only" onChange={async (e) => {
                const list = [...(e.target.files ?? [])];
                e.target.value = '';
                setFileErr('');
                const ok: Attachment[] = [];
                for (const f of list) { try { ok.push(await fileToAttachment(f)); } catch (err) { setFileErr((err as Error).message); } }
                setFiles((fs) => [...fs, ...ok]);
              }} /></label>
              <Fixed push>
                {busy ? <Button onClick={stop} icon="stop">{tu('stop')}</Button>
                  : <Button variant="primary" icon="send" disabled={adrift || (!input.trim() && !files.length)} onClick={send}>{t('send')}</Button>}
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
  return <Button compact className="ghost" onClick={() => navigator.clipboard?.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); })}>{done ? tu('copied') : tu('copy')}</Button>;
}
