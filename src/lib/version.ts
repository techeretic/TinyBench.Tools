// The version of this copy, for "Check your copy": the release's tag, like 1.9.0. Between releases it
// says how far past the last one it is. Empty without git history.
import { execFileSync } from 'node:child_process';
export const VERSION = (() => {
  try { return execFileSync('git', ['describe', '--tags', '--match', 'v*'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim().replace(/^v/, ''); } catch { return ''; }
})();
