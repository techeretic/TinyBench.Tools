// Image Flows (#44–#49): chain image steps into a recipe, run it on many photos, save and share it.
// Recipes and checks: lib/flow.ts. Running: lib/flow-run.ts. Design: docs/flows.md.
import { useEffect, useMemo, useRef, useState } from 'react';
import SortableList from '../../components/SortableList';
import { downloadBlob, Dropzone, formatBytes } from '../../components/ui';
import { Button, ColorInput, ErrorText, Field, Note, NumberInput, Panel, Row, Slider, Stack } from '../../components/ds';
import {
  DEFAULT_PATTERN, FORMATS, MAX_SIDE, MAX_STEPS, PLACES, STARTERS, STEP_INFO, STEP_KINDS, decodeShare, deleteRecipe, detailsSummary,
  encodeShare, fits, loadSaved, makeStep, parseRecipe, recipeJson, saveRecipe, type Recipe, type Step, type StepKind,
} from '../../lib/flow';
import { runBatch, zipResults, type ItemState } from '../../lib/flow-run';
import { uniqueNames } from '../../lib/watermark';

const store = () => { try { return window.localStorage; } catch { return null; } };
const copy = (r: Recipe): Recipe => parseRecipe(recipeJson(r));

function StepOptions({ step, onChange }: { step: Step; onChange: (s: Step) => void }) {
  const id = (k: string) => `${step.id}-${k}`;
  const set = (patch: Record<string, unknown>) => onChange({ ...step, options: { ...step.options, ...patch } } as Step);
  switch (step.kind) {
    case 'resize': return (
      <Row>
        <Field label="Max width (px, 0 = any)" htmlFor={id('w')}><NumberInput id={id('w')} min={0} max={MAX_SIDE} whole value={step.options.w} onValue={(w) => set({ w })} /></Field>
        <Field label="Max height (px, 0 = any)" htmlFor={id('h')}><NumberInput id={id('h')} min={0} max={MAX_SIDE} whole value={step.options.h} onValue={(h) => set({ h })} /></Field>
      </Row>
    );
    case 'convert': return (
      <Field label="Format" htmlFor={id('f')}>
        <select id={id('f')} value={step.options.format} onChange={(e) => set({ format: e.target.value })}>
          {FORMATS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
        </select>
      </Field>
    );
    case 'compress': return <Slider id={id('q')} label="Quality" unit="%" min={10} max={100} step={5} value={step.options.quality} onValue={(v) => set({ quality: v })} />;
    case 'watermark': return (
      <Stack>
        <Field label="Watermark text" htmlFor={id('t')}><input id={id('t')} value={step.options.text} maxLength={200} onChange={(e) => set({ text: e.target.value })} /></Field>
        {!step.options.text.trim() && <Note>Without a text, this step does nothing.</Note>}
        <Row>
          <Field label="Position" htmlFor={id('p')}>
            <select id={id('p')} value={step.options.place} onChange={(e) => set({ place: e.target.value })}>
              {PLACES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
            </select>
          </Field>
          <ColorInput label="Colour" value={step.options.color} onValue={(v) => set({ color: v })} />
        </Row>
        <Row>
          <Slider id={id('s')} label="Size" unit="%" min={1} max={20} step={1} value={step.options.size} onValue={(v) => set({ size: v })} />
          <Slider id={id('o')} label="Opacity" unit="%" min={5} max={100} step={5} value={step.options.opacity} onValue={(v) => set({ opacity: v })} />
        </Row>
      </Stack>
    );
    case 'strip': return (
      <Field label="Remove" htmlFor={id('w')}>
        <select id={id('w')} value={step.options.what} onChange={(e) => set({ what: e.target.value })}>
          <option value="all">All photo details (camera, date, location)</option>
          <option value="location">Only the location</option>
        </select>
      </Field>
    );
  }
}

interface Item { file: File; s: ItemState }

export default function ImageFlows() {
  const [recipe, setRecipe] = useState<Recipe>(() => copy(STARTERS[0]));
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
        if (shared) { setRecipe(shared); setError(''); setSay(`Loaded the shared flow “${shared.name}”. Drop photos, then press Run.`); }
      } catch (e) { setError((e as Error).message); }
    };
    fromLink();
    addEventListener('hashchange', fromLink); // another share link opened on this page
    return () => removeEventListener('hashchange', fromLink);
  }, []);

  const edit = (r: Partial<Recipe>) => { setRecipe((cur) => ({ ...cur, ...r })); setItems((cur) => cur.map((i) => ({ ...i, s: { state: 'waiting' } }))); };
  const label = (s: Step) => STEP_INFO[s.kind].label;

  const addFiles = (files: File[]) => {
    const imgs = files.filter((f) => f.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|avif|bmp)$/i.test(f.name));
    if (imgs.length < files.length) setError(`${files.length - imgs.length} file${files.length - imgs.length === 1 ? ' is' : 's are'} not an image and ${files.length - imgs.length === 1 ? 'was' : 'were'} left out.`);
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
    setSay(`Running ${recipe.name} on ${items.length} photo${items.length === 1 ? '' : 's'}…`);
    const files = items.map((i) => i.file);
    const states: ItemState[] = files.map(() => ({ state: 'waiting' }));
    await runBatch(files, recipe, (i, s) => { states[i] = s; setItems((cur) => cur.map((it, j) => (j === i ? { ...it, s } : it))); }, ctl.signal);
    const done = states.filter((s) => s.state === 'done').length, failed = states.filter((s) => s.state === 'failed').length;
    setSay(ctl.signal.aborted ? `Cancelled. ${done} of ${files.length} finished.` : `Done: ${done} of ${files.length} photos${failed ? `, ${failed} failed` : ''}.`);
    setRunning(false);
    abort.current = null;
  };

  const results = useMemo(() => {
    const done = items.flatMap((i) => (i.s.state === 'done' ? [i.s.result] : []));
    const names = uniqueNames(done.map((r) => r.name));
    return done.map((r, k) => ({ ...r, name: names[k] }));
  }, [items]);
  const finished = items.filter((i) => i.s.state !== 'waiting' && i.s.state !== 'running').length;
  const totalIn = items.reduce((t, i) => t + (i.s.state === 'done' ? i.file.size : 0), 0); // a file that failed didn't get smaller
  const totalOut = results.reduce((t, r) => t + r.blob.size, 0);
  const nameOf = (i: number) => { const k = items.slice(0, i).filter((x) => x.s.state === 'done').length; return results[k]?.name; };

  const downloadAll = async () => {
    if (results.length === 1) downloadBlob(results[0].blob, results[0].name);
    else downloadBlob(await zipResults(results), `${recipe.name.replace(/[^\w-]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'image-flow'}.zip`);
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
    try { const r = parseRecipe(JSON.parse(await f.text())); setRecipe(r); setError(''); setSay(`Imported “${r.name}” with ${r.steps.length} step${r.steps.length === 1 ? '' : 's'}.`); }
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
  const isSaved = saved.some((r) => r.name === recipe.name);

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
            <select id="flow-add" value={adding} onChange={(e) => setAdding(e.target.value as StepKind)}>
              {STEP_KINDS.map((k) => <option key={k} value={k} disabled={!fits(last, k)}>{STEP_INFO[k].label}</option>)}
            </select>
          </Field>
          <Button disabled={running || recipe.steps.length >= MAX_STEPS} onClick={() => { edit({ steps: [...recipe.steps, makeStep(adding)] }); setSay(`${STEP_INFO[adding].label} added as step ${recipe.steps.length + 1}.`); }}>Add step</Button>
        </Row>
        <Field label="Output file names" htmlFor="flow-pattern" hint="{name} is the original name, {n} the photo’s number. The extension follows the format.">
          <input id="flow-pattern" value={recipe.output.pattern} maxLength={100} disabled={running} placeholder={DEFAULT_PATTERN} onChange={(e) => edit({ output: { pattern: e.target.value } })} />
        </Field>
        <Note>{detailsSummary(recipe.steps)}</Note>
      </Panel>

      <Dropzone sample="photos" accept="image/*" onFiles={addFiles}>{items.length ? <>{items.length} photo{items.length === 1 ? '' : 's'}: drop more, or <u>browse</u></> : <>Drop photos here, or <u>browse</u>. They stay on your device.</>}</Dropzone>
      {error && <ErrorText>{error}</ErrorText>}

      {items.length > 0 && (
        <Panel className="stack">
          <Row>
            {running
              ? <Button variant="primary" onClick={() => abort.current?.abort()}>Cancel</Button>
              : <Button variant="primary" disabled={!recipe.steps.length} onClick={run}>Run on {items.length} photo{items.length === 1 ? '' : 's'}</Button>}
            {results.length > 0 && !running && <Button onClick={downloadAll}>{results.length === 1 ? 'Download' : `Download all (ZIP)`}</Button>}
            <Button variant="ghost" disabled={running} onClick={() => { setItems([]); setSay(''); }}>Clear photos</Button>
          </Row>
          {(running || finished > 0) && (
            <div>
              <label htmlFor="flow-progress">{finished} of {items.length} finished</label>
              <progress id="flow-progress" max={items.length} value={finished} />
            </div>
          )}
          {results.length > 0 && <p className="small">{formatBytes(totalIn)} → <b>{formatBytes(totalOut)}</b> for {results.length} photo{results.length === 1 ? '' : 's'}</p>}
          <table className="list">
            <thead><tr><th>Photo</th><th>Before</th><th>Result</th><th></th></tr></thead>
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
                    {it.s.state === 'done' && <span className="break">{nameOf(i)} · {it.s.result.width}×{it.s.result.height} · {formatBytes(it.s.result.blob.size)}</span>}
                  </td>
                  <td className="u-ws-nowrap">
                    {it.s.state === 'done' && <Button compact onClick={() => { const r = it.s.state === 'done' ? it.s.result : null; if (r) downloadBlob(r.blob, nameOf(i) ?? r.name); }} aria-label={`Download ${nameOf(i)}`}>Download</Button>}{' '}
                    <Button variant="ghost" compact disabled={running} onClick={() => setItems((cur) => cur.filter((_, j) => j !== i))} aria-label={`Remove ${it.file.name}`}>✕</Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      )}
      <p className="sr-only" role="status" aria-live="polite">{say}</p>
      {say && <p className="muted small" aria-hidden>{say}</p>}
    </Stack>
  );
}
