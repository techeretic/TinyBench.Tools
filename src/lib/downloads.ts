// How often the self-host image was downloaded. Updated at build time by scripts/docker-downloads.mjs;
// only tinybench.tools shows it, because the number in a self-hosted copy would stay as old as the copy.
import { toolsConfig } from '@pshetye/tools/config';
import data from '../data/docker-downloads.json';
import { APP, SELF_HOSTED } from './build';
import { REPO_URL } from './repo';

export const SHOW_DOWNLOADS = !APP && !SELF_HOSTED;
export const DOWNLOADS_URL = `${REPO_URL}/pkgs/container/tinybench`;
/** "2,405", as the page's language writes it. */
export const downloads = () => new Intl.NumberFormat(toolsConfig().language, { numberingSystem: 'latn' }).format(data.count);
