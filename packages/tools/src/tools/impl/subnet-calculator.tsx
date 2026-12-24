import { useMemo, useState } from 'react';
import { CopyButton } from '../../components/ui';
import { Fixed, Panel, Row, Stack } from '../../components/ds';
import { messages, number } from '../../i18n';
import en from '../../i18n/en/subnet-calculator';

const t = messages('subnet-calculator', en);

const toInt = (ip: string) => {
  const p = ip.trim().split('.');
  if (p.length !== 4 || p.some((x) => !/^\d{1,3}$/.test(x) || Number(x) > 255)) throw new Error(t('badAddress', { address: ip.trim() }));
  return p.reduce((a, x) => a * 256 + Number(x), 0);
};
const toIp = (n: number) => [24, 16, 8, 0].map((s) => Math.floor(n / 2 ** s) % 256).join('.');
const maskOf = (prefix: number) => (prefix === 0 ? 0 : (0xffffffff - (2 ** (32 - prefix) - 1)) >>> 0);
const bin = (n: number) => n.toString(2).padStart(32, '0').replace(/(.{8})(?!$)/g, '$1.');

function classify(n: number): 'private' | 'loopback' | 'linkLocal' | 'carrier' | 'documentation' | 'benchmarking' | 'multicast' | 'reserved' | 'thisNetwork' | 'public' {
  const a = Math.floor(n / 2 ** 24);
  const b = Math.floor(n / 2 ** 16) % 256;
  if (a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) return 'private';
  if (a === 127) return 'loopback';
  if (a === 169 && b === 254) return 'linkLocal';
  if (a === 100 && b >= 64 && b <= 127) return 'carrier';
  const net = Math.floor(n / 2 ** 8);
  if (net === 0xc00002 || net === 0xc63364 || net === 0xcb0071) return 'documentation'; // 192.0.2, 198.51.100, 203.0.113
  if (a === 198 && (b === 18 || b === 19)) return 'benchmarking';
  if (a >= 224 && a <= 239) return 'multicast';
  if (a >= 240) return 'reserved';
  if (a === 0) return 'thisNetwork';
  return 'public';
}

function parse(input: string): { ip: number; prefix: number } {
  const s = input.trim();
  const m = /^([\d.]+)\s*(?:\/\s*(\d{1,2})|\s+([\d.]+))?$/.exec(s);
  if (!m) throw new Error(t('badInput', { prefixed: '192.168.1.10/24', masked: '10.0.0.1 255.255.0.0' }));
  const ip = toInt(m[1]);
  if (m[2] !== undefined) {
    const prefix = Number(m[2]);
    if (prefix > 32) throw new Error(t('badPrefix'));
    return { ip, prefix };
  }
  if (m[3]) {
    const mask = toInt(m[3]);
    const b = mask.toString(2).padStart(32, '0');
    if (/01/.test(b)) throw new Error(t('badMask', { mask: m[3] }));
    return { ip, prefix: b.indexOf('0') < 0 ? 32 : b.indexOf('0') };
  }
  return { ip, prefix: 24 };
}

export default function SubnetCalculator() {
  const [input, setInput] = useState('192.168.10.37/22');
  const [splitTo, setSplitTo] = useState(24);

  const r = useMemo(() => {
    try {
      const { ip, prefix } = parse(input);
      const size = 2 ** (32 - prefix);
      const mask = maskOf(prefix);
      const net = Math.floor(ip / size) * size;
      const bcast = net + size - 1;
      const usable = prefix >= 31 ? size : size - 2;
      const first = prefix >= 31 ? net : net + 1;
      const last = prefix >= 31 ? bcast : bcast - 1;
      const rows: [string, string | null][] = [
        [t('network'), `${toIp(net)}/${prefix}`], [t('netmask'), toIp(mask)], [t('wildcard'), toIp((0xffffffff - mask) >>> 0)],
        [t('broadcast'), prefix >= 31 ? null : toIp(bcast)],
        [t('usableHosts'), `${toIp(first)} – ${toIp(last)}`], [t('hostCount'), t('usableOf', { usable: number(usable), total: number(size) })],
        [t('type'), t(classify(ip))], [t('addressBits'), bin(ip)], [t('maskBits'), bin(mask)],
      ];
      return { ok: true as const, ip, prefix, net, size, rows };
    } catch (e) { return { ok: false as const, error: (e as Error).message }; }
  }, [input]);

  const split = r.ok && splitTo <= r.prefix ? Math.min(32, r.prefix + 1) : splitTo;
  const subnets = useMemo(() => {
    if (!r.ok || split <= r.prefix) return null;
    const splitTo = split;
    const count = 2 ** (splitTo - r.prefix);
    const sz = 2 ** (32 - splitTo);
    const list = Array.from({ length: Math.min(count, 256) }, (_, i) => {
      const n = r.net + i * sz;
      return { cidr: `${toIp(n)}/${splitTo}`, range: splitTo >= 31 ? `${toIp(n)} – ${toIp(n + sz - 1)}` : `${toIp(n + 1)} – ${toIp(n + sz - 2)}`, has: r.ip >= n && r.ip < n + sz };
    });
    return { count, list };
  }, [r, split]);

  return (
    <Stack>
      <Row>
        <div><label htmlFor="sn-in">{t('input')}</label><input id="sn-in" type="text" className="mono u-fs-1_1rem" value={input} onChange={(e) => setInput(e.target.value)} spellCheck={false} /></div>
      </Row>
      <div className="chips flush">
        {['10.0.0.0/8', '172.16.0.0/12', '192.168.1.0/24', '10.20.0.0/16', '203.0.113.9/29'].map((p) => <button key={p} type="button" className="chip" onClick={() => setInput(p)}>{p}</button>)}
      </div>
      {!r.ok ? <p className="error">{r.error}</p> : (
        <>
          <Panel result>
            <table className="list"><tbody>
              {r.rows.map(([k, v]) => <tr key={k}><td className="muted u-w-30pc">{k}</td><td className="mono break">{v ?? t('noBroadcast')}</td><td className="u-w-90">{v !== null && <CopyButton text={v} className="btn ghost" />}</td></tr>)}
            </tbody></table>
          </Panel>
          {r.prefix < 32 && (
            <Panel>
              <Row align="center" bar>
                <b className="shrink">{t('splitInto')}</b>
                <Fixed width={110}>
                  <select value={split} onChange={(e) => setSplitTo(Number(e.target.value))} aria-label={t('prefix')}>
                    {Array.from({ length: 32 - r.prefix }, (_, i) => r.prefix + 1 + i).map((p) => <option key={p} value={p}>/{p}</option>)}
                  </select>
                </Fixed>
                {subnets && <span className="muted small">{t('subnets', { subnets: number(subnets.count), n: 2 ** (32 - split) })}{subnets.count > 256 ? ` ${t('firstShown', { n: 256 })}` : ''}</span>}
              </Row>
              {subnets ? (
                <div className="u-maxh-320-of-auto">
                  <table className="list"><tbody>
                    {subnets.list.map((s) => <tr key={s.cidr} style={s.has ? { background: 'var(--cat-soft)' } : undefined}><td className="mono">{s.cidr}</td><td className="mono muted">{s.range}</td><td className="small">{s.has ? t('hasYours') : ''}</td></tr>)}
                  </tbody></table>
                </div>
              ) : null}
            </Panel>
          )}
        </>
      )}
    </Stack>
  );
}
