// PDF Flows (#54): chain PDF steps into a recipe, run it on many files, save and share it.
// Recipes and checks: lib/pdf-flow.ts. Running: lib/pdf-flow-run.ts. Design: docs/flows.md.
// The Protect password is typed only when Run is pressed; it is never in a recipe, a saved
// flow or a share link.
import { useEffect, useMemo, useRef, useState } from 'react';
import SortableList from '../../components/SortableList';
import { downloadBlob, Dropzone, formatBytes, MARKS, tu } from '../../components/ui';
import { Button, Checkbox, ColorInput, ErrorText, Field, Note, NumberInput, Panel, Row, Slider, Stack } from '../../components/ds';
import {
  DEFAULT_PATTERN, MAX_FILES, MAX_START, MAX_STEPS, MAX_TOTAL_BYTES, ROTATE_ANGLES, STEP_KINDS,
  TO_IMAGE_DPIS, TO_IMAGE_FORMATS, angleName, canAdd, chainError, decodeShare, deleteRecipe, encodeShare, flowSummary, loadSaved, makeStep, openRecipe, parseRecipe,
  recipeJson, saveRecipe, starters, stepAbout, stepName, type Recipe, type Step, type StepKind,
} from '../../lib/pdf-flow';
import { runBatch, zipResults, type ItemState, type PdfFlowResult } from '../../lib/pdf-flow-run';
import { COMPRESS_LEVELS, PAGE_NUMBER_FORMATS, pageNumberFormat, type CompressLevel } from '../../lib/pdf-steps';
import { fileSlug, tf } from '../../lib/flow-words';
import { messages } from '../../i18n';
import en from '../../i18n/en/pdf-flows';

const t = messages('pdf-flows', en);

const store = () => { try { return window.localStorage; } catch { return null; } };
const copy = (r: Recipe): Recipe => parseRecipe(recipeJson(r));

