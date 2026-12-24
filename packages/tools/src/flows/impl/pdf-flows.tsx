// PDF Flows (#54): chain PDF steps into a recipe, run it on many files, save and share it.
// Recipes and checks: lib/pdf-flow.ts. Running: lib/pdf-flow-run.ts. Design: docs/flows.md.
// The Protect password is typed only when Run is pressed; it is never in a recipe, a saved
// flow or a share link.
import { useEffect, useMemo, useRef, useState } from 'react';
import SortableList from '../../components/SortableList';
import { downloadBlob, Dropzone, formatBytes } from '../../components/ui';
import { Button, Checkbox, ColorInput, ErrorText, Field, Note, NumberInput, Panel, Row, Slider, Stack } from '../../components/ds';
import {
  DEFAULT_PATTERN, MAX_FILES, MAX_START, MAX_STEPS, MAX_TOTAL_BYTES, ROTATE_ANGLES, STARTERS, STEP_INFO, STEP_KINDS,
  TO_IMAGE_DPIS, TO_IMAGE_FORMATS, canAdd, chainError, decodeShare, deleteRecipe, encodeShare, flowSummary, loadSaved, makeStep, parseRecipe,
  recipeJson, saveRecipe, type Recipe, type Step, type StepKind,
} from '../../lib/pdf-flow';
import { runBatch, zipResults, type ItemState, type PdfFlowResult } from '../../lib/pdf-flow-run';
import { COMPRESS_LEVELS, PAGE_NUMBER_FORMATS, type CompressLevel } from '../../lib/pdf-steps';

const store = () => { try { return window.localStorage; } catch { return null; } };
const copy = (r: Recipe): Recipe => parseRecipe(recipeJson(r));

