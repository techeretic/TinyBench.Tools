// Image Flows (#44–#49): chain image steps into a recipe, run it on many photos, save and share it.
// Recipes and checks: lib/flow.ts. Running: lib/flow-run.ts. Design: docs/flows.md.
import { useEffect, useMemo, useRef, useState } from 'react';
import SortableList from '../../components/SortableList';
import { downloadBlob, Dropzone, formatBytes, MARKS, tu } from '../../components/ui';
import { Button, ColorInput, ErrorText, Field, Note, NumberInput, Panel, Row, Slider, Stack } from '../../components/ds';
import {
  DEFAULT_PATTERN, FORMATS, MAX_SIDE, MAX_STEPS, PLACES, STEP_KINDS, decodeShare, deleteRecipe, detailsSummary,
  encodeShare, fits, loadSaved, makeStep, openRecipe, parseRecipe, recipeJson, saveRecipe, starters, stepAbout, stepName, type Recipe, type Step, type StepKind,
} from '../../lib/flow';
import { runBatch, zipResults, type ItemState } from '../../lib/flow-run';
import { fileSlug, tf } from '../../lib/flow-words';
import { uniqueNames } from '../../lib/watermark';
import { messages } from '../../i18n';
import en from '../../i18n/en/image-flows';

const t = messages('image-flows', en);

const store = () => { try { return window.localStorage; } catch { return null; } };
const copy = (r: Recipe): Recipe => parseRecipe(recipeJson(r));

function StepOptions({ step, onChange }: { step: Step; onChange: (s: Step) => void }) {
  const id = (k: string) => `${step.id}-${k}`;
  const set = (patch: Record<string, unknown>) => onChange({ ...step, options: { ...step.options, ...patch } } as Step);
  switch (step.kind) {
    case 'resize': return (
      <Row>
        <Field label={t('maxWidth')} htmlFor={id('w')}><NumberInput id={id('w')} min={0} max={MAX_SIDE} whole value={step.options.w} onValue={(w) => set({ w })} /></Field>
        <Field label={t('maxHeight')} htmlFor={id('h')}><NumberInput id={id('h')} min={0} max={MAX_SIDE} whole value={step.options.h} onValue={(h) => set({ h })} /></Field>
      </Row>
    );
    case 'convert': return (
      <Field label={tu('format')} htmlFor={id('f')}>
        <select id={id('f')} value={step.options.format} onChange={(e) => set({ format: e.target.value })}>
          {FORMATS.map((f) => <option key={f.value} value={f.value}>{f.name}</option>)}
        </select>
      </Field>
    );
    case 'compress': return <Slider id={id('q')} label={t('quality')} unit="%" min={10} max={100} step={5} value={step.options.quality} onValue={(v) => set({ quality: v })} />;
    case 'watermark': return (
      <Stack>
        <Field label={t('text')} htmlFor={id('t')}><input id={id('t')} value={step.options.text} maxLength={200} onChange={(e) => set({ text: e.target.value })} /></Field>
        {!step.options.text.trim() && <Note>{tf('noText')}</Note>}
        <Row>
          <Field label={t('position')} htmlFor={id('p')}>
            <select id={id('p')} value={step.options.place} onChange={(e) => set({ place: e.target.value })}>
              {PLACES.map((p) => <option key={p} value={p}>{t(p)}</option>)}
            </select>
          </Field>
          <ColorInput label={t('color')} value={step.options.color} onValue={(v) => set({ color: v })} />
        </Row>
        <Row>
          <Slider id={id('s')} label={t('size')} unit="%" min={1} max={20} step={1} value={step.options.size} onValue={(v) => set({ size: v })} />
          <Slider id={id('o')} label={t('opacity')} unit="%" min={5} max={100} step={5} value={step.options.opacity} onValue={(v) => set({ opacity: v })} />
        </Row>
      </Stack>
    );
    case 'strip': return (
      <Field label={t('remove')} htmlFor={id('w')}>
        <select id={id('w')} value={step.options.what} onChange={(e) => set({ what: e.target.value })}>
          <option value="all">{t('removeAll')}</option>
          <option value="location">{t('removeLocation')}</option>
        </select>
      </Field>
    );
  }
}