function StepOptions({ step, onChange }: { step: Step; onChange: (s: Step) => void }) {
  const id = (k: string) => `${step.id}-${k}`;
  const set = (patch: Record<string, unknown>) => onChange({ ...step, options: { ...step.options, ...patch } } as Step);
  switch (step.kind) {
    case 'rotate': return (
      <Field label={t('turn')} htmlFor={id('angle')}>
        <select id={id('angle')} value={step.options.angle} onChange={(e) => set({ angle: Number(e.target.value) })}>
          {ROTATE_ANGLES.map((a) => <option key={a} value={a}>{angleName(a)}</option>)}
        </select>
      </Field>
    );
    case 'watermark': return (
      <Stack>
        <Field label={t('text')} htmlFor={id('t')}><input id={id('t')} value={step.options.text} maxLength={80} onChange={(e) => set({ text: e.target.value })} /></Field>
        {!step.options.text.trim() && <Note>{tf('noText')}</Note>}
        <Row>
          <Field label={t('layout')} htmlFor={id('layout')}>
            <select id={id('layout')} value={step.options.layout} onChange={(e) => set({ layout: e.target.value })}>
              <option value="center">{t('centered')}</option>
              <option value="tile">{t('tiled')}</option>
            </select>
          </Field>
          <Field label={t('angle')} htmlFor={id('angle')}>
            <select id={id('angle')} value={step.options.angle} onChange={(e) => set({ angle: Number(e.target.value) })}>
              <option value={0}>0°</option>
              <option value={45}>45°</option>
              <option value={-45}>−45°</option>
              <option value={90}>90°</option>
            </select>
          </Field>
          <ColorInput label={tu('color')} value={step.options.color} onValue={(v) => set({ color: v })} />
        </Row>
        <Row>
          <Slider id={id('s')} label={t('size')} shown={t('points', { n: step.options.size })} min={12} max={140} step={1} value={step.options.size} onValue={(v) => set({ size: v })} />
          <Slider id={id('o')} label={t('opacity')} unit="%" min={5} max={100} step={5} value={Math.round(step.options.opacity * 100)} onValue={(v) => set({ opacity: v / 100 })} />
        </Row>
        <Checkbox label={tu('bold')} checked={step.options.bold} onChange={(e) => set({ bold: e.target.checked })} />
      </Stack>
    );
    case 'page-numbers': return (
      <Stack>
        <Row>
          <Field label={t('position')} htmlFor={id('v')}>
            <select id={id('v')} value={step.options.v} onChange={(e) => set({ v: e.target.value })}>
              <option value="bottom">{t('bottom')}</option>
              <option value="top">{t('top')}</option>
            </select>
          </Field>
          <Field label={t('alignment')} htmlFor={id('h')}>
            <select id={id('h')} value={step.options.h} onChange={(e) => set({ h: e.target.value })}>
              <option value="left">{t('left')}</option>
              <option value="center">{t('center')}</option>
              <option value="right">{t('right')}</option>
            </select>
          </Field>
          <Field label={tu('format')} htmlFor={id('f')}>
            <select id={id('f')} value={step.options.format} onChange={(e) => set({ format: e.target.value })}>
              {/* A recipe from a file or a link can have a format of its own. */}
              {[...new Set([...PAGE_NUMBER_FORMATS, step.options.format])].map((f) => <option key={f} value={f}>{pageNumberFormat(f).replace('{n}', '3').replace('{total}', '12')}</option>)}
            </select>
          </Field>
        </Row>
        <Row>
          <Field label={t('start')} htmlFor={id('start')}><NumberInput id={id('start')} min={0} max={MAX_START} whole value={step.options.start} onValue={(start) => set({ start })} /></Field>
          <Slider id={id('s')} label={t('size')} shown={t('points', { n: step.options.size })} min={6} max={24} step={1} value={step.options.size} onValue={(v) => set({ size: v })} />
          <Slider id={id('m')} label={t('margin')} shown={t('points', { n: step.options.margin })} min={8} max={72} step={1} value={step.options.margin} onValue={(v) => set({ margin: v })} />
        </Row>
        <Row align="center">
          <Checkbox label={t('skipFirst')} checked={step.options.skipFirst} onChange={(e) => set({ skipFirst: e.target.checked })} />
          <Checkbox label={tu('bold')} checked={step.options.bold} onChange={(e) => set({ bold: e.target.checked })} />
          <ColorInput label={tu('color')} value={step.options.color} onValue={(v) => set({ color: v })} />
        </Row>
      </Stack>
    );
    case 'compress': return (
      <Stack>
        <Field label={t('level')} htmlFor={id('level')}>
          <select id={id('level')} value={step.options.level} onChange={(e) => set({ level: e.target.value as CompressLevel })}>
            {COMPRESS_LEVELS.map((l) => <option key={l.id} value={l.id}>{t(l.id)}</option>)}
          </select>
        </Field>
        {step.options.level !== 'lossless' && (
          <>
            <Checkbox label={t('grayscale')} checked={step.options.gray} onChange={(e) => set({ gray: e.target.checked })} />
            <Note>{t('lossyNote')}</Note>
          </>
        )}
      </Stack>
    );
    case 'merge': return <Note>{t('mergeNote')}</Note>;
    case 'to-images': return (
      <Stack>
        <Row>
          <Field label={tu('format')} htmlFor={id('f')}>
            <select id={id('f')} value={step.options.format} onChange={(e) => set({ format: e.target.value })}>
              {TO_IMAGE_FORMATS.map((f) => <option key={f.value} value={f.value}>{f.name}</option>)}
            </select>
          </Field>
          <Field label={tu('resolution')} htmlFor={id('dpi')}>
            <select id={id('dpi')} value={step.options.dpi} onChange={(e) => set({ dpi: Number(e.target.value) })}>
              {TO_IMAGE_DPIS.map((d) => <option key={d} value={d}>{tu('dpi', { dpi: d })}</option>)}
            </select>
          </Field>
        </Row>
        <Note>{t('imagesNote')}</Note>
      </Stack>
    );
    case 'protect': return (
      <Stack>
        <Row align="center">
          <Checkbox label={t('print')} checked={step.options.print} onChange={(e) => set({ print: e.target.checked })} />
          <Checkbox label={t('copy')} checked={step.options.copy} onChange={(e) => set({ copy: e.target.checked })} />
          <Checkbox label={t('edit')} checked={step.options.edit} onChange={(e) => set({ edit: e.target.checked })} />
        </Row>
        <Note>{t('protectNote')}</Note>
      </Stack>
    );
  }
}

