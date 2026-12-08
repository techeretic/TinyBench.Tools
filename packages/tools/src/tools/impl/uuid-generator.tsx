import { useCallback, useEffect, useState } from 'react';
import { CopyButton, Segmented } from '../../components/ui';
import { Button, Checkbox, Fixed, Row, Stack } from '../../components/ds';

function uuidv7() {
  const b = crypto.getRandomValues(new Uint8Array(16));
  const ts = BigInt(Date.now());
  for (let i = 0; i < 6; i++) b[i] = Number((ts >> BigInt(8 * (5 - i))) & 0xffn);
  b[6] = (b[6] & 0x0f) | 0x70;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export default function UuidGenerator() {
  const [ver, setVer] = useState<'v4' | 'v7'>('v4');
  const [count, setCount] = useState(5);
  const [upper, setUpper] = useState(false);
  const [noDash, setNoDash] = useState(false);
  const [ids, setIds] = useState<string[]>([]);

  const gen = useCallback(() => {
    const n = Math.max(1, Math.min(1000, count || 1));
    setIds(Array.from({ length: n }, () => {
      let id = ver === 'v4' ? crypto.randomUUID() : uuidv7();
      if (noDash) id = id.replace(/-/g, '');
      return upper ? id.toUpperCase() : id;
    }));
  }, [ver, count, upper, noDash]);
  useEffect(gen, [gen]);

  return (
    <Stack>
      <Row>
        <Segmented value={ver} onChange={setVer} options={[{ value: 'v4', label: 'v4 (random)' }, { value: 'v7', label: 'v7 (time-ordered)' }]} />
        <Fixed width={110}><label>How many</label><input type="number" min={1} max={1000} value={count} onChange={(e) => setCount(Number(e.target.value))} /></Fixed>
        <Checkbox label="Uppercase" checked={upper} onChange={(e) => setUpper(e.target.checked)} />
        <Checkbox label="No dashes" checked={noDash} onChange={(e) => setNoDash(e.target.checked)} />
        <Button variant="primary" onClick={gen}>Generate</Button>
        <CopyButton text={ids.join('\n')} label="Copy all" />
      </Row>
      <textarea className="u-minh-260" readOnly aria-label="Generated UUIDs" value={ids.join('\n')} />
    </Stack>
  );
}
