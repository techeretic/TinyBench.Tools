// Token Counter (TOOL-121): counts tokens in text or chat messages for several tokenizer families,
// exactly as their published tokenizers do. Shows how much of common context windows it fills, a
// cost from prices you enter yourself (none are built in), and the tokens themselves, colored.
// Tokenizer files (4–10 MB each) download once from this site (or the model hub in a build without models, #57); counting runs in a worker.
import { useEffect, useMemo, useRef, useState } from 'react';
import ModelPanel from '../../components/ModelPanel';
import { Button, Checkbox, Dropzone, ErrorText, Field, IconButton, Meter, Note, OptionalNumberInput, Row, Segmented, Stack, Stat, StatGrid } from '../../components/ds';
import { useModel } from '../../lib/ai-runtime';
import { modelFile } from '../../lib/ai-models';
import { FAMILIES, WINDOWS, cost, formatMoney, parseMessages, windowLabel, type Message, type Price } from '../../lib/token-count';
import type { Count, Reply, Request } from '../../lib/token-count.worker';
import { number } from '../../i18n';

type Mode = 'text' | 'chat';
const LIMIT = 5000; // tokens shown colored
const PRICES = 'tb:token-counter:prices';
const SAMPLE_CHAT = JSON.stringify([
  { role: 'system', content: 'You are a helpful assistant.' },
  { role: 'user', content: 'How many tokens is this conversation?' },
], null, 2);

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
  const [shown, setShown] = useState(FAMILIES[0].id);
  const [mode, setMode] = useState<Mode>('text');
  const [text, setText] = useState('');
  const [counts, setCounts] = useState<Count[]>([]);
  const [chunks, setChunks] = useState<{ text: string; ids: number[] }[]>([]);
  const [cut, setCut] = useState(0);
  const [showTokens, setShowTokens] = useState(false);
  const [showIds, setShowIds] = useState(false);
  const [prices, setPrices] = useState<Price[]>(loadPrices);
  const [error, setError] = useState('');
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
      else if (r.type === 'counted') { if (r.seq === seq.current) { setCounts(r.counts); setChunks(r.pieces); setCut(r.shown); setBusy(false); } }
      else { setError(r.message); setBusy(false); if (r.id) sent.current.delete(r.id); }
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
        } catch (e) { sent.current.delete(f.id); setError(`Couldn’t read the tokenizer: ${(e as Error).message}`); }
      })();
    });
  }, [readyKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // What to count: the text, or the messages parsed from it.
  const input = useMemo((): { text?: string; messages?: Message[]; note?: string; error?: string } => {
    if (mode === 'text') return { text };
    if (!text.trim()) return { messages: [] };
    try {
      const { messages, skipped } = parseMessages(text);
      return { messages, note: skipped ? `${skipped} non-text ${skipped === 1 ? 'part was' : 'parts were'} skipped (images and files are counted differently by each service).` : undefined };
    } catch (e) { return { error: (e as Error).message }; }
  }, [text, mode]);

  useEffect(() => {
    if (!worker.current || !loadedIds.length || input.error) return;
    setBusy(true);
    const t = setTimeout(() => {
      const s = ++seq.current;
      worker.current?.postMessage({ type: 'count', seq: s, text: input.text, messages: input.messages, show: shown, limit: showTokens ? LIMIT : 0 } satisfies Request);
    }, 200);
    return () => clearTimeout(t);
  }, [input, loadedIds, shown, showTokens]);

  useEffect(() => { try { localStorage.setItem(PRICES, JSON.stringify(prices)); } catch { /* private mode */ } }, [prices]);

  const shownIndex = FAMILIES.findIndex((f) => f.id === shown);
  const model = models[shownIndex];
  const current = counts.find((c) => c.id === shown);
  const tokens = current?.tokens ?? 0;
  const chars = mode === 'text' ? [...text].length : (input.messages ?? []).reduce((n, m) => n + [...m.content].length, 0);
  const words = (mode === 'text' ? text : (input.messages ?? []).map((m) => m.content).join(' ')).split(/\s+/).filter(Boolean).length;

  const openFile = async (files: File[]) => {
    const f = files[0];
    if (!f) return;
    setError('');
    if (f.size > 20_000_000) { setError(`${f.name} is over 20 MB. Paste a part of it instead.`); return; }
    const t = await f.text();
    setText(t);
    if (/\.jsonl?$/i.test(f.name)) { try { parseMessages(t); setMode('chat'); } catch { /* plain JSON text */ } }
  };

  const setPrice = (i: number, p: Partial<Price>) => setPrices((l) => l.map((x, k) => (k === i ? { ...x, ...p } : x)));

  return (
    <Stack>
      <Row align="end">
        <Field label="Tokenizer" htmlFor="tc-family">
          <select id="tc-family" value={shown} onChange={(e) => setShown(e.target.value)}>
            {FAMILIES.map((f, i) => <option key={f.id} value={f.id}>{f.label}{models[i].status === 'ready' ? '' : ' (not downloaded)'}</option>)}
          </select>
        </Field>
        <Segmented<Mode> label="Count" value={mode} onChange={setMode} options={[{ value: 'text', label: 'Text' }, { value: 'chat', label: 'Chat messages (JSON)' }]} />
      </Row>
      <ModelPanel model={model} />

      <Dropzone accept="text/*,.md,.json,.jsonl,.csv,.log,.py,.js,.ts,.tsx,.html,.css,.xml,.yaml,.yml" multiple={false} onFiles={openFile}>
        Drop a text file, or <u>browse</u>
      </Dropzone>
      <Field label={mode === 'text' ? 'Text or prompt' : 'Messages as JSON'} htmlFor="tc-text"
        hint={mode === 'chat' ? <>An array of {'{ "role", "content" }'} objects, or an object with a &quot;messages&quot; array.</> : undefined}>
        <textarea id="tc-text" rows={10} value={text} onChange={(e) => setText(e.target.value)} spellCheck={false}
          placeholder={mode === 'text' ? 'Paste a prompt, a document, code…' : SAMPLE_CHAT} />
      </Field>
      {mode === 'chat' && !text.trim() && <Row><Button compact onClick={() => setText(SAMPLE_CHAT)}>Use an example</Button></Row>}
      {input.error && <ErrorText>{input.error}</ErrorText>}
      {error && <ErrorText>{error}</ErrorText>}

      {model.status === 'ready' && current && (
        <>
          <StatGrid>
            <Stat value={<span data-testid="tc-tokens">{number(tokens)}</span>} label={current.estimated ? 'tokens (estimated)' : 'tokens'} />
            <Stat value={number(chars)} label="characters" />
            <Stat value={number(words)} label="words" />
            <Stat value={tokens ? (chars / tokens).toFixed(2) : '–'} label="characters per token" />
          </StatGrid>
          {busy && <Note className="muted small">Counting…</Note>}
          {mode === 'chat' && (
            <Note className="muted small">
              {current.estimated
                ? 'Message wrappers are estimated (3 tokens per message and 3 for the reply): these models’ chat format isn’t published.'
                : 'Counted exactly as the model’s published chat template wraps the messages, including the start of the reply.'}
              {input.note ? ` ${input.note}` : ''}
            </Note>
          )}

          <section aria-labelledby="tc-ctx-h" className="stack">
            <h3 id="tc-ctx-h" className="tc-h">Context window</h3>
            <ul className="tc-windows">
              {WINDOWS.map((w) => {
                const f = tokens / w;
                return (
                  <li key={w}>
                    <span className="tc-wl">{windowLabel(w)}</span>
                    <Meter value={f} label={`${windowLabel(w)} context window`} color={f > 1 ? 'var(--color-danger)' : undefined} />
                    <span className="tc-wv">{f > 1 ? `over by ${number(tokens - w)}` : `${(f * 100).toFixed(f < 0.1 ? 1 : 0)}%`}</span>
                  </li>
                );
              })}
            </ul>
          </section>

          {counts.length > 1 && (
            <section aria-labelledby="tc-cmp-h" className="stack">
              <h3 id="tc-cmp-h" className="tc-h">All downloaded tokenizers</h3>
              <table className="list" data-testid="tc-compare">
                <thead><tr><th scope="col">Tokenizer</th><th scope="col">Tokens</th></tr></thead>
                <tbody>
                  {FAMILIES.filter((f) => counts.some((c) => c.id === f.id)).map((f) => {
                    const c = counts.find((x) => x.id === f.id)!;
                    return <tr key={f.id}><td>{f.label}</td><td className="mono">{number(c.tokens)}{c.estimated ? ' (est.)' : ''}</td></tr>;
                  })}
                </tbody>
              </table>
            </section>
          )}

          <section aria-labelledby="tc-cost-h" className="stack">
            <h3 id="tc-cost-h" className="tc-h">Cost</h3>
            <Note className="muted small">Enter prices per million input tokens from your provider’s current price list. None are built in, and they are saved on this device only.</Note>
            <table className="list tc-prices">
              <thead><tr><th scope="col">Model or plan</th><th scope="col">Price per 1M tokens</th><th scope="col">Cost</th><th scope="col" aria-label="Remove" /></tr></thead>
              <tbody>
                {prices.map((p, i) => (
                  <tr key={i}>
                    <td><input aria-label={`Name ${i + 1}`} value={p.label} placeholder="e.g. my model" onChange={(e) => setPrice(i, { label: e.target.value })} /></td>
                    <td><OptionalNumberInput aria-label={`Price per million tokens ${i + 1}`} min={0} value={p.perMillion || undefined} placeholder="0.00" onValue={(v) => setPrice(i, { perMillion: v ?? 0 })} /></td>
                    <td className="mono" data-testid="tc-cost">{p.perMillion ? formatMoney(cost(tokens, p.perMillion)) : '–'}</td>
                    <td><IconButton icon="trash" label={`Remove row ${i + 1}`} onClick={() => setPrices((l) => (l.length > 1 ? l.filter((_, k) => k !== i) : [{ label: '', perMillion: 0 }]))} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Row><Button icon="plus" onClick={() => setPrices((l) => [...l, { label: '', perMillion: 0 }])}>Add a price</Button></Row>
          </section>

          <section aria-labelledby="tc-tok-h" className="stack">
            <h3 id="tc-tok-h" className="tc-h">Tokens</h3>
            <Row>
              <Checkbox label="Show tokens" checked={showTokens} onChange={(e) => setShowTokens(e.target.checked)} />
              {showTokens && <Checkbox label="Show token ids" checked={showIds} onChange={(e) => setShowIds(e.target.checked)} />}
            </Row>
            {showTokens && (
              <>
                <div className="tc-tokens" data-testid="tc-pieces">
                  {chunks.map((c, i) => (
                    <span key={i} className={`tc-t tc-c${i % 5}`} title={`${c.ids.length > 1 ? `${c.ids.length} tokens` : 'token'} ${c.ids.join(', ')}`}>
                      {showIds ? c.ids.join(' ') + ' ' : c.text.replace(/\n/g, '↵\n').replace(/\t/g, '→')}
                    </span>
                  ))}
                </div>
                {cut < tokens && !current.estimated && <Note className="muted small">Showing the first {number(cut)} tokens.</Note>}
              </>
            )}
          </section>
        </>
      )}
      <Note className="muted small">Your text never leaves this device. Counts are exact for each published tokenizer; services may add a few tokens of their own (for tools, images or system instructions).</Note>
    </Stack>
  );
}
