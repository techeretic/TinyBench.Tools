import { useEffect, useState } from 'react';
import { isFavorite, toggleFavorite, onPersonalChange } from './personal';
import { t } from './text';

/** Keep a tool. A heart, because the star next to it is the one on GitHub. Favorites show at the top of the side panel and on the home page. */
export default function FavButton({ slug }: { slug: string }) {
  const [on, setOn] = useState(false);
  useEffect(() => { const sync = () => setOn(isFavorite(slug)); sync(); return onPersonalChange(sync); }, [slug]);
  return (
    <button type="button" className={'btn tb-fav' + (on ? ' active' : '')} aria-pressed={on} onClick={() => setOn(toggleFavorite(slug))}>
      <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5 3.8 12a5 5 0 0 1 0-7 4.9 4.9 0 0 1 7 0L12 6.2 13.2 5a4.9 4.9 0 0 1 7 0 5 5 0 0 1 0 7z" fill={on ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinejoin="round" /></svg>
      <span className="tb-fav-label">{on ? t('favorited') : t('favorite')}</span>
    </button>
  );
}
