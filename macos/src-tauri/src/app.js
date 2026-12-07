// Added to every TinyBench page inside the macOS app (TOOL-97).
(() => {
  const invoke = (cmd, args) => window.__TAURI_INTERNALS__.invoke(cmd, args);
  window.tbReport = (json) => invoke('probe_result', { json });
  document.documentElement.dataset.app = 'mac';

  // Small notice in the corner, e.g. after a download.
  window.__tbToast = (text, path) => {
    const el = document.createElement('div');
    el.setAttribute('role', 'status');
    el.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:9999;display:flex;gap:12px;align-items:center;' +
      'padding:10px 14px;background:var(--color-text,#111);color:var(--color-bg,#fff);font:14px/1.3 var(--font-sans,system-ui);' +
      'border:2px solid var(--color-text,#111);max-width:420px';
    el.textContent = text;
    if (path) {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = 'Show in Finder';
      b.style.cssText = 'all:unset;cursor:pointer;text-decoration:underline;white-space:nowrap';
      b.onclick = () => invoke('reveal', { path });
      el.append(b);
    }
    document.body.append(el);
    setTimeout(() => el.remove(), 6000);
  };

  // Links to other sites open in the default browser.
  const external = (href) => { try { const u = new URL(href, location.href); return /^https?:$/.test(u.protocol) ? u.href : null; } catch { return null; } };
  document.addEventListener('click', (e) => {
    const a = e.target instanceof Element && e.target.closest('a[href]');
    const url = a && external(a.getAttribute('href'));
    if (url) { e.preventDefault(); invoke('open_external', { url }); }
  }, true);
  const open = window.open;
  window.open = (href, ...rest) => { const url = href && external(String(href)); if (url) { invoke('open_external', { url }); return null; } return open.call(window, href, ...rest); };

  // Files opened from Finder, the Dock or File > Open: hand them to the home page's drop area.
  const TYPES = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp',
    avif: 'image/avif', heic: 'image/heic', svg: 'image/svg+xml', bmp: 'image/bmp', ico: 'image/x-icon', json: 'application/json',
    csv: 'text/csv', tsv: 'text/tab-separated-values', txt: 'text/plain', md: 'text/markdown', html: 'text/html', xml: 'application/xml',
    yaml: 'application/yaml', yml: 'application/yaml', mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm',
    mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', ogg: 'audio/ogg', zip: 'application/zip' };
  async function takeOpened() {
    const list = await invoke('opened_files');
    if (!list.length) return;
    const files = [];
    for (let i = 0; i < list.length; i++) {
      const buf = await invoke('read_opened', { index: i });
      const ext = list[i].name.split('.').pop().toLowerCase();
      files.push(new File([buf], list[i].name, { type: TYPES[ext] ?? '' }));
    }
    await invoke('clear_opened');
    for (let t = 0; t < 100 && !document.querySelector('astro-island:not([ssr]) .tb-drop'); t++) await new Promise((r) => setTimeout(r, 50));
    const drop = document.querySelector('.tb-drop');
    if (!drop) return;
    const dt = new DataTransfer();
    files.forEach((f) => dt.items.add(f));
    drop.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
    if (window.__tbProbe) {
      for (let t = 0; t < 100 && !document.querySelector('.tb-drop-hit'); t++) await new Promise((r) => setTimeout(r, 50));
      window.tbReport(JSON.stringify({ openedFiles: files.map((f) => `${f.name} ${f.size}B ${f.type}`), hit: document.querySelector('.tb-drop-hit')?.innerText.slice(0, 300) ?? null }));
    }
  }
  // Called by the app when files arrive, and on every page load (a file can arrive before the page is ready).
  let taking = false;
  window.__tbCheckOpened = async () => {
    if (taking) return;
    const list = await invoke('opened_files');
    if (!list.length) return;
    if (location.pathname !== '/') { location.href = '/'; return; }
    taking = true;
    try { await takeOpened(); } finally { taking = false; }
  };
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', () => window.__tbCheckOpened());
  else window.__tbCheckOpened();
})();
