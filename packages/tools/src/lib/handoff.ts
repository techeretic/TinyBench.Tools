// Files kept between pages of the same site (TOOL-103). A site's "drop a file" page keeps the
// dropped files for 10 minutes; choosing a tool hands them to that tool, whose Dropzone (or, for
// text tools, first text box) opens them, so nobody drops the same file twice. Within the 10
// minutes the user can come back and send the same files to another tool.
// Storage is this browser's IndexedDB: nothing is uploaded. After 10 minutes the files are
// deleted by the next call to any function here (sites call purgeExpiredFiles on every page,
// and a page that shows the files deletes them on time), or by clearKeptFiles().
// Files a tool sends with openInTool (a recording, say) are deleted as soon as they're opened.

const DB = 'tools-handoff';
const STORE = 'files';
const KEY = 'kept';
/** How long dropped files are kept, in ms. */
export const KEEP_MS = 10 * 60 * 1000;

interface Entry { files: File[]; at: number; target: string | null; /** Delete when opened. */ once?: boolean }
export interface KeptFiles { files: File[]; at: number; expiresAt: number }

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** Runs `fn` on the stored entry inside one transaction; an expired entry is deleted first. */
async function withEntry<T>(fn: (e: Entry | undefined, put: (e: Entry | null) => void) => T): Promise<T> {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    const st = tx.objectStore(STORE);
    const req = st.get(KEY);
    let out: T;
    req.onsuccess = () => {
      let e = req.result as Entry | undefined;
      if (e && Date.now() - e.at >= KEEP_MS) { st.delete(KEY); e = undefined; }
      out = fn(e, (next) => (next ? st.put(next, KEY) : st.delete(KEY)));
    };
    tx.oncomplete = () => { db.close(); resolve(out); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}

const safe = async <T>(p: () => Promise<T>, fallback: T) => { try { return await p(); } catch { return fallback; } };

/** Keeps dropped files for KEEP_MS (replacing any kept before), not yet handed to a tool. */
export async function keepFiles(files: File[]): Promise<void> {
  if (!files.length) return;
  await withEntry((_, put) => put({ files, at: Date.now(), target: null }));
}

/** The kept files and when they expire, or null. Deletes them if they've expired. */
export const keptFiles = (): Promise<KeptFiles | null> =>
  safe(() => withEntry((e) => (e ? { files: e.files, at: e.at, expiresAt: e.at + KEEP_MS } : null)), null);

/** Hands the kept files to the tool `slug`: its page opens them once. False if none are kept. */
export const handOffTo = (slug: string): Promise<boolean> =>
  safe(() => withEntry((e, put) => { if (!e) return false; put({ ...e, target: slug }); return true; }), false);

/** Keeps `files` and hands them to `slug` in one step. With `once`, they're deleted when it opens them. */
export async function handOffFiles(slug: string, files: File[], once = false): Promise<void> {
  if (!files.length) return;
  await withEntry((_, put) => put({ files, at: Date.now(), target: slug, once }));
}

/** True when files were handed to `slug` and haven't been opened yet. */
export const hasHandOff = (slug: string): Promise<boolean> =>
  safe(() => withEntry((e) => e?.target === slug), false);

/** The files handed to `slug`, once; unless sent with `once`, they stay kept for other tools until they expire. */
export const takeHandOff = (slug: string): Promise<File[] | null> =>
  safe(() => withEntry((e, put) => {
    if (!e || e.target !== slug) return null;
    put(e.once ? null : { ...e, target: null });
    return e.files;
  }), null);

/** Deletes kept files that are older than KEEP_MS. Cheap; call it on every page load. */
export const purgeExpiredFiles = (): Promise<void> => safe(() => withEntry(() => undefined), undefined);

/** Deletes the kept files now (for "forget it" and "erase local data" buttons). */
export const clearKeptFiles = (): Promise<void> => safe(() => withEntry((_, put) => put(null)), undefined);

/** Files that can sensibly be read as text, for tools that take text rather than files. */
export const isTextFile = (f: File) =>
  f.type.startsWith('text/') || /json|xml|yaml|javascript|sql|svg/.test(f.type) ||
  /\.(txt|log|md|markdown|csv|tsv|json|ya?ml|sql|svg|xml|html?|css|js|ts)$/i.test(f.name);

/** Hands `files` to the tool `slug` and opens it in a new tab, so this page keeps its state. */
export async function openInTool(slug: string, href: string, files: File[]): Promise<void> {
  const tab = window.open('about:blank', '_blank'); // opened now, while the click still counts
  await handOffFiles(slug, files, true);
  if (tab) tab.location.href = href;
  else location.href = href;
}