interface Item { file: File; s: ItemState }

export default function ImageFlows() {
  const ready = useMemo(starters, []);
  const [recipe, setRecipe] = useState<Recipe>(() => ready[0]);
  const [saved, setSaved] = useState<Recipe[]>([]);
  const [adding, setAdding] = useState<StepKind>('resize');
  const [items, setItems] = useState<Item[]>([]);
  const [running, setRunning] = useState(false);
  const [say, setSay] = useState('');
  const [error, setError] = useState('');
  const abort = useRef<AbortController | null>(null);
  const importer = useRef<HTMLInputElement>(null);

  // Saved recipes, and a recipe from a share link (#r=… after the address).
  useEffect(() => {
    setSaved(loadSaved(store()));
    const fromLink = () => {
      try {
        const shared = decodeShare(location.hash);
        if (shared) { load(shared); setSay(t('loadedShared', { name: shared.name })); }
      } catch (e) { setError((e as Error).message); }
    };
    fromLink();
    addEventListener('hashchange', fromLink); // another share link opened on this page
    return () => removeEventListener('hashchange', fromLink);
  }, []);

  const edit = (r: Partial<Recipe>) => { setRecipe((cur) => ({ ...cur, ...r })); setItems((cur) => cur.map((i) => ({ ...i, s: { state: 'waiting' } }))); };
  /** Another recipe (a link, a file): what an earlier one made, or is still making, must not be offered as its result. */
  const load = (r: Recipe) => { abort.current?.abort(); abort.current = null; setRunning(false); edit(r); setError(''); };
  const label = (s: Step) => stepName(s.kind);

  const addFiles = (files: File[]) => {
    const imgs = files.filter((f) => f.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|avif|bmp)$/i.test(f.name));
    if (imgs.length < files.length) setError(t('leftOut', { n: files.length - imgs.length }));
    else setError('');
    // While a flow runs, the photos it is working on keep their results; new ones wait for the next run.
    setItems((cur) => [...(running ? cur : cur.map((i) => ({ ...i, s: { state: 'waiting' } as ItemState }))), ...imgs.map((file) => ({ file, s: { state: 'waiting' } as ItemState }))]);
  };

  const run = async () => {
    if (!items.length || !recipe.steps.length) return;
    const ctl = new AbortController();
    abort.current = ctl;
    setRunning(true); setError('');
    setItems((cur) => cur.map((i) => ({ ...i, s: { state: 'waiting' } })));
    setSay(t('running', { name: recipe.name, n: items.length }));
    const files = items.map((i) => i.file);
    const states: ItemState[] = files.map(() => ({ state: 'waiting' }));
    await runBatch(files, recipe, (i, s) => { if (abort.current !== ctl) return; states[i] = s; setItems((cur) => cur.map((it, j) => (j === i ? { ...it, s } : it))); }, ctl.signal);
    if (abort.current !== ctl) return; // another recipe was loaded meanwhile
    const done = states.filter((s) => s.state === 'done').length, failed = states.filter((s) => s.state === 'failed').length;
    setSay(ctl.signal.aborted ? tf('cancelledRun', { done, total: files.length }) : failed ? t('finishedFailed', { done, n: files.length, failed }) : t('finished', { done, n: files.length }));
    setRunning(false);
    abort.current = null;
  };

  const results = useMemo(() => {
    const done = items.flatMap((i) => (i.s.state === 'done' ? [i.s.result] : []));
    const names = uniqueNames(done.map((r) => r.name));
    return done.map((r, k) => ({ ...r, name: names[k] }));
  }, [items]);
  const finished = items.filter((i) => i.s.state !== 'waiting' && i.s.state !== 'running').length;
  const totalIn = items.reduce((sum, i) => sum + (i.s.state === 'done' ? i.file.size : 0), 0); // a file that failed didn't get smaller
  const totalOut = results.reduce((sum, r) => sum + r.blob.size, 0);
  const nameOf = (i: number) => { const k = items.slice(0, i).filter((x) => x.s.state === 'done').length; return results[k]?.name; };

  const downloadAll = async () => {
    if (results.length === 1) downloadBlob(results[0].blob, results[0].name);
    else downloadBlob(await zipResults(results), `${fileSlug(recipe.name) || t('zipFile')}.zip`);
  };

  const save = () => {
    const s = store();
    const r = copy(recipe); // checked, so an empty name gets one
    try {
      if (!s) throw new Error();
      setSaved(saveRecipe(s, r));
    } catch { setError(tf('cannotSave')); return; } // storage is off or full
    setRecipe((cur) => ({ ...cur, name: r.name })); setError(''); setSay(tf('saved', { name: r.name }));
  };
  const exportJson = () => downloadBlob(new Blob([JSON.stringify(recipeJson(recipe), null, 2)], { type: 'application/json' }), `${fileSlug(recipe.name) || t('zipFile')}.flow.json`);
  const importJson = async (f: File) => {
    try { const r = openRecipe(JSON.parse(await f.text())); load(r); setSay(tf('imported', { name: r.name, n: r.steps.length })); }
    catch (e) { setError(e instanceof SyntaxError ? tf('notJson') : (e as Error).message); }
  };
  const share = async () => {
    const url = `${location.origin}${location.pathname}#${encodeShare(recipe)}`;
    try { await navigator.clipboard.writeText(url); setSay(tf('shared')); }
    catch { setSay(tf('shareLink', { url })); }
  };
  const pick = (value: string) => {
    if (!value) return;
    const [where, n] = value.split(':');
    const r = (where === 'starter' ? ready : saved)[Number(n)];
    if (r) { edit(copy(r)); setSay(tf('loaded', { name: r.name })); }
  };
  const remove = () => { const s = store(); if (s) { setSaved(deleteRecipe(s, recipe.name)); setSay(tf('deleted', { name: recipe.name })); } };

  const last = recipe.steps.length ? recipe.steps[recipe.steps.length - 1].kind : null;
  const isSaved = saved.some((r) => r.name === recipe.name);

  return (
    <Stack>
      <Panel className="stack">
        <Row>
          <Field label={tf('name')} htmlFor="flow-name"><input id="flow-name" value={recipe.name} maxLength={80} disabled={running} onChange={(e) => edit({ name: e.target.value })} /></Field>
          <Field label={tf('load')} htmlFor="flow-load">
            <select id="flow-load" value="" onChange={(e) => pick(e.target.value)} disabled={running}>
              <option value="">{tf('choose')}</option>
              <optgroup label={tf('starters')}>{ready.map((r, i) => <option key={r.name} value={`starter:${i}`}>{r.name}</option>)}</optgroup>
              {saved.length > 0 && <optgroup label={tf('onDevice')}>{saved.map((r, i) => <option key={r.name} value={`saved:${i}`}>{r.name}</option>)}</optgroup>}
            </select>
          </Field>
        </Row>
        <Row>
          <Button onClick={save} disabled={running}>{tf('save')}</Button>
          {isSaved && <Button variant="ghost" onClick={remove} disabled={running}>{tf('deleteSaved')}</Button>}
          <Button onClick={exportJson}>{tf('export')}</Button>
          <Button onClick={() => importer.current?.click()} disabled={running}>{tf('import')}</Button>
          <input ref={importer} type="file" accept=".json,application/json" hidden aria-label={tf('importLabel')} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) importJson(f); }} />
          <Button onClick={share}>{tf('share')}</Button>
        </Row>
      </Panel>

      <Panel className="stack">
        <h2 className="h3">{tf('steps')}</h2>
        {recipe.steps.length === 0 && <Note>{tf('noSteps')}</Note>}
        <div className="flow-steps">
        <SortableList
          items={recipe.steps}
          getKey={(s) => s.id}
          disabled={running}
          label={label}
          onChange={(steps) => edit({ steps })}
          onMove={(s, to) => setSay(tf('moved', { step: label(s), to: to + 1, total: recipe.steps.length }))}
          render={(s, i) => (
            <fieldset className="flow-step" disabled={running}>
              <legend><b>{i + 1}. {label(s)}</b> <span className="muted small">{stepAbout(s.kind)}</span></legend>
              <StepOptions step={s} onChange={(n) => edit({ steps: recipe.steps.map((x) => (x.id === n.id ? n : x)) })} />
            </fieldset>
          )}
        />
        </div>
        <Row>
          <Field label={tf('addLabel')} htmlFor="flow-add">
            <select id="flow-add" value={adding} onChange={(e) => setAdding(e.target.value as StepKind)}>
              {STEP_KINDS.map((k) => <option key={k} value={k} disabled={!fits(last, k)}>{stepName(k)}</option>)}
            </select>
          </Field>
          <Button disabled={running || recipe.steps.length >= MAX_STEPS} onClick={() => { edit({ steps: [...recipe.steps, makeStep(adding)] }); setSay(tf('added', { step: stepName(adding), at: recipe.steps.length + 1 })); }}>{tf('add')}</Button>
        </Row>
        <Field label={tf('pattern')} htmlFor="flow-pattern" hint={t('patternHint', { name: '{name}', n: '{n}' })}>
          <input id="flow-pattern" value={recipe.output.pattern} maxLength={100} disabled={running} placeholder={DEFAULT_PATTERN} onChange={(e) => edit({ output: { pattern: e.target.value } })} />
        </Field>
        <Note>{detailsSummary(recipe.steps)}</Note>
      </Panel>

      <Dropzone sample="photos" accept="image/*" onFiles={addFiles}>{items.length ? t.rich('dropMore', MARKS, { n: items.length }) : t.rich('drop', MARKS)}</Dropzone>
      {error && <ErrorText>{error}</ErrorText>}

      {items.length > 0 && (
        <Panel className="stack">
          <Row>
            {running
              ? <Button variant="primary" onClick={() => abort.current?.abort()}>{tu('cancel')}</Button>
              : <Button variant="primary" disabled={!recipe.steps.length} onClick={run}>{t('run', { n: items.length })}</Button>}
            {results.length > 0 && !running && <Button onClick={downloadAll}>{tu(results.length === 1 ? 'download' : 'downloadZip')}</Button>}
            <Button variant="ghost" disabled={running} onClick={() => { setItems([]); setSay(''); }}>{t('clear')}</Button>
          </Row>
          {(running || finished > 0) && (
            <div>
              <label htmlFor="flow-progress">{tf('progress', { done: finished, total: items.length })}</label>
              <progress id="flow-progress" max={items.length} value={finished} />
            </div>
          )}
          {results.length > 0 && <p className="small">{t.rich('sizes', MARKS, { before: formatBytes(totalIn), after: formatBytes(totalOut), n: results.length })}</p>}
          <table className="list flow-files">
            <thead><tr><th>{t('photo')}</th><th>{tf('before')}</th><th>{tf('result')}</th><th></th></tr></thead>
            <tbody>
              {items.map((it, i) => (
                <tr key={i}>
                  <td className="break">{it.file.name}</td>
                  <td>{formatBytes(it.file.size)}</td>
                  <td>
                    {it.s.state === 'waiting' && <span className="muted">{tf('waiting')}</span>}
                    {it.s.state === 'running' && <span className="muted">{tf('working')}</span>}
                    {it.s.state === 'cancelled' && <span className="muted">{tf('cancelled')}</span>}
                    {it.s.state === 'failed' && <span className="error">{it.s.error}</span>}
                    {it.s.state === 'done' && <span className="break">{nameOf(i)} · {it.s.result.width}×{it.s.result.height} · {formatBytes(it.s.result.blob.size)}</span>}
                  </td>
                  <td className="u-ws-nowrap">
                    {it.s.state === 'done' && <Button compact onClick={() => { const r = it.s.state === 'done' ? it.s.result : null; if (r) downloadBlob(r.blob, nameOf(i) ?? r.name); }} aria-label={tu('downloadAs', { format: nameOf(i) ?? '' })}>{tu('download')}</Button>}{' '}
                    <Button variant="ghost" compact disabled={running} onClick={() => setItems((cur) => cur.filter((_, j) => j !== i))} aria-label={tu('removeItem', { item: it.file.name })}>✕</Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      )}
      <p className="sr-only" role="status" aria-live="polite">{say}</p>
      {say && <p className="muted small break" aria-hidden>{say}</p>}
    </Stack>
  );
}
