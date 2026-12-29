import { useEffect, useState } from 'react';

interface Place { /** The flow page's name, e.g. "Image Flows". */ name: string; href: string; /** Its localStorage key. */ storage: string }
interface Mine { name: string; made: string; href: string }

/** The names of the flows saved under `key`. What isn't a list of flows gives none. */
function saved(key: string): string[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(list) ? list.flatMap((r) => (r && typeof r.name === 'string' && r.name.trim() && Array.isArray(r.steps) ? [r.name.slice(0, 80).trim()] : [])) : [];
  } catch { return []; }
}

/**
 * The Flows page: the flows this browser has saved (#53), each a link to the page that made it,
 * which opens it by name (#open=…). Nothing is read but localStorage, so it works the same offline
 * and in a self-hosted copy. Renders nothing until there is one. The words come from the page,
 * already in its language.
 */
export default function MyFlows({ title, note, places }: { title: string; note: string; places: Place[] }) {
  const [mine, setMine] = useState<Mine[]>([]);
  useEffect(() => {
    const load = () => setMine(places.flatMap((p) => saved(p.storage).map((name) => ({ name, made: p.name, href: `${p.href}#open=${encodeURIComponent(name)}` }))));
    load();
    addEventListener('storage', load); // saved or deleted in another tab
    addEventListener('pageshow', load); // back from a flow's page
    return () => { removeEventListener('storage', load); removeEventListener('pageshow', load); };
  }, [places]);
  if (!mine.length) return null;
  return (
    <section className="tb-my-flows" aria-labelledby="my-flows" data-testid="my-flows">
      <h2 id="my-flows" className="tb-eyebrow">{title}</h2>
      <p className="tb-my-flows-note">{note}</p>
      <ul className="tb-tool-list">
        {mine.map((f) => <li key={f.href}><a href={f.href}><b>{f.name}</b><span>{f.made}</span></a></li>)}
      </ul>
    </section>
  );
}
