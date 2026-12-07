import { useEffect, useState } from 'react';
import { isFavorite, toggleFavorite, onPersonalChange } from './personal';

/** Star a tool. Favorites show at the top of the side panel and on the home page. */
export default function FavButton({ slug }: { slug: string }) {
  const [on, setOn] = useState(false);
  useEffect(() => { const sync = () => setOn(isFavorite(slug)); sync(); return onPersonalChange(sync); }, [slug]);
  return (
    <button type="button" className={'btn tb-fav' + (on ? ' active' : '')} aria-pressed={on} onClick={() => setOn(toggleFavorite(slug))}>
      <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" fill={on ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinejoin="round" /></svg>
      {on ? 'Favorited' : 'Favorite'}
    </button>
  );
}
