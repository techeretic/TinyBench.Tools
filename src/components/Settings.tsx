import { useEffect, useRef, useState } from 'react';
import { toolBySlug, type ToolMeta } from '@pshetye/tools';
import { Segmented, downloadBlob, formatBytes } from '@pshetye/tools/components/ui';
import {
  SCHEME, getFavorites, getRecent, clearFavorites, clearRecent, rememberRecent, setRememberRecent,
  toolKeys, bytesOf, removeKeys, siteKeys, exportData, importData, onPersonalChange,
} from '../../design-system/components/personal';
import { toolHref } from '../../design-system/components/links';
import { clearKeptFiles } from '@pshetye/tools/lib/handoff';
import { listSavedModels, deleteModel, clearModels, onModelsChange, modelSource, modelSpec, type SavedModel } from '@pshetye/tools/lib/ai-models';

type SchemeChoice = 'light' | 'dark' | 'system';
interface Offline { have: number; total: number; bytes: number }

/** Asks the service worker how much of the site is saved for offline use. null = no worker yet. */
async function offlineStatus(): Promise<Offline | null> {
  const sw = (await navigator.serviceWorker?.getRegistration())?.active;
  if (!sw) return null;
  return new Promise((resolve) => {
    const t = setTimeout(() => { navigator.serviceWorker.removeEventListener('message', on); resolve(null); }, 4000);
    const on = (e: MessageEvent) => {
      if (e.data?.type !== 'tb:offline') return;
      clearTimeout(t);
      navigator.serviceWorker.removeEventListener('message', on);
      resolve({ have: e.data.have, total: e.data.total, bytes: e.data.bytes });
    };
    navigator.serviceWorker.addEventListener('message', on);
    sw.postMessage('status');
  });
}

/** "pa:api:history" → the tool it belongs to, when the key names one. */
function keyLabel(k: string) {
  const id = k.replace(/^pa:|^tb-/, '').split(/[:-]/)[0];
  const t = [...toolBySlug.values()].find((x) => x.slug === id || x.slug.startsWith(id + '-') || x.slug.endsWith('-' + id));
  return t ? `${t.name} · ${k}` : k;
}

