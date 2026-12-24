// The language-model engine picker shared by the AI text tools (TOOL-112, TOOL-113): a model on
// this device (downloaded once, shared between tools) or the user's own provider from AI Chat.
// The choices are remembered across tools.
import { useEffect, useRef, useState } from 'react';
import ModelPanel from './ModelPanel';
import Icon from './Icon';
import ProviderWarning from './ProviderWarning';
import { Field, Fixed, Note, Row, Segmented } from './ds';
import { checkModel, deviceInfo, useModel, type ModelState } from '../lib/ai-runtime';
import { isModelSaved, modelSpec } from '../lib/ai-models';
import { explainError, getKey, keyFor, loadProfiles, streamChat, uid, type Profile } from '../lib/ai-chat';
import { chatPrompt } from '../lib/llm';
import { LocalModel } from '../lib/local-llm';
import { toolsConfig } from '../config';
import { fixed } from '../lib/bytes';
import { MARKS } from './ui';
import { messages } from '../i18n';
import en from '../i18n/en/llm';

const t = messages('llm', en);
const chatLink = (c: string) => <a href={toolsConfig().href({ tool: 'ai-chat' })}>{c}</a>;

export const LOCAL = { small: 'ask-small-v1', better: 'ask-better-v1' } as const;
export type Local = keyof typeof LOCAL;
export type Engine = 'local' | 'provider';

const KEY = 'tb:llm:choice';
const saved = (): { engine?: Engine; local?: Local; profile?: string } => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}'); } catch { return {}; } };

export interface GenerateArgs { system: string; user: string; maxTokens: number; onText: (t: string) => void; temperature?: number }
/** `by` is the provider's name and model, when it wasn't this device. */
export interface Generated { text: string; info: string; by?: string; cancelled: boolean }

export interface Llm {
  engine: Engine;
  setEngine: (e: Engine) => void;
  local: Local;
  setLocal: (l: Local) => void;
  model: ModelState;
  profiles: Profile[];
  profile?: Profile;
  setProfileId: (id: string) => void;
  /** Ready to generate with the chosen engine. */
  ready: boolean;
  /** The provider's host, for the network note. */
  host: string;
  generate: (a: GenerateArgs) => Promise<Generated>;
  stop: () => void;
}

