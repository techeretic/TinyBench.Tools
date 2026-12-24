import { useState } from 'react';
import { CopyButton } from '../../components/ui';
import { Checkbox, Fixed, Panel, Row, Stack } from '../../components/ds';
import { messages } from '../../i18n';
import en from '../../i18n/en/chmod-calculator';

const t = messages('chmod-calculator', en);

/** A name as the shell needs it: quotes around spaces, and ./ before a dash, which would start an option. */
function shellPath(p: string) {
  const s = p.startsWith('-') ? `./${p}` : p;
  if (/^[\w@%+=:,./~*?[\]{}-]+$/.test(s)) return s;
  const home = s.startsWith('~/') ? '~/' : ''; // a quoted ~ is just a tilde
  return `${home}'${s.slice(home.length).replace(/'/g, `'\\''`)}'`;
}

const WHO = ['owner', 'group', 'others'] as const;
const PERM = [['read', 4], ['write', 2], ['execute', 1]] as const;
const SPECIAL = [['setuid', 4], ['setgid', 2], ['sticky', 1]] as const;

function symbolic(bits: number[], sp: number) {
  return bits.map((b, i) => {
    let s = (b & 4 ? 'r' : '-') + (b & 2 ? 'w' : '-');
    const x = !!(b & 1);
    const flag = i === 0 ? sp & 4 : i === 1 ? sp & 2 : sp & 1;
    s += flag ? (i === 2 ? (x ? 't' : 'T') : (x ? 's' : 'S')) : (x ? 'x' : '-');
    return s;
  }).join('');
}

function fromSymbolic(s: string): { bits: number[]; sp: number } | null {
  const t = s.trim().replace(/^[-dlbcps]/, (c) => (s.trim().length === 10 ? '' : c));
  if (!/^[r-][w-][xsS-][r-][w-][xsS-][r-][w-][xtT-]$/.test(t)) return null;
  const bits = [0, 1, 2].map((i) => { const g = t.slice(i * 3, i * 3 + 3); return (g[0] === 'r' ? 4 : 0) + (g[1] === 'w' ? 2 : 0) + (/[xst]/.test(g[2]) ? 1 : 0); });
  const sp = (/[sS]/.test(t[2]) ? 4 : 0) + (/[sS]/.test(t[5]) ? 2 : 0) + (/[tT]/.test(t[8]) ? 1 : 0);
  return { bits, sp };
}

const TMP = '/tmp';
const PRESETS = [['644', 'files'], ['755', 'scripts'], ['600', 'privateKeys'], ['700', 'privateFolders'], ['775', 'sharedGroup'], ['1777', 'likeTmp']] as const;

export default function ChmodCalculator() {
  const [bits, setBits] = useState([7, 5, 5]);
  const [sp, setSp] = useState(0);
  const [text, setText] = useState('');
  const [path, setPath] = useState('script.sh');
  const [recursive, setRecursive] = useState(false);

  const octal = (sp ? String(sp) : '') + bits.join('');
  const sym = symbolic(bits, sp);
  const cmd = `chmod ${recursive ? '-R ' : ''}${octal} ${shellPath(path.trim() ? path : t('file'))}`;

  const applyText = (v: string) => {
    setText(v);
    const s = v.trim();
    if (/^[0-7]{3,4}$/.test(s)) {
      const d = s.padStart(4, '0').split('').map(Number);
      setSp(d[0]); setBits(d.slice(1));
      return;
    }
    const r = fromSymbolic(s);
    if (r) { setBits(r.bits); setSp(r.sp); }
  };
  const valid = !text.trim() || /^[0-7]{3,4}$/.test(text.trim()) || !!fromSymbolic(text);
  const toggle = (i: number, v: number) => { setText(''); setBits(bits.map((b, j) => (j === i ? b ^ v : b))); };

  return (
    <Stack>
      <Row>
        <div><label htmlFor="ch-in">{t('input', { examples: '755, 0644, rwxr-xr-x, -rw-r--r--' })}</label><input id="ch-in" type="text" className="mono" value={text} onChange={(e) => applyText(e.target.value)} placeholder="755" spellCheck={false} /></div>
      </Row>
      {!valid && <p className="error">{t('invalid')}</p>}
      <div className="chips flush">
        {PRESETS.map(([o, l]) => <button key={o} type="button" className="chip" onClick={() => applyText(o)}><b className="mono">{o}</b>&nbsp;{t(l, { folder: TMP })}</button>)}
      </div>
      <Panel>
        <table className="list chmod-grid">
          <thead><tr><th></th>{WHO.map((w) => <th key={w}>{t(w)}</th>)}</tr></thead>
          <tbody>
            {PERM.map(([name, v]) => (
              <tr key={name}>
                <td className="muted">{t(name)}</td>
                {WHO.map((w, i) => (
                  <td key={w}><label className="check"><input type="checkbox" checked={!!(bits[i] & v)} onChange={() => toggle(i, v)} aria-label={t('box', { who: t(w), permission: t(name) })} /></label></td>
                ))}
              </tr>
            ))}
            <tr><td className="muted">{t('digit')}</td>{bits.map((b, i) => <td key={i} className="mono"><b>{b}</b></td>)}</tr>
          </tbody>
        </table>
        <Row spaced>
          {SPECIAL.map(([n, v]) => <label key={n} className="check shrink" title={t(n, { folder: TMP })}><input type="checkbox" checked={!!(sp & v)} onChange={() => { setText(''); setSp(sp ^ v); }} /> {n}</label>)}
        </Row>
      </Panel>
      <Panel result>
        <div className="stat-grid">
          <div className="stat"><b className="mono">{octal}</b><span>{t('octal')}</span></div>
          <div className="stat"><b className="mono u-fs-1_1rem">{sym}</b><span>{t('symbolic', { command: 'ls -l' })}</span></div>
        </div>
        <Row className="u-mt-0_6rem-items-end">
          <Fixed width={200}><label htmlFor="ch-path">{t('path')}</label><input id="ch-path" type="text" className="mono" value={path} onChange={(e) => setPath(e.target.value)} /></Fixed>
          <Checkbox atInput label={t('recursive', { option: '-R' })} checked={recursive} onChange={(e) => setRecursive(e.target.checked)} />
        </Row>
        <Row className="u-mt-0_6rem-items-center">
          <code className="output u-flex-1">{cmd}</code>
          <span className="shrink"><CopyButton text={cmd} /></span>
        </Row>
      </Panel>
    </Stack>
  );
}
