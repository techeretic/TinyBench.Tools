import { useMemo, useState } from 'react';
import { CopyButton, Segmented } from '../../components/ui';
import { Checkbox, Grid2, Note, Row, Stack } from '../../components/ds';
import { messages } from '../../i18n';
import en from '../../i18n/en/html-entities';

const t = messages('html-entities', en);
const SIGNS = '& < > " \'';

type Mode = 'encode' | 'decode';
type Scope = 'minimal' | 'nonascii' | 'all';

const NAMED: Record<string, string> = { '&': 'amp', '<': 'lt', '>': 'gt', '"': 'quot', "'": '#39', ' ': 'nbsp', '©': 'copy', '®': 'reg', '™': 'trade', '€': 'euro', '£': 'pound', '¥': 'yen', '—': 'mdash', '–': 'ndash', '…': 'hellip', '“': 'ldquo', '”': 'rdquo', '‘': 'lsquo', '’': 'rsquo', '°': 'deg', '±': 'plusmn', '×': 'times', '÷': 'divide', '·': 'middot', '§': 'sect', '¶': 'para', '•': 'bull' };

function encode(s: string, scope: Scope, named: boolean) {
  let out = '';
  for (const ch of s) {
    const cp = ch.codePointAt(0)!;
    const special = '&<>"\''.includes(ch);
    const need = special || (scope === 'nonascii' && cp > 126) || (scope === 'all' && (cp > 126 || /[^A-Za-z0-9\s]/.test(ch)));
    if (!need) { out += ch; continue; }
    out += named && NAMED[ch] ? `&${NAMED[ch]};` : `&#${cp > 255 ? 'x' + cp.toString(16).toUpperCase() : cp};`;
  }
  return out;
}

/** Decode using the browser's own HTML parser, which knows all ~2,200 named entities.
 *  Only entity tokens reach it: they can't contain "<", so no markup is ever parsed. */
const ENTITY = /&(?:#[0-9]{1,7}|#[xX][0-9a-fA-F]{1,6}|[A-Za-z][A-Za-z0-9]{0,31});?/g;
function decode(s: string) {
  const parser = new DOMParser();
  const known = new Map<string, string>();
  return s.replace(ENTITY, (token) => {
    // The "x" is there because a page may not start with white space, and "&#10;" alone would be lost.
    if (!known.has(token)) known.set(token, parser.parseFromString(`x${token}`, 'text/html').body.textContent!.slice(1));
    return known.get(token)!;
  });
}

export default function HtmlEntities() {
  const [mode, setMode] = useState<Mode>('encode');
  const [scope, setScope] = useState<Scope>('minimal');
  const [named, setNamed] = useState(true);
  const [input, setInput] = useState('<p class="note">Fish & chips — “£4.50” © 2026 😀</p>');
  const output = useMemo(() => (mode === 'encode' ? encode(input, scope, named) : decode(input)), [input, mode, scope, named]);

  return (
    <Stack>
      <Row align="center">
        <Segmented<Mode> value={mode} onChange={(m) => { if (m !== mode) { setInput(output); setMode(m); } }} options={[{ value: 'encode', label: t('encode') }, { value: 'decode', label: t('decode') }]} />
        {mode === 'encode' && (
          <>
            <Segmented<Scope> value={scope} onChange={setScope} options={[{ value: 'minimal', label: t('minimal', { signs: SIGNS }) }, { value: 'nonascii', label: t('nonAscii') }, { value: 'all', label: t('all') }]} />
            <Checkbox label={t('named', { example: '&copy;' })} checked={named} onChange={(e) => setNamed(e.target.checked)} />
          </>
        )}
        <span className="shrink push"><CopyButton text={output} /></span>
      </Row>
      <Grid2>
        <div><label htmlFor="he-in">{mode === 'encode' ? t('text') : t('html')}</label><textarea className="u-minh-260" id="he-in" value={input} onChange={(e) => setInput(e.target.value)} spellCheck={false} /></div>
        <div><label htmlFor="he-out">{mode === 'encode' ? t('encoded') : t('decoded')}</label><textarea className="u-minh-260" id="he-out" readOnly value={output} spellCheck={false} /></div>
      </Grid2>
      <Note>{t.rich('note', { code: (c) => <code>{c}</code> }, { signs: SIGNS })}</Note>
    </Stack>
  );
}
