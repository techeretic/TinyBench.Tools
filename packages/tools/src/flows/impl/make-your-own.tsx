// Make your own flow (#53): chain steps from any offline tools (images, PDF, text) into one flow,
// save it in this browser, and run it on many files. Recipes and checks: lib/own-flow.ts.
// Running: lib/own-flow-run.ts. Design: docs/flows.md.
// For now the steps are image, PDF and text ones. Nothing here uses the network or the site it
// runs on, so a self-hosted copy works the same.
// The Protect password is typed only when Run is pressed; it is never in a recipe or a share link.
import { useEffect, useMemo, useRef, useState } from 'react';
import SortableList from '../../components/SortableList';
import { downloadBlob, Dropzone, formatBytes, MARKS, tu } from '../../components/ui';
import { Button, ErrorText, Field, Note, Panel, Row, Stack } from '../../components/ds';
import {
  DEFAULT_PATTERN, GROUPS, MAX_STEPS, STEP_IO, STEP_KINDS, blank, canAdd, chainError, dataName, decodeShare, deleteRecipe, encodeShare,
  flowSummary, groupName, groupOf, inputOf, limitsFor, loadSaved, makeStep, needsPassword, openRecipe, outputOf, parseRecipe, recipeJson,
  saveRecipe, savedAs, starters, stepAbout, stepIo, stepName, type Recipe, type Step, type StepKind,
} from '../../lib/own-flow';
import { accepts, runFlow, zipResults, type Failure, type OwnResult, type Progress } from '../../lib/own-flow-run';
import { fileSlug, namedInLink, tf } from '../../lib/flow-words';
import OwnStepOptions from '../steps/own-step-options';
import { messages } from '../../i18n';
import en from '../../i18n/en/make-your-own';

const t = messages('make-your-own', en);

const store = () => { try { return window.localStorage; } catch { return null; } };
const copy = (r: Recipe): Recipe => parseRecipe(recipeJson(r));
const ACCEPT = { image: 'image/*', pdf: 'application/pdf,.pdf', text: 'text/*,.txt,.md,.csv,.tsv,.json,.xml,.yaml,.yml,.log,.html,.css,.sql' } as const; // text-ok: kinds of files
const DROP = { image: 'dropImage', pdf: 'dropPdf', text: 'dropText' } as const; // text-ok: names of messages