interface Item { file: File; s: ItemState }

export default function PdfFlows() {
  const ready = useMemo(starters, []);
  const [recipe, setRecipe] = useState<Recipe>(() => ready[0]);
  const [saved, setSaved] = useState<Recipe[]>([]);
  const [adding, setAdding] = useState<StepKind>('rotate');
  const [items, setItems] = useState<Item[]>([]);
  const [results, setResults] = useState<PdfFlowResult[]>([]);
  const [running, setRunning] = useState(false);
  const [say, setSay] = useState('');
  const [error, setError] = useState('');
  const [password, setPassword] = useState('');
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
    addEventListener('hashchange', fromLink);
    return () => removeEventListener('hashchange', fromLink);
  }, []);

  const edit = (r: Partial<Recipe>) => { setRecipe((cur) => ({ ...cur, ...r })); setItems((cur) => cur.map((i) => ({ ...i, s: { state: 'waiting' } }))); setResults([]); setPassword(''); };
  /** Another recipe (a link, a file): what an earlier one made, or is still making, must not be offered as its result. */
  const load = (r: Recipe) => { abort.current?.abort(); abort.current = null; setRunning(false); edit(r); setError(''); };
  const label = (s: Step) => stepName(s.kind);
  const needsPassword = recipe.steps.some((s) => s.kind === 'protect');

  const addFiles = (files: File[]) => {
    const pdfs = files.filter((f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name));
    if (pdfs.length < files.length) setError(t('leftOut', { n: files.length - pdfs.length }));
    else setError('');
    // While a flow runs, the PDFs it is working on keep their state; new ones wait for the next run.
    const next = [...(running ? items : items.map((i) => ({ ...i, s: { state: 'waiting' } as ItemState }))), ...pdfs.map((file) => ({ file, s: { state: 'waiting' } as ItemState }))];
    if (next.length > MAX_FILES) { setError(t('tooMany', { n: MAX_FILES })); return; }
    if (next.reduce((t, i) => t + i.file.size, 0) > MAX_TOTAL_BYTES) { setError(t('tooBig')); return; }
    setItems(next);
    setResults([]);
  };

  const run = async () => {
    if (!items.length || !recipe.steps.length) return;
    if (needsPassword && !password) { setError(t('needsPassword')); return; }
    const ctl = new AbortController();
    abort.current = ctl;
    setRunning(true); setError(''); setResults([]);
    setItems((cur) => cur.map((i) => ({ ...i, s: { state: 'waiting' } })));
    setSay(t('running', { name: recipe.name, n: items.length }));
    const files = items.map((i) => i.file);
    const states: ItemState[] = files.map(() => ({ state: 'waiting' }));
    try {
      const out = await runBatch(files, recipe, (i, s) => { if (abort.current !== ctl) return; states[i] = s; setItems((cur) => cur.map((it, j) => (j === i ? { ...it, s } : it))); }, ctl.signal, password);
      if (abort.current === ctl) setResults(out);
    } catch (e) { if (abort.current === ctl) setError((e as Error).message); }
    if (abort.current !== ctl) return; // another recipe was loaded meanwhile
    setPassword(''); // the password lives only for this run
    const done = states.filter((s) => s.state === 'done').length;
    const failed = states.filter((s) => s.state === 'failed').length;
    setSay(ctl.signal.aborted ? tf('cancelledRun', { done, total: files.length }) : failed ? t('finishedFailed', { done, n: files.length, failed }) : t('finished', { done, n: files.length }));
    setRunning(false);
    abort.current = null;
  };

  const finished = items.filter((i) => i.s.state !== 'waiting' && i.s.state !== 'running').length;
  const totalIn = items.reduce((sum, i) => sum + (i.s.state === 'done' ? i.file.size : 0), 0); // a file that failed didn't get smaller
  const totalOut = results.reduce((sum, r) => sum + r.blob.size, 0);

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
  // The step to add: the one picked if it can follow, else the first that can (#115).
  const choice = canAdd(recipe.steps, adding) ? adding : STEP_KINDS.find((k) => canAdd(recipe.steps, k)) ?? adding;
  const choiceOk = canAdd(recipe.steps, choice);
  const isSaved = saved.some((r) => r.name === recipe.name);
  const summary = useMemo(() => flowSummary(recipe.steps), [recipe.steps]);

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
            canReorder={(steps) => !chainError(steps)}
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
            <select id="flow-add" value={choice} onChange={(e) => setAdding(e.target.value as StepKind)} disabled={!choiceOk}>
              {STEP_KINDS.map((k) => <option key={k} value={k} disabled={!canAdd(recipe.steps, k)}>{stepName(k)}</option>)}
            </select>
          </Field>
          <Button disabled={running || !choiceOk || recipe.steps.length >= MAX_STEPS} onClick={() => { edit({ steps: [...recipe.steps, makeStep(choice)] }); setSay(tf('added', { step: stepName(choice), at: recipe.steps.length + 1 })); }}>{tf('add')}</Button>
        </Row>
        {last && !choiceOk && <Note>{t('isLast', { step: stepName(last) })}</Note>}
        <Field label={tf('pattern')} htmlFor="flow-pattern" hint={t('patternHint', { name: '{name}', n: '{n}' })}>
          <input id="flow-pattern" value={recipe.output.pattern} maxLength={100} disabled={running} placeholder={DEFAULT_PATTERN} onChange={(e) => edit({ output: { pattern: e.target.value } })} />
        </Field>
        {summary && <Note>{summary}</Note>}
      </Panel>

      <Dropzone sample="pdf" accept="application/pdf,.pdf" onFiles={addFiles}>{items.length ? t.rich('dropMore', MARKS, { n: items.length }) : t.rich('drop', MARKS)}</Dropzone>
      {error && <ErrorText>{error}</ErrorText>}

      {items.length > 0 && (
        <Panel className="stack">
          {needsPassword && !running && (
            <Field label={t('password')} htmlFor="flow-password" hint={t('passwordHint')}>
              <input id="flow-password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </Field>
          )}
          <Row>
            {running
              ? <Button variant="primary" onClick={() => abort.current?.abort()}>{tu('cancel')}</Button>
              : <Button variant="primary" disabled={!recipe.steps.length || (needsPassword && !password)} onClick={run}>{t('run', { n: items.length })}</Button>}
            {results.length > 0 && !running && <Button onClick={downloadAll}>{tu(results.length === 1 ? 'download' : 'downloadZip')}</Button>}
            <Button variant="ghost" disabled={running} onClick={() => { setItems([]); setResults([]); setPassword(''); setSay(''); }}>{t('clear')}</Button>
          </Row>
          {(running || finished > 0) && (
            <div>
              <label htmlFor="flow-progress">{tf('progress', { done: finished, total: items.length })}</label>
              <progress id="flow-progress" max={items.length} value={finished} />
            </div>
          )}
          {results.length > 0 && <p className="small">{t.rich('sizes', MARKS, { before: formatBytes(totalIn), after: formatBytes(totalOut), n: results.length })}</p>}
          <table className="list flow-files">
            <thead><tr><th>PDF</th><th>{tf('before')}</th><th>{tf('result')}</th><th></th></tr></thead>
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
                    {it.s.state === 'done' && <span className="muted">{tf('done')}</span>}
                  </td>
                  <td className="u-ws-nowrap">
                    <Button variant="ghost" compact disabled={running} onClick={() => { setItems((cur) => cur.filter((_, j) => j !== i).map((x) => ({ ...x, s: { state: 'waiting' } }))); setResults([]); }} // a merged PDF would still hold it
                      aria-label={tu('removeItem', { item: it.file.name })}>✕</Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {results.length > 0 && (
            <ul className="list">
              {results.map((r) => (
                <li key={r.name}>
                  <span className="break">{r.name}</span> · {formatBytes(r.blob.size)}{' '}
                  <Button compact onClick={() => downloadBlob(r.blob, r.name)} aria-label={tu('downloadAs', { format: r.name })}>{tu('download')}</Button>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      )}
      <p className="sr-only" role="status" aria-live="polite">{say}</p>
      {say && <p className="muted small break" aria-hidden>{say}</p>}
    </Stack>
  );
}