export default function Settings() {
  const [, tick] = useState(0);
  const [scheme, setScheme] = useState<SchemeChoice>('system');
  const [offline, setOffline] = useState<Offline | null | 'loading'>('loading');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirmErase, setConfirmErase] = useState(false);
  const [models, setModels] = useState<SavedModel[] | null>(null);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const s = localStorage.getItem(SCHEME);
    setScheme(s === 'light' || s === 'dark' ? s : 'system');
    const off = onPersonalChange(() => tick((n) => n + 1));
    offlineStatus().then(setOffline);
    const loadModels = () => { listSavedModels().then(setModels); };
    loadModels();
    const offModels = onModelsChange(loadModels);
    return () => { off(); offModels(); };
  }, []);

  const applyScheme = (c: SchemeChoice) => {
    setScheme(c);
    try { if (c === 'system') localStorage.removeItem(SCHEME); else localStorage.setItem(SCHEME, c); } catch { /* blocked */ }
    document.documentElement.dataset.scheme = c === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : c;
    window.dispatchEvent(new Event('tb:scheme'));
  };

  const pick = (s: string[]) => s.map((x) => toolBySlug.get(x)).filter((t): t is ToolMeta => !!t);
  const favs = pick(getFavorites());
  const recent = pick(getRecent());
  const saved = toolKeys();
  const remember = rememberRecent();

  const onImport = async (f?: File) => {
    if (!f) return;
    try {
      const n = importData(JSON.parse(await f.text()));
      setMsg({ ok: true, text: `Restored ${n} ${n === 1 ? 'item' : 'items'}.` });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof SyntaxError ? 'That file is not valid JSON.' : (e as Error).message });
    }
    if (file.current) file.current.value = '';
  };

  const eraseAll = async () => {
    removeKeys(siteKeys());
    await clearKeptFiles(); // a file dropped on the home page (TOOL-103)
    await clearModels(); // downloaded AI models (TOOL-106)
    if ('caches' in window) for (const k of await caches.keys()) await caches.delete(k);
    setConfirmErase(false);
    setScheme('system');
    applyScheme('system');
    setMsg({ ok: true, text: 'Everything this site stored in this browser is erased.' });
    setOffline(null);
  };

  return (
    <div className="tb-settings">
      <section className="tb-set" aria-labelledby="set-look">
        <h2 id="set-look" className="tb-display sm">Look</h2>
        <div><Segmented<SchemeChoice> value={scheme} onChange={applyScheme} options={[{ value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }, { value: 'system', label: 'Match system' }]} /></div>
      </section>

      <section className="tb-set" aria-labelledby="set-fav">
        <h2 id="set-fav" className="tb-display sm">Favorites</h2>
        {favs.length ? (
          <>
            <p>{favs.map((t, i) => <span key={t.slug}>{i > 0 && ', '}<a href={toolHref(t.slug)}>{t.name}</a></span>)}</p>
            <button type="button" className="btn" onClick={clearFavorites}>Clear favorites</button>
          </>
        ) : <p className="muted">None yet. Press Favorite on any tool and it shows at the top of the side panel and on the home page.</p>}
      </section>

      <section className="tb-set" aria-labelledby="set-recent">
        <h2 id="set-recent" className="tb-display sm">Recently used</h2>
        <label className="check"><input type="checkbox" checked={remember} onChange={(e) => setRememberRecent(e.target.checked)} /> Remember the tools I open</label>
        {remember && (recent.length
          ? <><p>{recent.map((t, i) => <span key={t.slug}>{i > 0 && ', '}<a href={toolHref(t.slug)}>{t.name}</a></span>)}</p><button type="button" className="btn" onClick={clearRecent}>Clear history</button></>
          : <p className="muted">Nothing yet.</p>)}
      </section>

      <section className="tb-set" aria-labelledby="set-offline">
        <h2 id="set-offline" className="tb-display sm">Offline copy</h2>
        {offline === 'loading' ? <p className="muted">Checking…</p>
          : offline === null ? <p className="muted">Not set up in this browser yet. It's saved automatically after your first visit, then the tools work without a connection. AI tools and a few others also need a one-time download, the first time you use them.</p>
          : <>
              <p><b>{offline.have === offline.total ? 'The whole site is saved for offline use.' : `${offline.have} of ${offline.total} files saved.`}</b> The full copy is {formatBytes(offline.bytes)}.</p>
              {offline.have < offline.total && <button type="button" className="btn" onClick={async () => { (await navigator.serviceWorker.getRegistration())?.active?.postMessage('warm'); setTimeout(() => offlineStatus().then(setOffline), 3000); }}>Save the rest now</button>}
            </>}
      </section>

      <section className="tb-set" aria-labelledby="set-data">
        <h2 id="set-data" className="tb-display sm">Saved by tools</h2>
        {saved.length ? (
          <table className="list">
            <thead><tr><th>What</th><th className="num">Size</th><th><span className="visually-hidden">Remove</span></th></tr></thead>
            <tbody>
              {saved.map((k) => (
                <tr key={k}><td>{keyLabel(k)}</td><td className="num">{formatBytes(bytesOf([k]))}</td>
                  <td className="num"><button type="button" className="btn ghost" aria-label={`Remove ${k}`} onClick={() => removeKeys([k])}>Remove</button></td></tr>
              ))}
            </tbody>
          </table>
        ) : <p className="muted">No tool has saved anything. Some do, for example a Markdown draft, invoice details or API requests, so they're there next time.</p>}
      </section>

      <section className="tb-set" aria-labelledby="set-models">
        <h2 id="set-models" className="tb-display sm">Downloaded AI models</h2>
        {models === null ? <p className="muted">Checking…</p> : models.length ? (
          <table className="list">
            <thead><tr><th>Model</th><th className="num">Size</th><th><span className="visually-hidden">Delete</span></th></tr></thead>
            <tbody>
              {models.map((m) => (
                <tr key={m.id}><td>{m.name[0].toUpperCase() + m.name.slice(1)}{(() => {
                  const src = modelSpec(m.id) && modelSource(modelSpec(m.id)!);
                  return src && <><br /><span className="muted small"><a href={src.url} target="_blank" rel="noopener noreferrer">{src.name}</a> · {src.license} · version {src.version}</span></>;
                })()}</td><td className="num">{formatBytes(m.bytes)}</td>
                  <td className="num"><button type="button" className="btn ghost" aria-label={`Delete the ${m.name}`} onClick={() => deleteModel(m.id)}>Delete</button></td></tr>
              ))}
            </tbody>
          </table>
        ) : <p className="muted">None. AI tools download their model the first time you use them, after you press Download, and keep it here so they work offline.</p>}
      </section>

      <section className="tb-set" aria-labelledby="set-backup">
        <h2 id="set-backup" className="tb-display sm">Back up and move</h2>
        <p>Download your favorites, history and tool data as a file, and restore it in another browser.</p>
        <div className="row">
          <button type="button" className="btn" onClick={() => downloadBlob(new Blob([JSON.stringify(exportData(), null, 2)], { type: 'application/json' }), 'tinybench-backup.json')}>Download backup</button>
          <button type="button" className="btn" onClick={() => file.current?.click()}>Restore from a file</button>
          <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => onImport(e.target.files?.[0])} />
        </div>
      </section>

      <section className="tb-set" aria-labelledby="set-erase">
        <h2 id="set-erase" className="tb-display sm">Erase everything</h2>
        <p>Removes favorites, history, tool data, downloaded AI models, your light or dark choice and the offline copy from this browser. Nothing else is affected: nothing was ever stored anywhere else.</p>
        {!confirmErase
          ? <button type="button" className="btn" onClick={() => setConfirmErase(true)}>Erase all data</button>
          : <div className="row"><button type="button" className="btn tb-solid-danger" onClick={eraseAll}>Yes, erase it all</button><button type="button" className="btn ghost" onClick={() => setConfirmErase(false)}>Cancel</button></div>}
      </section>

      {msg && <p className={msg.ok ? 'ok tb-set-msg' : 'error tb-set-msg'} role="status">{msg.text}</p>}
    </div>
  );
}