export default function MakeYourOwn() {
  const ready = useMemo(starters, []);
  const [recipe, setRecipe] = useState<Recipe>(blank);
  const [saved, setSaved] = useState<Recipe[]>([]);
  const [adding, setAdding] = useState<StepKind>('image.resize');
  const [files, setFiles] = useState<File[]>([]);
  const [results, setResults] = useState<OwnResult[]>([]);
  const [failures, setFailures] = useState<Failure[]>([]);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [running, setRunning] = useState(false);
  const [say, setSay] = useState('');
  /** What just happened, for everyone. The same words twice in a row get an unseen mark, or a screen reader says them once. */
  const tell = (text: string) => setSay((cur) => (text && cur === text ? `${text}\u200B` : text));
  const [error, setError] = useState('');
  const [password, setPassword] = useState('');
  /** A second press that is asked for: saving over another flow, deleting one. */
  const [ask, setAsk] = useState<{ what: 'save' | 'delete'; name: string } | null>(null);
  /** The saved flow that is open, by name: saving it again needs no second press. */
  const opened = useRef('');
  /** Changes since the flow was opened or saved, and another flow waiting for a yes to replace them. */
  const dirty = useRef(false);
  const stepCount = useRef(0);
  const [waiting, setWaiting] = useState<{ r: Recipe; said: string; opened: string } | null>(null);
  const abort = useRef<AbortController | null>(null);
  const importer = useRef<HTMLInputElement>(null);

  // Saved flows, and a flow from a link: a shared one (#r=…) or one saved here (#open=…, from the Flows page).
  useEffect(() => {
    const mine = loadSaved(store());
    setSaved(mine);
    const fromLink = () => {
      try {
        const shared = decodeShare(location.hash);
        if (shared) { open(shared, t('loadedShared', { name: shared.name })); return; }
        const name = namedInLink(location.hash);
        if (!name) return;
        const r = loadSaved(store()).find((x) => x.name === name || recipeJson(x).name === name); // a ready-made name is saved in English
        if (r) open(copy(r), tf('loaded', { name }), r.name); else setError(tf('notSaved', { name }));
      } catch (e) { setError((e as Error).message); }
    };
    fromLink();
    addEventListener('hashchange', fromLink);
    return () => { removeEventListener('hashchange', fromLink); abort.current?.abort(); };
  }, []);

  const clearRun = () => { setResults([]); setFailures([]); setProgress(null); };
  const edit = (r: Partial<Recipe>) => {
    // A flow that now takes another kind of file can't keep the files that were dropped for the old one.
    if (r.steps && inputOf(r.steps) !== inputOf(recipe.steps)) setFiles([]);
    setRecipe((cur) => ({ ...cur, ...r }));
    dirty.current = true;
    clearRun();
  };
  /** Another recipe (a link, a file): what an earlier one made, or is still making, must not be offered as its result. */
  const load = (r: Recipe) => { abort.current?.abort(); abort.current = null; setRunning(false); setFiles((cur) => (cur.every((f) => accepts(inputOf(r.steps) ?? 'image', f)) && r.steps.length ? cur : [])); setRecipe(r); clearRun(); setPassword(''); setAsk(null); setWaiting(null); opened.current = ''; dirty.current = false; setError(''); };
  /** Opens another flow. One with unsaved changes is not replaced without a yes. */
  const open = (r: Recipe, said: string, savedName = '') => {
    if (dirty.current && stepCount.current > 0) { setWaiting({ r, said, opened: savedName }); tell(t('unsaved', { name: r.name })); return; }
    load(r); opened.current = savedName; tell(said);
  };
  const openWaiting = () => { if (!waiting) return; const w = waiting; load(w.r); opened.current = w.opened; tell(w.said); };
  const label = (s: Step) => stepName(s.kind);

  stepCount.current = recipe.steps.length;
  const input = inputOf(recipe.steps);
  const broken = useMemo(() => chainError(recipe.steps), [recipe.steps]);
  const withPassword = needsPassword(recipe.steps);
  const limits = limitsFor(recipe.steps);

  const addFiles = (dropped: File[]) => {
    if (!input || running) return; // a run works on the files it started with
    const fit = dropped.filter((f) => accepts(input, f));
    const next = [...files, ...fit];
    if (next.length > limits.files) { setError(t('tooMany', { n: limits.files })); return; }
    if (next.reduce((sum, f) => sum + f.size, 0) > limits.bytes) { setError(t('tooBig', { size: formatBytes(limits.bytes) })); return; }
    setError(fit.length < dropped.length ? t('leftOut', { n: dropped.length - fit.length }) : '');
    setFiles(next);
    clearRun();
  };

  const run = async () => {
    if (!files.length || !recipe.steps.length || broken) return;
    if (withPassword && !password) { setError(t('needsPassword')); return; }
    const ctl = new AbortController();
    abort.current = ctl;
    setRunning(true); setError(''); setResults([]); setFailures([]); setProgress(null);
    tell(t('running', { name: recipe.name, n: files.length }));
    try {
      const out = await runFlow(files, recipe, (p) => { if (abort.current === ctl) setProgress(p); }, ctl.signal, password);
      if (abort.current !== ctl) return; // another recipe was loaded meanwhile
      setResults(out.results); setFailures(out.failures);
      tell(out.failures.length ? t('finishedFailed', { n: out.results.length, failed: out.failures.length }) : t('finished', { n: out.results.length }));
    } catch (e) {
      if (abort.current !== ctl) return;
      if ((e as Error).name === 'AbortError') tell(t('cancelled')); else { setError((e as Error).message || tf('cannotProcess')); tell(''); }
    }
    setPassword(''); // the password lives only for this run
    setProgress(null);
    setRunning(false);
    abort.current = null;
  };

  const downloadAll = async () => {
    try {
      if (results.length === 1) downloadBlob(results[0].blob, results[0].name);
      else downloadBlob(await zipResults(results), `${fileSlug(recipe.name) || t('zipFile')}.zip`);
    } catch { setError(tf('cannotProcess')); }
  };

  const save = () => {
    const s = store();
    const r = copy(recipe); // checked, so an empty name gets one
    // Every new flow starts with the same name, so saving must not quietly replace another one.
    const other = savedAs(saved, r.name);
    if (other && other.name.toLowerCase() !== opened.current.toLowerCase() && !(ask?.what === 'save' && ask.name === r.name)) {
      setAsk({ what: 'save', name: r.name }); tell(t('nameTaken', { name: other.name, button: tf('save') })); return;
    }
    try {
      if (!s) throw new Error();
      setSaved(saveRecipe(s, r));
    } catch { setError(tf('cannotSave')); return; } // storage is off or full
    opened.current = r.name; dirty.current = false; setAsk(null);
    setRecipe((cur) => ({ ...cur, name: r.name })); setError(''); tell(tf('saved', { name: r.name }));
  };
  const exportJson = () => downloadBlob(new Blob([JSON.stringify(recipeJson(recipe), null, 2)], { type: 'application/json' }), `${fileSlug(recipe.name) || t('zipFile')}.flow.json`);
  const importJson = async (f: File) => {
    try { const r = openRecipe(JSON.parse(await f.text())); open(r, tf('imported', { name: r.name, n: r.steps.length })); }
    catch (e) { setError(e instanceof SyntaxError ? tf('notJson') : (e as Error).message); }
  };
  const share = async () => {
    const url = `${location.origin}${location.pathname}#${encodeShare(recipe)}`;
    try { await navigator.clipboard.writeText(url); tell(tf('shared')); }
    catch { tell(tf('shareLink', { url })); }
  };
  const pick = (value: string) => {
    if (!value) return;
    const [where, n] = value.split(':');
    const r = (where === 'starter' ? ready : saved)[Number(n)];
    if (r) open(copy(r), tf('loaded', { name: r.name }), where === 'starter' ? '' : r.name);
  };
  const remove = () => {
    const s = store();
    const mine = savedAs(saved, recipe.name);
    if (!s || !mine) return;
    if (!(ask?.what === 'delete' && ask.name === mine.name)) { setAsk({ what: 'delete', name: mine.name }); tell(t('askDelete', { name: mine.name, button: tf('deleteSaved') })); return; }
    try { setSaved(deleteRecipe(s, mine.name)); } catch { setError(tf('cannotSave')); return; }
    setAsk(null); opened.current = '';
    // A link to it (#open=…) would say it isn't saved on the next load.
    if (namedInLink(location.hash)) history.replaceState(null, '', location.pathname + location.search);
    tell(tf('deleted', { name: mine.name }));
  };

  const last = recipe.steps.length ? recipe.steps[recipe.steps.length - 1].kind : null;
  // The step to add: the one picked if it can follow, else the first that can.
  const choice = canAdd(recipe.steps, adding) ? adding : STEP_KINDS.find((k) => canAdd(recipe.steps, k)) ?? adding;
  const choiceOk = canAdd(recipe.steps, choice);
  const isSaved = !!savedAs(saved, recipe.name);
  const summary = useMemo(() => flowSummary(recipe.steps), [recipe.steps]);
  const canShare = recipe.steps.length > 0 && !broken;
  const totalOut = results.reduce((sum, r) => sum + r.blob.size, 0);
  const totalIn = files.reduce((sum, f) => sum + f.size, 0);

  return (
    <Stack>
      <Panel className="stack">
        <Row>
          <Field label={tf('name')} htmlFor="flow-name"><input id="flow-name" value={recipe.name} maxLength={80} disabled={running} onChange={(e) => { setAsk(null); dirty.current = true; setRecipe((cur) => ({ ...cur, name: e.target.value })); }} /></Field>
          <Field label={tf('load')} htmlFor="flow-load">
            <select id="flow-load" value="" onChange={(e) => pick(e.target.value)} disabled={running}>
              <option value="">{tf('choose')}</option>
              <optgroup label={tf('starters')}>{ready.map((r, i) => <option key={r.name} value={`starter:${i}`}>{r.name}</option>)}</optgroup>
              {saved.length > 0 && <optgroup label={tf('onDevice')}>{saved.map((r, i) => <option key={r.name} value={`saved:${i}`}>{r.name}</option>)}</optgroup>}
            </select>
          </Field>
        </Row>
        <Row>
          <Button onClick={save} disabled={running || !canShare}>{tf('save')}</Button>
          {isSaved && <Button variant="ghost" onClick={remove} disabled={running}>{tf('deleteSaved')}</Button>}
          <Button onClick={exportJson} disabled={!canShare}>{tf('export')}</Button>
          <Button onClick={() => importer.current?.click()} disabled={running}>{tf('import')}</Button>
          <input ref={importer} type="file" accept=".json,application/json" hidden aria-label={tf('importLabel')} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) importJson(f); }} />
          <Button onClick={share} disabled={!canShare}>{tf('share')}</Button>
        </Row>
        {waiting && (
          <Note data-testid="flow-unsaved">
            {t('unsaved', { name: waiting.r.name })}{' '}
            <Button compact onClick={openWaiting}>{t('openAnyway')}</Button>{' '}
            <Button compact variant="ghost" onClick={() => { setWaiting(null); tell(''); }}>{t('keepMine')}</Button>
          </Note>
        )}
        {ask && <Note data-testid="flow-ask">{ask.what === 'save' ? t('nameTaken', { name: savedAs(saved, ask.name)?.name ?? ask.name, button: tf('save') }) : t('askDelete', { name: ask.name, button: tf('deleteSaved') })}</Note>}
      </Panel>

      <Panel className="stack">
        <h2 className="h3">{tf('steps')}</h2>
        {recipe.steps.length === 0 && <Note>{t('startHere')}</Note>}
        <div className="flow-steps">
          <SortableList
            items={recipe.steps}
            getKey={(s) => s.id}
            disabled={running}
            label={label}
            onChange={(steps) => edit({ steps })}
            onMove={(s, to) => tell(tf('moved', { step: label(s), to: to + 1, total: recipe.steps.length }))}
            render={(s, i) => (
              <fieldset className="flow-step" disabled={running}>
                <legend><b>{i + 1}. {label(s)}</b> <span className="flow-io">{stepIo(s.kind)}</span> <span className="muted small">{stepAbout(s.kind)}</span></legend>
                <OwnStepOptions step={s} onChange={(n) => edit({ steps: recipe.steps.map((x) => (x.id === n.id ? n : x)) })} />
              </fieldset>
            )}
          />
        </div>
        {broken && <ErrorText>{broken}</ErrorText>}
        <Row>
          <Field label={tf('addLabel')} htmlFor="flow-add">
            <select id="flow-add" value={choice} onChange={(e) => setAdding(e.target.value as StepKind)} disabled={!choiceOk}>
              {GROUPS.map((g) => (
                <optgroup key={g} label={groupName(g)}>
                  {STEP_KINDS.filter((k) => groupOf(k) === g).map((k) => <option key={k} value={k} disabled={!canAdd(recipe.steps, k)}>{stepName(k)}</option>)}
                </optgroup>
              ))}
            </select>
          </Field>
          <Button disabled={running || !choiceOk || recipe.steps.length >= MAX_STEPS} onClick={() => { edit({ steps: [...recipe.steps, makeStep(choice)] }); tell(tf('added', { step: stepName(choice), at: recipe.steps.length + 1 })); }}>{tf('add')}</Button>
        </Row>
        {last && !broken && (choiceOk
          ? <Note data-testid="flow-next">{t('nextGets', { step: stepName(last), gives: dataName(STEP_IO[last].out) })}</Note>
          : <Note data-testid="flow-next">{t('nothingFollows', { step: stepName(last) })}</Note>)}
        <Field label={tf('pattern')} htmlFor="flow-pattern" hint={t('patternHint', { name: '{name}', n: '{n}' })}>
          <input id="flow-pattern" value={recipe.output.pattern} maxLength={100} disabled={running} placeholder={DEFAULT_PATTERN} onChange={(e) => edit({ output: { pattern: e.target.value } })} />
        </Field>
        {summary && <Note>{summary}</Note>}
      </Panel>

      {input && (
        <Dropzone key={input} sample={input === 'image' ? 'photos' : input === 'pdf' ? 'pdf' : undefined} accept={ACCEPT[input]} onFiles={addFiles}>
          {files.length ? t.rich('dropMore', MARKS, { n: files.length }) : t.rich(DROP[input], MARKS)}
        </Dropzone>
      )}
      {error && <ErrorText>{error}</ErrorText>}

      {files.length > 0 && (
        <Panel className="stack">
          {withPassword && !running && (
            <Field label={t('password')} htmlFor="flow-password" hint={`${t('passwordHint')} ${t('protectOffline')}`}>
              <input id="flow-password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </Field>
          )}
          <Row>
            {running
              ? <Button variant="primary" onClick={() => abort.current?.abort()}>{tu('cancel')}</Button>
              : <Button variant="primary" disabled={!recipe.steps.length || !!broken || (withPassword && !password)} onClick={run}>{t('run', { n: files.length })}</Button>}
            {results.length > 0 && !running && <Button onClick={downloadAll}>{tu(results.length === 1 ? 'download' : 'downloadZip')}</Button>}
            <Button variant="ghost" disabled={running} onClick={() => { setFiles([]); clearRun(); tell(''); }}>{t('clear')}</Button>
          </Row>
          {running && progress && (
            <div>
              <label htmlFor="flow-progress">{t('stepProgress', { step: progress.step, steps: progress.steps, name: progress.name })} · {tf('progress', { done: progress.done, total: progress.total })}</label>
              <progress id="flow-progress" max={progress.steps * 100} value={(progress.step - 1) * 100 + (progress.total ? Math.round((progress.done / progress.total) * 100) : 0)} />
            </div>
          )}
          <table className="list flow-files">
            <thead><tr><th>{t('file')}</th><th>{tf('before')}</th><th><span className="sr-only">{tu('remove')}</span></th></tr></thead>
            <tbody>
              {files.map((f, i) => (
                <tr key={i}>
                  <td className="break">{f.name}</td>
                  <td>{formatBytes(f.size)}</td>
                  <td className="u-ws-nowrap">
                    <Button variant="ghost" compact disabled={running} onClick={() => { setFiles((cur) => cur.filter((_, j) => j !== i)); clearRun(); }} aria-label={tu('removeItem', { item: f.name })}>✕</Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {results.length > 0 && (
            <div data-testid="flow-results">
              <h3 className="h3">{t('results', { n: results.length })}{outputOf(recipe.steps) ? ` · ${dataName(outputOf(recipe.steps)!)}` : ''} · <span className="muted small">{formatBytes(totalIn)} → {formatBytes(totalOut)}</span></h3>
              <ul className="list">
                {results.map((r) => (
                  <li key={r.name}>
                    <span className="break">{r.name}</span> · {formatBytes(r.blob.size)}{' '}
                    <Button compact onClick={() => downloadBlob(r.blob, r.name)} aria-label={tu('downloadAs', { format: r.name })}>{tu('download')}</Button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {failures.length > 0 && (
            <div data-testid="flow-failures">
              <h3 className="h3">{t('failed')}</h3>
              <ul className="list">
                {failures.map((f, i) => <li key={i}><span className="break">{f.name}</span>: <span className="error">{f.error}</span></li>)}
              </ul>
            </div>
          )}
        </Panel>
      )}
      <p className="sr-only" role="status" aria-live="polite">{say}</p>
      {say && <p className="muted small break" aria-hidden>{say}</p>}
    </Stack>
  );
}
