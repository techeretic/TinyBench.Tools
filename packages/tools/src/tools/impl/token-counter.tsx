// Token Counter (TOOL-121): counts tokens in text or chat messages for several tokenizer families,
// exactly as their published tokenizers do. Shows how much of common context windows it fills, a
// cost from prices you enter yourself (none are built in), and the tokens themselves, colored.
// Tokenizer files (4–10 MB each) download once from this site (or the model hub in a build without models, #57); counting runs in a worker.
import { useEffect, useMemo, useRef, useState } from 'react';
import ModelPanel from '../../components/ModelPanel';
import { Button, Checkbox, Dropzone, ErrorText, Field, IconButton, Meter, Note, OptionalNumberInput, Row, Segmented, Stack, Stat, StatGrid } from '../../components/ds';
import { useModel } from '../../lib/ai-runtime';
import { modelFile } from '../../lib/ai-models';
import { FAMILIES, BadMessages, WINDOWS, cost, formatMoney, parseMessages, windowLabel, type Family, type Message, type Price } from '../../lib/token-count';
import type { Count, Reply, Request } from '../../lib/token-count.worker';
import { jsonErrorAt, jsonErrorText } from '../../lib/json-error';
import { fixed } from '../../lib/bytes';
import { countWords } from '../../lib/words';
import { MARKS, tu } from '../../components/ui';
import { decimalSign, messages, number } from '../../i18n';
import en from '../../i18n/en/token-counter';

const t = messages('token-counter', en);

type Mode = 'text' | 'chat';
const LIMIT = 5000; // tokens shown colored
const PRICES = 'tb:token-counter:prices';
const LIST = '"messages"';
const sampleChat = () => JSON.stringify([
  { role: 'system', content: t('exampleSystem') },
  { role: 'user', content: t('exampleUser') },
], null, 2);

function messagesError(e: unknown, text: string): string {
  if (!(e instanceof BadMessages)) return (e as Error).message;
  if (e.key === 'notJson') { const at = jsonErrorAt(text); return t('notJson', { reason: at ? jsonErrorText(at) : '…' }); }
  if (e.key === 'notList') return t('notList', { list: LIST });
  return e.key === 'noRole' ? t('noRole', { number: e.number, field: '"role"' }) : t('badContent', { number: e.number });
}

function loadPrices(): Price[] {
  try {
    const v = JSON.parse(localStorage.getItem(PRICES) ?? '[]') as Price[];
    if (Array.isArray(v) && v.length) return v.map((p) => ({ label: String(p.label ?? ''), perMillion: Number(p.perMillion) || 0 }));
  } catch { /* none saved */ }
  return [{ label: '', perMillion: 0 }];
}

