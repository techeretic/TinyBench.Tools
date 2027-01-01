import { useEffect, useState } from 'react';
import { CHECKED } from '../../../design-system/components/personal';
import { link } from '../../../design-system/components/links';
import { t as shell } from '../../../design-system/components/text';
import { messages } from '@pshetye/tools/i18n';
import en from '../../i18n/en/bench';

const t = messages('bench', en);

/** For whoever set up a self-hosted copy: what it can do, until they close it. Drawn in the browser, which knows about HTTPS. */
export default function CheckCopy({ version, releases, language, models }: { version: string; releases: string; language: string; models: boolean }) {
  const [shown, setShown] = useState(false);
  useEffect(() => { try { setShown(localStorage.getItem(CHECKED) !== '1'); } catch { setShown(true); } }, []);
  if (!shown) return null;
  const hide = () => { try { localStorage.setItem(CHECKED, '1'); } catch { /* blocked */ } setShown(false); };
  const secure = window.isSecureContext;
  return (
    <section className="tb-bench-list" data-testid="check-copy">
      <h2 className="tb-display sm">{t('check')}</h2>
      <dl className="tb-check">
        <div data-ok={secure}><dt>HTTPS</dt><dd>{secure ? t('httpsOn') : t.rich('httpsOff', { how: (c) => <a {...link('/self-host/#https')}>{c}</a> })}</dd></div>
        <div><dt>{t('models')}</dt><dd>{models ? t('modelsIn') : t('modelsOut')}</dd></div>
        {version && <div><dt>{t('version')}</dt><dd>{version} <a href={releases} target="_blank" rel="noopener noreferrer">{t('releases')}</a></dd></div>}
        <div><dt>{shell('language')}</dt><dd><a {...link('/settings/')}>{language}</a></dd></div>
      </dl>
      <button type="button" className="btn" onClick={hide}>{t('hide')}</button>
    </section>
  );
}