export function useLlm(initial: Engine = 'local'): Llm {
  const s0 = useRef(saved()).current;
  const [engine, setEngineS] = useState<Engine>(s0.engine ?? initial);
  const [local, setLocalS] = useState<Local>(s0.local ?? 'small');
  const model = useModel(LOCAL[local]);
  const [profiles] = useState<Profile[]>(() => loadProfiles());
  const [profileId, setProfileIdS] = useState(() => (s0.profile && profiles.some((p) => p.id === s0.profile) ? s0.profile : profiles[0]?.id ?? ''));
  const profile = profiles.find((p) => p.id === profileId);
  const lm = useRef<LocalModel | null>(null);
  const abort = useRef<AbortController | null>(null);
  const stopped = useRef(false);
  useEffect(() => () => lm.current?.close(), []);
  // Unless the user chose, use the better model where this device can run it: the small one is
  // much rougher at following writing instructions.
  useEffect(() => {
    if (s0.local) return;
    let live = true;
    // (Not if the small one is already downloaded and the better one isn't: no surprise 1.2 GB.)
    (async () => {
      const better = modelSpec(LOCAL.better)!, small = modelSpec(LOCAL.small)!;
      if (!checkModel(better, await deviceInfo()).ok) return;
      if ((await isModelSaved(small)) && !(await isModelSaved(better))) return;
      if (live) setLocalS('better');
    })().catch(() => {});
    return () => { live = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const remember = (patch: object) => { try { localStorage.setItem(KEY, JSON.stringify({ ...saved(), ...patch })); } catch { /* private mode */ } };
  const setEngine = (e: Engine) => { setEngineS(e); remember({ engine: e }); };
  const setLocal = (l: Local) => { setLocalS(l); remember({ local: l }); };
  const setProfileId = (id: string) => { setProfileIdS(id); remember({ profile: id }); };

  const key = profile ? keyFor(profile) : '';
  const ready = engine === 'local' ? model.status === 'ready' : !!profile && (profile.keyless || !!key);
  const host = (() => { try { return profile ? new URL(profile.baseUrl).host : ''; } catch { return profile?.baseUrl ?? ''; } })();

  const generate = async ({ system, user, maxTokens, onText, temperature = 0.3 }: GenerateArgs): Promise<Generated> => {
    stopped.current = false;
    if (engine === 'local') {
      if (lm.current?.id !== model.spec.id) {
        lm.current?.close(); lm.current = null;
        lm.current = await LocalModel.open(model);
      }
      if (stopped.current) return { text: '', info: '', cancelled: true }; // Stop, while the model was starting
      const r = await lm.current.run(chatPrompt(system, user), onText, maxTokens);
      return { text: r.text, info: t('doneHere', { n: r.tokens, seconds: fixed(r.seconds, 1) }), cancelled: !!r.cancelled || stopped.current };
    }
    if (!profile) throw new Error(t('chooseFirst'));
    abort.current = new AbortController();
    let text = '';
    try {
      await streamChat({
        profile, key: keyFor(profile), model: profile.model, system, params: { maxTokens, temperature },
        messages: [{ id: uid(), parent: null, role: 'user', text: user, at: Date.now() }],
        signal: abort.current.signal, onText: (d) => { text += d; onText(text); },
      });
    } catch (e) {
      // The browser's own words for a server that can't be reached say little, in the browser's language.
      if ((e as Error).name !== 'AbortError') throw (e as { status?: number }).status ? e : new Error(explainError(e, profile).slice(0, 2).join(' '));
    }
    const by = profile.name + (profile.model ? ` (${profile.model})` : '');
    return { text, info: t('doneBy', { provider: by }), by, cancelled: stopped.current };
  };
  const stop = () => { stopped.current = true; lm.current?.cancel(); abort.current?.abort(); };

  return { engine, setEngine, local, setLocal, model, profiles, profile, setProfileId, ready, host, generate, stop };
}

/** For the file box: undefined (the usual "Nothing is uploaded") unless the text can go to a provider. */
export const dropNote = (provider: boolean) => (provider ? t('dropProvider') : undefined);

/** The model or provider settings for the chosen engine. `sends` says what goes to a provider. */
export function LlmSettings({ llm, sends, id = 'llm' }: { llm: Llm; sends: string; id?: string }) {
  if (llm.engine === 'local') {
    return (
      <>
        <Segmented<Local> label={t('model')} value={llm.local} onChange={llm.setLocal} options={[{ value: 'small', label: t('small') }, { value: 'better', label: t('better') }]} />
        <Note>{llm.local === 'small'
          ? t('smallNote')
          : t('betterNote')}</Note>
        <ModelPanel model={llm.model} />
      </>
    );
  }
  if (!llm.profiles.length) return <Note>{t.rich('setUp', { link: chatLink })}</Note>;
  return (
    <>
      <Row>
        <Fixed width={300}>
          <Field label={t('provider')} htmlFor={`${id}-profile`}>
            <select id={`${id}-profile`} value={llm.profile?.id ?? ''} onChange={(e) => llm.setProfileId(e.target.value)}>
              {llm.profiles.map((p) => <option key={p.id} value={p.id}>{p.name}{p.model ? ` · ${p.model}` : ''}</option>)}
            </select>
          </Field>
        </Fixed>
      </Row>
      <p className="net-note" data-testid="network-note">
        <Icon name="network" size={15} />
        <span>{t.rich('sends', MARKS, { what: sends, host: llm.host })}</span>
      </p>
      {llm.profile && <ProviderWarning baseUrl={llm.profile.baseUrl} />}
      {llm.profile && !llm.profile.keyless && !getKey(llm.profile.id) && <Note>{t.rich('addKey', { link: chatLink })}</Note>}
    </>
  );
}
