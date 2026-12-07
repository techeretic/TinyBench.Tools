// File hand-off between pages of the same site (TOOL-103). A site's "drop a file anywhere"
// page saves the files for one tool, then navigates there; that tool's Dropzone (or, for text
// tools, its first text box) picks them up, so the user doesn't drop the file twice.
// Files go to this browser's IndexedDB only: nothing is uploaded. A hand-off is deleted as
// soon as it's taken, and ignored (and deleted) after 10 minutes.

const DB = 'tools-handoff';
const STORE = 'files';
const MAX_AGE = 10 * 60 * 1000;

interface Entry { files: File[]; at: number }

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => { db.close(); resolve(req ? req.result : undefined); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}

/** Saves files for the tool `slug` to pick up on its page. Resolves once they're stored. */
export async function handOffFiles(slug: string, files: File[]): Promise<void> {
  if (!files.length) return;
  await run('readwrite', (s) => { s.clear(); s.put({ files, at: Date.now() } satisfies Entry, slug); });
}

/** True when files are waiting for `slug` (and still fresh). Doesn't take them. */
export async function hasHandOff(slug: string): Promise<boolean> {
  try {
    const e = (await run<Entry>('readonly', (s) => s.get(slug))) as Entry | undefined;
    return !!e && Date.now() - e.at < MAX_AGE;
  } catch { return false; }
}

/** Takes (and deletes) the files waiting for `slug`, or null when there are none. */
export async function takeHandOff(slug: string): Promise<File[] | null> {
  try {
    const db = await open();
    const e = await new Promise<Entry | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      const st = tx.objectStore(STORE);
      const req = st.get(slug);
      req.onsuccess = () => { if (req.result) st.delete(slug); };
      tx.oncomplete = () => { db.close(); resolve(req.result as Entry | undefined); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    });
    return e && Date.now() - e.at < MAX_AGE && e.files.length ? e.files : null;
  } catch { return null; }
}

/** Files that can sensibly be read as text, for tools that take text rather than files. */
export const isTextFile = (f: File) =>
  f.type.startsWith('text/') || /json|xml|yaml|javascript|sql|svg/.test(f.type) ||
  /\.(txt|log|md|markdown|csv|tsv|json|ya?ml|sql|svg|xml|html?|css|js|ts)$/i.test(f.name);
