import { useCallback, useEffect, useState } from 'react';
import { CopyButton, Segmented } from '../../components/ui';
import { Button, Checkbox, Fixed, NumberInput, Row, Stack } from '../../components/ds';
import { messages } from '../../i18n';
import en from '../../i18n/en/uuid-generator';

const t = messages('uuid-generator', en);

/** crypto.randomUUID() is missing on a page without HTTPS, such as a self-hosted copy on a home network. */
function uuid(version: 4 | 7) {
  const b = crypto.getRandomValues(new Uint8Array(16));
  if (version === 7) {
    const ts = BigInt(Date.now());
    for (let i = 0; i < 6; i++) b[i] = Number((ts >> BigInt(8 * (5 - i))) & 0xffn);
  }
  b[6] = (b[6] & 0x0f) | (version << 4);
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
    setIds(Array.from({ length: count }, () => {
      let id = uuid(ver === 'v4' ? 4 : 7);
      if (noDash) id = id.replace(/-/g, '');
      return upper ? id.toUpperCase() : id;
    }));
  }, [ver, count, upper, noDash]);
  useEffect(gen, [gen]);

  return (
    <Stack>
      <Row>
        <Segmented value={ver} onChange={setVer} options={[{ value: 'v4', label: t('v4') }, { value: 'v7', label: t('v7') }]} />
        <Fixed width={110}><label htmlFor="uuid-count">{t('howMany')}</label><NumberInput id="uuid-count" whole min={1} max={1000} value={count} onValue={setCount} /></Fixed>
        <Checkbox label={t('uppercase')} checked={upper} onChange={(e) => setUpper(e.target.checked)} />
        <Checkbox label={t('noDashes')} checked={noDash} onChange={(e) => setNoDash(e.target.checked)} />
        <Button variant="primary" onClick={gen}>{t('generate')}</Button>
        <CopyButton text={ids.join('\n')} label={t('copyAll')} />
      </Row>
      <textarea className="u-minh-260" readOnly aria-label={t('generated')} value={ids.join('\n')} />
    </Stack>
  );
}