export default function TokenCounter() {
  // One model state per family: hooks in a fixed order, as the list never changes.
  const models = FAMILIES.map((f) => useModel(f.id)); // eslint-disable-line react-hooks/rules-of-hooks
  const [shown, setShown] = useState<Family['id']>(FAMILIES[0].id);
  const [mode, setMode] = useState<Mode>('text');
  const [text, setText] = useState('');
  const [counts, setCounts] = useState<Count[]>([]);
  const [chunks, setChunks] = useState<{ text: string; ids: number[] }[]>([]);
  const [cut, setCut] = useState(0);
  const [showTokens, setShowTokens] = useState(false);
  const [showIds, setShowIds] = useState(false);
  const [prices, setPrices] = useState<Price[]>(loadPrices);
  const [error, setError] = useState('');
  const [countError, setCountError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loadedIds, setLoadedIds] = useState<string[]>([]);
  const worker = useRef<Worker | null>(null);
  const seq = useRef(0);
  const sent = useRef(new Set<string>());

  useEffect(() => {
    const w = new Worker(new URL('../../lib/token-count.worker.ts', import.meta.url), { type: 'module' });
    worker.current = w;
    w.onmessage = (e: MessageEvent<Reply>) => {
      const r = e.data;
      if (r.type === 'loaded') setLoadedIds((l) => (l.includes(r.id) ? l : [...l, r.id]));
      else if (r.type === 'counted') { if (r.seq === seq.current) { setCounts(r.counts); setChunks(r.pieces); setCut(r.shown); setCountError(''); setBusy(false); } }
      else if (r.id) { setError(r.message); sent.current.delete(r.id); }
      else if (r.seq === seq.current) { setCountError(r.message); setCounts([]); setBusy(false); }
    };
    return () => w.terminate();
  }, []);

  // Send each downloaded tokenizer to the worker once.
  const readyKey = models.map((m) => m.status).join();
  useEffect(() => {
    FAMILIES.forEach((f, i) => {
      const m = models[i];
      if (m.status !== 'ready' || sent.current.has(f.id) || !worker.current) return;
      sent.current.add(f.id);
      (async () => {
        try {
          const tokenizer = await (await modelFile(m.spec, 'tokenizer.json')).text();
          const config = m.spec.files.some((x) => x.path === 'tokenizer_config.json') ? await (await modelFile(m.spec, 'tokenizer_config.json')).text() : undefined;
          worker.current?.postMessage({ type: 'load', id: f.id, tokenizer, config } satisfies Request);
        } catch (e) { sent.current.delete(f.id); setError(t('readFailed', { reason: (e as Error).message })); }
      })();
    });
  }, [readyKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // What to count: the text, or the messages parsed from it.
  const input = useMemo((): { text?: string; messages?: Message[]; note?: string; error?: string } => {
    if (mode === 'text') return { text };
    if (!text.trim()) return { messages: [] };
    try {
      const { messages, skipped } = parseMessages(text);
      return { messages, note: skipped ? t('skipped', { n: skipped }) : undefined };
    } catch (e) { return { error: messagesError(e, text) }; }
  }, [text, mode]);

  useEffect(() => {
    if (!worker.current || !loadedIds.length || input.error) return;
    setBusy(true);
    const timer = setTimeout(() => {
      const s = ++seq.current;
      worker.current?.postMessage({ type: 'count', seq: s, text: input.text, messages: input.messages, show: shown, limit: showTokens ? LIMIT : 0 } satisfies Request);
    }, 200);
    return () => clearTimeout(timer);
  }, [input, loadedIds, shown, showTokens]);

  useEffect(() => { try { localStorage.setItem(PRICES, JSON.stringify(prices)); } catch { /* private mode */ } }, [prices]);

  const shownIndex = FAMILIES.findIndex((f) => f.id === shown);
  const model = models[shownIndex];
  const current = counts.find((c) => c.id === shown);
  const tokens = current?.tokens ?? 0;
  const chars = mode === 'text' ? [...text].length : (input.messages ?? []).reduce((n, m) => n + [...m.content].length, 0);
  const words = countWords(mode === 'text' ? text : (input.messages ?? []).map((m) => m.content).join(' '));

  const openFile = async (files: File[]) => {
    const f = files[0];
    if (!f) return;
    setError('');
    if (f.size > 20_000_000) { setError(t('tooBig', { name: f.name })); return; }
    const content = await f.text();
    setText(content);
    if (/\.jsonl?$/i.test(f.name)) { try { parseMessages(content); setMode('chat'); } catch { /* plain JSON text */ } }
  };

  const setPrice = (i: number, p: Partial<Price>) => setPrices((l) => l.map((x, k) => (k === i ? { ...x, ...p } : x)));

  return (
    <Stack>
      <Row align="end">
        <Field label={t('tokenizer')} htmlFor="tc-family">
          <select id="tc-family" value={shown} onChange={(e) => setShown(e.target.value as Family['id'])}>
            {FAMILIES.map((f, i) => <option key={f.id} value={f.id}>{models[i].status === 'ready' ? t(f.id) : t('notDownloaded', { name: t(f.id) })}</option>)}
          </select>
        </Field>
        <Segmented<Mode> label={t('count')} value={mode} onChange={setMode} options={[{ value: 'text', label: t('text') }, { value: 'chat', label: t('chat') }]} />
      </Row>
      <ModelPanel model={model} />

      <Dropzone accept="text/*,.md,.json,.jsonl,.csv,.log,.py,.js,.ts,.tsx,.html,.css,.xml,.yaml,.yml" multiple={false} onFiles={openFile}>
        {t.rich('drop', MARKS)}
      </Dropzone>
      <Field label={mode === 'text' ? t('textLabel') : t('chatLabel')} htmlFor="tc-text"
        hint={mode === 'chat' ? t('chatHint', { shape: '{ "role", "content" }', list: LIST }) : undefined}>
        <textarea id="tc-text" rows={10} value={text} onChange={(e) => setText(e.target.value)} spellCheck={false}
          placeholder={mode === 'text' ? t('textPlaceholder') : sampleChat()} />
      </Field>
      {mode === 'chat' && !text.trim() && <Row><Button compact onClick={() => setText(sampleChat())}>{t('example')}</Button></Row>}
      {input.error && <ErrorText>{input.error}</ErrorText>}
      {error && <ErrorText>{error}</ErrorText>}
      {countError && !input.error && <ErrorText>{countError}</ErrorText>}

      {model.status === 'ready' && current && !input.error && (
        <>
          <StatGrid>
            <Stat value={<bdi data-testid="tc-tokens">{number(tokens)}</bdi>} label={current.estimated ? t('tokensEstimated') : t('tokens')} />
            <Stat value={number(chars)} label={t('characters')} />
            <Stat value={number(words)} label={t('words')} />
            <Stat value={tokens ? fixed(chars / tokens, 2) : '–'} label={t('perToken')} />
          </StatGrid>
          {busy && <Note className="muted small">{t('counting')}</Note>}
          {mode === 'chat' && (
            <Note className="muted small">
              {current.estimated
                ? t('estimated')
                : t('exact')}
              {input.note ? ` ${input.note}` : ''}
            </Note>
          )}

          <section aria-labelledby="tc-ctx-h" className="stack">
            <h3 id="tc-ctx-h" className="tc-h">{t('window')}</h3>
            <ul className="tc-windows">
              {WINDOWS.map((w) => {
                const f = tokens / w;
                return (
                  <li key={w}>
                    <span className="tc-wl">{windowLabel(w)}</span>
                    <Meter value={f} label={t('windowOf', { size: windowLabel(w) })} color={f > 1 ? 'var(--color-danger)' : undefined} />
                    <span className="tc-wv">{f > 1 ? t('over', { tokens: tokens - w }) : tu('percent', { n: fixed(f * 100, f < 0.1 ? 1 : 0) })}</span>
                  </li>
                );
              })}
            </ul>
          </section>

          {counts.length > 1 && (
            <section aria-labelledby="tc-cmp-h" className="stack">
              <h3 id="tc-cmp-h" className="tc-h">{t('all')}</h3>
              <table className="list" data-testid="tc-compare">
                <thead><tr><th scope="col">{t('tokenizer')}</th><th scope="col">{t('tokensHeading')}</th></tr></thead>
                <tbody>
                  {FAMILIES.filter((f) => counts.some((c) => c.id === f.id)).map((f) => {
                    const c = counts.find((x) => x.id === f.id)!;
                    return <tr key={f.id}><td>{t(f.id)}</td><td className="mono">{c.estimated ? t('estimatedCount', { tokens: c.tokens }) : number(c.tokens)}</td></tr>;
                  })}
                </tbody>
              </table>
            </section>
          )}

          <section aria-labelledby="tc-cost-h" className="stack">
            <h3 id="tc-cost-h" className="tc-h">{t('cost')}</h3>
            <Note className="muted small">{t('costNote')}</Note>
            <table className="list tc-prices">
              <thead><tr><th scope="col">{t('priceName')}</th><th scope="col">{t('price')}</th><th scope="col">{t('cost')}</th><th scope="col" aria-label={tu('remove')} /></tr></thead>
              <tbody>
                {prices.map((p, i) => (
                  <tr key={i}>
                    <td><input aria-label={t('nameRow', { row: i + 1 })} value={p.label} placeholder={t('namePlaceholder')} onChange={(e) => setPrice(i, { label: e.target.value })} /></td>
                    <td><OptionalNumberInput aria-label={t('priceRow', { row: i + 1 })} min={0} value={p.perMillion || undefined} placeholder={fixed(0, 2)} onValue={(v) => setPrice(i, { perMillion: v ?? 0 })} /></td>
                    <td className="mono" data-testid="tc-cost">{p.perMillion ? formatMoney(cost(tokens, p.perMillion)).replace('.', decimalSign()) : '–'}</td>
                    <td><IconButton icon="trash" label={t('removeRow', { row: i + 1 })} onClick={() => setPrices((l) => (l.length > 1 ? l.filter((_, k) => k !== i) : [{ label: '', perMillion: 0 }]))} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Row><Button icon="plus" onClick={() => setPrices((l) => [...l, { label: '', perMillion: 0 }])}>{t('addPrice')}</Button></Row>
          </section>

          <section aria-labelledby="tc-tok-h" className="stack">
            <h3 id="tc-tok-h" className="tc-h">{t('tokensHeading')}</h3>
            <Row>
              <Checkbox label={t('showTokens')} checked={showTokens} onChange={(e) => setShowTokens(e.target.checked)} />
              {showTokens && <Checkbox label={t('showIds')} checked={showIds} onChange={(e) => setShowIds(e.target.checked)} />}
            </Row>
            {showTokens && (
              <>
                <div className="tc-tokens" data-testid="tc-pieces">
                  {chunks.map((c, i) => (
                    <span key={i} className={`tc-t tc-c${i % 5}`} title={t('piece', { n: c.ids.length, ids: c.ids.join(', ') })}>
                      {showIds ? c.ids.join(' ') + ' ' : c.text.replace(/\n/g, '↵\n').replace(/\t/g, '→')}
                    </span>
                  ))}
                </div>
                {cut < tokens && !current.estimated && <Note className="muted small">{t('first', { n: cut })}</Note>}
              </>
            )}
          </section>
        </>
      )}
      <Note className="muted small">{t('privacy')}</Note>
    </Stack>
  );
}