function StepOptions({ step, onChange }: { step: Step; onChange: (s: Step) => void }) {
  const id = (k: string) => `${step.id}-${k}`;
  const set = (patch: Record<string, unknown>) => onChange({ ...step, options: { ...step.options, ...patch } } as Step);
  switch (step.kind) {
    case 'rotate': return (
      <Field label="Turn every page" htmlFor={id('angle')}>
        <select id={id('angle')} value={step.options.angle} onChange={(e) => set({ angle: Number(e.target.value) })}>
          {ROTATE_ANGLES.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
        </select>
      </Field>
    );
    case 'watermark': return (
      <Stack>
        <Field label="Watermark text" htmlFor={id('t')}><input id={id('t')} value={step.options.text} maxLength={80} onChange={(e) => set({ text: e.target.value })} /></Field>
        {!step.options.text.trim() && <Note>Without a text, this step does nothing.</Note>}
        <Row>
          <Field label="Layout" htmlFor={id('layout')}>
            <select id={id('layout')} value={step.options.layout} onChange={(e) => set({ layout: e.target.value })}>
              <option value="center">Centered</option>
              <option value="tile">Tiled</option>
            </select>
          </Field>
          <Field label="Angle" htmlFor={id('angle')}>
            <select id={id('angle')} value={step.options.angle} onChange={(e) => set({ angle: Number(e.target.value) })}>
              <option value={0}>0°</option>
              <option value={45}>45°</option>
              <option value={-45}>−45°</option>
              <option value={90}>90°</option>
            </select>
          </Field>
          <ColorInput label="Color" value={step.options.color} onValue={(v) => set({ color: v })} />
        </Row>
        <Row>
          <Slider id={id('s')} label="Size" unit="pt" min={12} max={140} step={1} value={step.options.size} onValue={(v) => set({ size: v })} />
          <Slider id={id('o')} label="Opacity" unit="%" min={5} max={100} step={5} value={Math.round(step.options.opacity * 100)} onValue={(v) => set({ opacity: v / 100 })} />
        </Row>
        <Checkbox label="Bold" checked={step.options.bold} onChange={(e) => set({ bold: e.target.checked })} />
      </Stack>
    );
    case 'page-numbers': return (
      <Stack>
        <Row>
          <Field label="Position" htmlFor={id('v')}>
            <select id={id('v')} value={step.options.v} onChange={(e) => set({ v: e.target.value })}>
              <option value="bottom">Bottom</option>
              <option value="top">Top</option>
            </select>
          </Field>
          <Field label="Alignment" htmlFor={id('h')}>
            <select id={id('h')} value={step.options.h} onChange={(e) => set({ h: e.target.value })}>
              <option value="left">Left</option>
              <option value="center">Center</option>
              <option value="right">Right</option>
            </select>
          </Field>
          <Field label="Format" htmlFor={id('f')}>
            <select id={id('f')} value={step.options.format} onChange={(e) => set({ format: e.target.value })}>
              {/* A recipe from a file or a link can have a format of its own. */}
              {[...new Set([...PAGE_NUMBER_FORMATS, step.options.format])].map((f) => <option key={f} value={f}>{f.replace('{n}', '3').replace('{total}', '12')}</option>)}
            </select>
          </Field>
        </Row>
        <Row>
          <Field label="Start at" htmlFor={id('start')}><NumberInput id={id('start')} min={0} max={MAX_START} whole value={step.options.start} onValue={(start) => set({ start })} /></Field>
          <Slider id={id('s')} label="Size" unit="pt" min={6} max={24} step={1} value={step.options.size} onValue={(v) => set({ size: v })} />
          <Slider id={id('m')} label="Margin" unit="pt" min={8} max={72} step={1} value={step.options.margin} onValue={(v) => set({ margin: v })} />
        </Row>
        <Row align="center">
          <Checkbox label="Skip the first page (cover)" checked={step.options.skipFirst} onChange={(e) => set({ skipFirst: e.target.checked })} />
          <Checkbox label="Bold" checked={step.options.bold} onChange={(e) => set({ bold: e.target.checked })} />
          <ColorInput label="Color" value={step.options.color} onValue={(v) => set({ color: v })} />
        </Row>
      </Stack>
    );
    case 'compress': return (
      <Stack>
        <Field label="Level" htmlFor={id('level')}>
          <select id={id('level')} value={step.options.level} onChange={(e) => set({ level: e.target.value as CompressLevel })}>
            {COMPRESS_LEVELS.map((l) => <option key={l.id} value={l.id}>{l.id === 'lossless' ? 'Lossless (rewrite only)' : l.id[0].toUpperCase() + l.id.slice(1)}</option>)}
          </select>
        </Field>
        {step.options.level !== 'lossless' && (
          <>
            <Checkbox label="Grayscale" checked={step.options.gray} onChange={(e) => set({ gray: e.target.checked })} />
            <Note>Lossy levels flatten each page to an image, so text, forms and metadata are lost. Put this step after stamps if you want them crisp.</Note>
          </>
        )}
      </Stack>
    );
    case 'merge': return <Note>Combines all the files, in the order dropped, into one PDF. Steps before this run on each file; steps after it run on the merged file.</Note>;
    case 'to-images': return (
      <Stack>
        <Row>
          <Field label="Format" htmlFor={id('f')}>
            <select id={id('f')} value={step.options.format} onChange={(e) => set({ format: e.target.value })}>
              {TO_IMAGE_FORMATS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
            </select>
          </Field>
          <Field label="Resolution" htmlFor={id('dpi')}>
            <select id={id('dpi')} value={step.options.dpi} onChange={(e) => set({ dpi: Number(e.target.value) })}>
              {TO_IMAGE_DPIS.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
            </select>
          </Field>
        </Row>
        <Note>Every page becomes an image, so this must be the last step. Very large pages are rendered at a lower resolution to fit memory.</Note>
      </Stack>
    );
    case 'protect': return (
      <Stack>
        <Row align="center">
          <Checkbox label="Allow printing" checked={step.options.print} onChange={(e) => set({ print: e.target.checked })} />
          <Checkbox label="Allow copying text" checked={step.options.copy} onChange={(e) => set({ copy: e.target.checked })} />
          <Checkbox label="Allow editing" checked={step.options.edit} onChange={(e) => set({ edit: e.target.checked })} />
        </Row>
        <Note>The password is typed when you run the flow, and is not saved in it. These permissions are advice readers are asked to follow, not a lock.</Note>
      </Stack>
    );
  }
}

interface Item { file: File; s: ItemState }

export default function PdfFlows() {
  const [recipe, setRecipe] = useState<Recipe>(() => copy(STARTERS[0]));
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
        if (shared) { setRecipe(shared); setError(''); setSay(`Loaded the shared flow “${shared.name}”. Drop PDFs, then press Run.`); }
      } catch (e) { setError((e as Error).message); }
    };
    fromLink();
    addEventListener('hashchange', fromLink);
    return () => removeEventListener('hashchange', fromLink);
  }, []);

  const edit = (r: Partial<Recipe>) => { setRecipe((cur) => ({ ...cur, ...r })); setItems((cur) => cur.map((i) => ({ ...i, s: { state: 'waiting' } }))); setResults([]); setPassword(''); };
  const label = (s: Step) => STEP_INFO[s.kind].label;
  const needsPassword = recipe.steps.some((s) => s.kind === 'protect');

  const addFiles = (files: File[]) => {
    const pdfs = files.filter((f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name));
    if (pdfs.length < files.length) setError(`${files.length - pdfs.length} file${files.length - pdfs.length === 1 ? ' is' : 's are'} not a PDF and ${files.length - pdfs.length === 1 ? 'was' : 'were'} left out.`);
    else setError('');
    // While a flow runs, the PDFs it is working on keep their state; new ones wait for the next run.
    const next = [...(running ? items : items.map((i) => ({ ...i, s: { state: 'waiting' } as ItemState }))), ...pdfs.map((file) => ({ file, s: { state: 'waiting' } as ItemState }))];
    if (next.length > MAX_FILES) { setError(`At most ${MAX_FILES} PDFs at a time.`); return; }
    if (next.reduce((t, i) => t + i.file.size, 0) > MAX_TOTAL_BYTES) { setError('These PDFs are over 100 MB in total. Split them into smaller batches.'); return; }
    setItems(next);
    setResults([]);
  };

  const run = async () => {
    if (!items.length || !recipe.steps.length) return;
    if (needsPassword && !password) { setError('Enter a password for the Protect step first.'); return; }
    const ctl = new AbortController();
    abort.current = ctl;
    setRunning(true); setError(''); setResults([]);
    setItems((cur) => cur.map((i) => ({ ...i, s: { state: 'waiting' } })));
    setSay(`Running ${recipe.name} on ${items.length} PDF${items.length === 1 ? '' : 's'}…`);
    const files = items.map((i) => i.file);
    const states: ItemState[] = files.map(() => ({ state: 'waiting' }));
    try {
      const out = await runBatch(files, recipe, (i, s) => { states[i] = s; setItems((cur) => cur.map((it, j) => (j === i ? { ...it, s } : it))); }, ctl.signal, password);
      setResults(out);
    } catch (e) { setError((e as Error).message); }
    setPassword(''); // the password lives only for this run
    const done = states.filter((s) => s.state === 'done').length;
    const failed = states.filter((s) => s.state === 'failed').length;
    setSay(ctl.signal.aborted ? `Cancelled. ${done} of ${files.length} finished.` : `Done: ${done} of ${files.length} PDFs${failed ? `, ${failed} failed` : ''}.`);
    setRunning(false);
    abort.current = null;
  };

  const finished = items.filter((i) => i.s.state !== 'waiting' && i.s.state !== 'running').length;
  const totalIn = items.reduce((t, i) => t + (i.s.state === 'done' ? i.file.size : 0), 0); // a file that failed didn't get smaller
  const totalOut = results.reduce((t, r) => t + r.blob.size, 0);

  const downloadAll = async () => {
    if (results.length === 1) downloadBlob(results[0].blob, results[0].name);
    else downloadBlob(await zipResults(results), `${recipe.name.replace(/[^\w-]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'pdf-flow'}.zip`);
  };

  const save = () => {
    const s = store();
    const r = copy(recipe); // checked, so an empty name gets one
    try {
      if (!s) throw new Error();
      setSaved(saveRecipe(s, r));
    } catch { setError('This browser is not saving data for this site, so recipes can’t be saved here. Use Export instead.'); return; } // storage is off or full
    setRecipe((cur) => ({ ...cur, name: r.name })); setError(''); setSay(`Saved “${r.name}” on this device.`);
  };
  const exportJson = () => downloadBlob(new Blob([JSON.stringify(recipeJson(recipe), null, 2)], { type: 'application/json' }), `${recipe.name.replace(/[^\w-]+/g, '-').toLowerCase() || 'flow'}.flow.json`);
  const importJson = async (f: File) => {
    try { const r = parseRecipe(JSON.parse(await f.text())); setRecipe(r); setResults([]); setPassword(''); setError(''); setSay(`Imported “${r.name}” with ${r.steps.length} step${r.steps.length === 1 ? '' : 's'}.`); }
    catch (e) { setError(e instanceof SyntaxError ? 'This file is not valid JSON.' : (e as Error).message); }
  };
  const share = async () => {
    const url = `${location.origin}${location.pathname}#${encodeShare(recipe)}`;
    try { await navigator.clipboard.writeText(url); setSay('Share link copied. The recipe is in the link itself and is never sent to a server.'); }
    catch { setSay(`Share link: ${url}`); }
  };
  const pick = (value: string) => {
    if (!value) return;
    const [where, n] = value.split(':');
    const r = (where === 'starter' ? STARTERS : saved)[Number(n)];
    if (r) { edit(copy(r)); setSay(`Loaded “${r.name}”.`); }
  };
  const remove = () => { const s = store(); if (s) { setSaved(deleteRecipe(s, recipe.name)); setSay(`Deleted “${recipe.name}” from this device.`); } };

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
          <Field label="Flow name" htmlFor="flow-name"><input id="flow-name" value={recipe.name} maxLength={80} disabled={running} onChange={(e) => edit({ name: e.target.value })} /></Field>
          <Field label="Load a flow" htmlFor="flow-load">
            <select id="flow-load" value="" onChange={(e) => pick(e.target.value)} disabled={running}>
              <option value="">Choose…</option>
              <optgroup label="Starters">{STARTERS.map((r, i) => <option key={r.name} value={`starter:${i}`}>{r.name}</option>)}</optgroup>
              {saved.length > 0 && <optgroup label="Saved on this device">{saved.map((r, i) => <option key={r.name} value={`saved:${i}`}>{r.name}</option>)}</optgroup>}
            </select>
          </Field>
        </Row>
        <Row>
          <Button onClick={save} disabled={running}>Save</Button>
          {isSaved && <Button variant="ghost" onClick={remove} disabled={running}>Delete saved</Button>}
          <Button onClick={exportJson}>Export JSON</Button>
          <Button onClick={() => importer.current?.click()} disabled={running}>Import JSON</Button>
          <input ref={importer} type="file" accept=".json,application/json" hidden aria-label="Import a flow (JSON)" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) importJson(f); }} />
          <Button onClick={share}>Copy share link</Button>
        </Row>
      </Panel>

      <Panel className="stack">
        <h2 className="h3">Steps</h2>
        {recipe.steps.length === 0 && <Note>No steps yet. Add one below.</Note>}
        <div className="flow-steps">
          <SortableList
            items={recipe.steps}
            getKey={(s) => s.id}
            disabled={running}
            label={label}
            onChange={(steps) => edit({ steps })}
            canReorder={(steps) => !chainError(steps)}
            onMove={(s, to) => setSay(`${label(s)} moved to step ${to + 1} of ${recipe.steps.length}.`)}
            render={(s, i) => (
              <fieldset className="flow-step" disabled={running}>
                <legend><b>{i + 1}. {label(s)}</b> <span className="muted small">{STEP_INFO[s.kind].blurb}</span></legend>
                <StepOptions step={s} onChange={(n) => edit({ steps: recipe.steps.map((x) => (x.id === n.id ? n : x)) })} />
              </fieldset>
            )}
          />
        </div>
        <Row>
          <Field label="Add a step" htmlFor="flow-add">
            <select id="flow-add" value={choice} onChange={(e) => setAdding(e.target.value as StepKind)} disabled={!choiceOk}>
              {STEP_KINDS.map((k) => <option key={k} value={k} disabled={!canAdd(recipe.steps, k)}>{STEP_INFO[k].label}</option>)}
            </select>
          </Field>
          <Button disabled={running || !choiceOk || recipe.steps.length >= MAX_STEPS} onClick={() => { edit({ steps: [...recipe.steps, makeStep(choice)] }); setSay(`${STEP_INFO[choice].label} added as step ${recipe.steps.length + 1}.`); }}>Add step</Button>
        </Row>
        {last && !choiceOk && <Note>{STEP_INFO[last].label} is the last step, so nothing can be added after it.</Note>}
        <Field label="Output file names" htmlFor="flow-pattern" hint="{name} is the original name, {n} the file’s number. The extension follows the last step. With Merge, the merged file uses the first file’s name.">
          <input id="flow-pattern" value={recipe.output.pattern} maxLength={100} disabled={running} placeholder={DEFAULT_PATTERN} onChange={(e) => edit({ output: { pattern: e.target.value } })} />
        </Field>
        {summary && <Note>{summary}</Note>}
      </Panel>

      <Dropzone sample="pdf" accept="application/pdf,.pdf" onFiles={addFiles}>{items.length ? <>{items.length} PDF{items.length === 1 ? '' : 's'}: drop more, or <u>browse</u></> : <>Drop PDFs here, or <u>browse</u>. They stay on your device.</>}</Dropzone>
      {error && <ErrorText>{error}</ErrorText>}

      {items.length > 0 && (
        <Panel className="stack">
          {needsPassword && !running && (
            <Field label="Password for the Protect step (this run only)" htmlFor="flow-password" hint="Typed for this run only. It is not saved in the flow, the saved recipes or a share link.">
              <input id="flow-password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </Field>
          )}
          <Row>
            {running
              ? <Button variant="primary" onClick={() => abort.current?.abort()}>Cancel</Button>
              : <Button variant="primary" disabled={!recipe.steps.length || (needsPassword && !password)} onClick={run}>Run on {items.length} PDF{items.length === 1 ? '' : 's'}</Button>}
            {results.length > 0 && !running && <Button onClick={downloadAll}>{results.length === 1 ? 'Download' : `Download all (ZIP)`}</Button>}
            <Button variant="ghost" disabled={running} onClick={() => { setItems([]); setResults([]); setSay(''); }}>Clear PDFs</Button>
          </Row>
          {(running || finished > 0) && (
            <div>
              <label htmlFor="flow-progress">{finished} of {items.length} finished</label>
              <progress id="flow-progress" max={items.length} value={finished} />
            </div>
          )}
          {results.length > 0 && <p className="small">{formatBytes(totalIn)} → <b>{formatBytes(totalOut)}</b> for {results.length} result{results.length === 1 ? '' : 's'}</p>}
          <table className="list">
            <thead><tr><th>PDF</th><th>Before</th><th>Result</th><th></th></tr></thead>
            <tbody>
              {items.map((it, i) => (
                <tr key={i}>
                  <td className="break">{it.file.name}</td>
                  <td>{formatBytes(it.file.size)}</td>
                  <td>
                    {it.s.state === 'waiting' && <span className="muted">Waiting</span>}
                    {it.s.state === 'running' && <span className="muted">Working…</span>}
                    {it.s.state === 'cancelled' && <span className="muted">Cancelled</span>}
                    {it.s.state === 'failed' && <span className="error">{it.s.error}</span>}
                    {it.s.state === 'done' && <span className="muted">Done</span>}
                  </td>
                  <td className="u-ws-nowrap">
                    <Button variant="ghost" compact disabled={running} onClick={() => setItems((cur) => cur.filter((_, j) => j !== i))} aria-label={`Remove ${it.file.name}`}>✕</Button>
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
                  <Button compact onClick={() => downloadBlob(r.blob, r.name)} aria-label={`Download ${r.name}`}>Download</Button>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      )}
      <p className="sr-only" role="status" aria-live="polite">{say}</p>
      {say && <p className="muted small" aria-hidden>{say}</p>}
    </Stack>
  );
}
