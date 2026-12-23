import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, ColorInput, ErrorText, Field, Fixed, Grid2, IconButton, Note, NumberInput, Panel, Row, Segmented, Stack, downloadBlob } from '../../components/ds';
import { CURRENCIES, addDays, buildInvoicePdf, emptyParty, money, nextNumber, openSaved, taxLine, today, totals, type Invoice, type LineItem, type Party } from '../../lib/invoice';
import { openPdf, pdfBlob, renderPage } from '../../lib/pdf';
import { toolsConfig } from '../../config';
import { tu } from '../../components/ui';
import { messages } from '../../i18n';
import en from '../../i18n/en/invoice-generator';

const t = messages('invoice-generator', en);

const SENDER = 'pa:invoice:sender';
const NEXT = 'pa:invoice:next';
const DRAFT = 'pa:invoice:draft';
const DEFAULT_ACCENT = '#4f46e5';

/** Settings that carry over from one invoice to the next. */
type Sender = Pick<Invoice, 'from' | 'logo' | 'currency' | 'taxRate' | 'taxLabel' | 'notes' | 'accent' | 'pageSize' | 'v'>;

const read = <T,>(k: string): T | null => { try { return JSON.parse(localStorage.getItem(k) ?? 'null'); } catch { return null; } };
const guessCurrency = () => {
  let region = '';
  try { region = new Intl.Locale(navigator.language).maximize().region ?? ''; } catch { /* an odd language setting */ } // "de" alone means Germany
  const map: Record<string, string> = { US: 'USD', GB: 'GBP', IN: 'INR', JP: 'JPY', CN: 'CNY', CA: 'CAD', AU: 'AUD', NZ: 'NZD', CH: 'CHF', SE: 'SEK', NO: 'NOK', DK: 'DKK', PL: 'PLN', SG: 'SGD', HK: 'HKD', AE: 'AED', ZA: 'ZAR', BR: 'BRL', MX: 'MXN', KR: 'KRW' };
  return map[region] ?? (['DE', 'FR', 'ES', 'IT', 'NL', 'BE', 'AT', 'IE', 'PT', 'FI', 'GR'].includes(region) ? 'EUR' : 'USD');
};

function freshInvoice(): Invoice {
  const s = openSaved(read<Sender>(SENDER));
  const issued = today();
  return {
    number: localStorage.getItem(NEXT) || t('firstNumber'),
    issued,
    due: addDays(issued, 14),
    currency: s?.currency ?? guessCurrency(),
    from: s?.from ?? emptyParty(),
    to: emptyParty(),
    items: [{ desc: '', qty: 1, price: 0 }],
    taxRate: s?.taxRate ?? 0,
    taxLabel: s?.taxLabel ?? null,
    discountType: 'percent',
    discount: 0,
    notes: s?.notes ?? '',
    accent: s?.accent ?? DEFAULT_ACCENT,
    pageSize: s?.pageSize ?? (/^en-(US|CA)$/.test(navigator.language) ? 'letter' : 'a4'),
    logo: s?.logo ?? '',
    v: 2,
  };
}

/** For a file name. Accented letters stay: Müller, not M-ller. */
const safe = (s: string) => s.normalize('NFC').replace(/[^\p{L}\p{N}\p{M}_.-]+/gu, '-');

/** Any image → PNG data URL, at most 600 px wide. */
async function logoDataUrl(file: File): Promise<string> {
  const bmp = await createImageBitmap(file);
  const s = Math.min(1, 600 / bmp.width, 300 / bmp.height);
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL('image/png');
}

export default function InvoiceGenerator() {
  const [inv, setInv] = useState<Invoice | null>(null);
  const [preview, setPreview] = useState<{ url: string; pages: number } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState('');
  const pdf = useRef<Uint8Array | null>(null);

  // localStorage only exists in the browser, so build the first invoice after mount.
  useEffect(() => { setInv({ ...freshInvoice(), ...(openSaved(read<Invoice>(DRAFT)) ?? {}) }); }, []);
  useEffect(() => { if (inv) localStorage.setItem(DRAFT, JSON.stringify(inv)); }, [inv]);

  /* Live preview: build the real PDF and render page 1 (debounced). */
  useEffect(() => {
    if (!inv) return;
    let live = true;
    const timer = setTimeout(async () => {
      try {
        const bytes = await buildInvoicePdf(inv);
        if (!live) return;
        pdf.current = bytes;
        const doc = await openPdf(bytes.buffer as ArrayBuffer);
        const canvas = await renderPage(doc, 1, 1.5);
        const pages = doc.numPages;
        await doc.close();
        if (live) { setPreview({ url: canvas.toDataURL('image/png'), pages }); setError(''); }
      } catch (e) { if (live) setError((e as Error).message); }
    }, 450);
    return () => { live = false; clearTimeout(timer); };
  }, [inv]);

  const sums = useMemo(() => (inv ? totals(inv) : null), [inv]);
  if (!inv || !sums) return <Note>{t('loading')}</Note>;

  const set = (patch: Partial<Invoice>) => { setInv({ ...inv, ...patch }); setSaved(''); };
  const setParty = (who: 'from' | 'to', patch: Partial<Party>) => set({ [who]: { ...inv[who], ...patch } });
  const setItem = (i: number, patch: Partial<LineItem>) => set({ items: inv.items.map((it, k) => (k === i ? { ...it, ...patch } : it)) });
  const fmt = (n: number) => money(n, inv.currency);

  const download = async () => {
    setBusy(true); setError('');
    try {
      const bytes = await buildInvoicePdf(inv);
      const number = safe(inv.number);
      const file = `${inv.to.name ? t('fileNameFor', { number, client: safe(inv.to.name).slice(0, 40) }) : t('fileName', { number })}.pdf`;
      downloadBlob(pdfBlob(bytes), file);
      const sender: Sender = { from: inv.from, logo: inv.logo, currency: inv.currency, taxRate: inv.taxRate, taxLabel: inv.taxLabel, notes: inv.notes, accent: inv.accent, pageSize: inv.pageSize, v: 2 };
      localStorage.setItem(SENDER, JSON.stringify(sender));
      localStorage.setItem(NEXT, nextNumber(inv.number));
      setSaved(t('saved', { number: nextNumber(inv.number) }));
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };

  const newInvoice = () => { localStorage.removeItem(DRAFT); setInv(freshInvoice()); setSaved(''); };

  const party = (who: 'from' | 'to', title: string) => {
    const p = inv[who];
    const id = (f: string) => `inv-${who}-${f}`;
    return (
      <fieldset className="inv-set stack">
        <legend>{title}</legend>
        <Field label={t('name')} htmlFor={id('name')}><input id={id('name')} value={p.name} onChange={(e) => setParty(who, { name: e.target.value })} autoComplete={who === 'from' ? 'organization' : 'off'} /></Field>
        <Field label={t('address')} htmlFor={id('addr')}><textarea id={id('addr')} className="inv-addr" value={p.address} onChange={(e) => setParty(who, { address: e.target.value })} /></Field>
        <Row>
          <Field label={t('email')} htmlFor={id('email')}><input id={id('email')} type="email" value={p.email} onChange={(e) => setParty(who, { email: e.target.value })} /></Field>
          <Field label={t('taxId')} htmlFor={id('tax')}><input id={id('tax')} value={p.taxId} onChange={(e) => setParty(who, { taxId: e.target.value })} /></Field>
        </Row>
      </fieldset>
    );
  };

  return (
    <div className="inv-wrap">
      <div className="inv-layout">
        <Stack>
          <Panel>
            <Row>
              <Field label={t('number')} htmlFor="inv-no"><input id="inv-no" value={inv.number} onChange={(e) => set({ number: e.target.value })} /></Field>
              <Field label={t('issueDate')} htmlFor="inv-issued"><input id="inv-issued" type="date" value={inv.issued} onChange={(e) => set({ issued: e.target.value })} /></Field>
              <Field label={t('dueDate')} htmlFor="inv-due"><input id="inv-due" type="date" value={inv.due} onChange={(e) => set({ due: e.target.value })} /></Field>
            </Row>
            <Row spaced align="center">
              <Note>{t('dueIn')}</Note>
              {[0, 7, 14, 30].map((d) => <Button key={d} compact onClick={() => set({ due: addDays(inv.issued, d) })}>{d ? t('dueDays', { n: d }) : t('onReceipt')}</Button>)}
            </Row>
          </Panel>

          <Grid2 top>
            {party('from', t('fromYou'))}
            {party('to', t('billTo'))}
          </Grid2>

          <Panel>
            <Stack>
              <div className="inv-items" role="group" aria-label={t('lineItems')}>
                <div className="inv-item inv-head" aria-hidden="true">
                  <span>{t('description')}</span><span>{t('quantity')}</span><span>{t('unitPrice')}</span><span className="num">{t('amount')}</span><span />
                </div>
                {inv.items.map((it, i) => (
                  <div className="inv-item" key={i}>
                    <input aria-label={t('itemDescription', { i: i + 1 })} placeholder={t('itemHint')} value={it.desc} onChange={(e) => setItem(i, { desc: e.target.value })} />
                    <NumberInput aria-label={t('itemQuantity', { i: i + 1 })} value={it.qty} onValue={(qty) => setItem(i, { qty })} />
                    <NumberInput aria-label={t('itemPrice', { i: i + 1 })} value={it.price} onValue={(price) => setItem(i, { price })} />
                    <span className="num inv-amt" aria-label={t('itemAmount', { i: i + 1 })}>{fmt(sums.lines[i])}</span>
                    <IconButton icon="trash" label={t('removeItem', { i: i + 1 })} disabled={inv.items.length === 1} onClick={() => set({ items: inv.items.filter((_, k) => k !== i) })} />
                  </div>
                ))}
              </div>
              <Row align="center">
                <Button compact onClick={() => set({ items: [...inv.items, { desc: '', qty: 1, price: 0 }] })}>{t('addItem')}</Button>
              </Row>
              <Row>
                <Field label={t('currency')} htmlFor="inv-cur">
                  <select id="inv-cur" value={inv.currency} onChange={(e) => set({ currency: e.target.value })}>
                    {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </Field>
                <Field label={t('taxName')} htmlFor="inv-taxl"><input id="inv-taxl" value={inv.taxLabel ?? t('tax')} placeholder={t('taxNameHint')} onChange={(e) => set({ taxLabel: e.target.value })} /></Field>
                <Field label={t('taxRate')} htmlFor="inv-tax"><NumberInput id="inv-tax" value={inv.taxRate} onValue={(taxRate) => set({ taxRate })} /></Field>
              </Row>
              <Row>
                <Field label={t('discount')} htmlFor="inv-disc"><NumberInput id="inv-disc" value={inv.discount} onValue={(discount) => set({ discount })} /></Field>
                <Fixed>
                  <Segmented value={inv.discountType} onChange={(v) => set({ discountType: v })} options={[{ value: 'percent', label: '%' }, { value: 'amount', label: inv.currency }]} />
                </Fixed>
              </Row>
              <dl className="inv-totals" aria-live="polite">
                <dt>{t('subtotal')}</dt><dd>{fmt(sums.subtotal)}</dd>
                {sums.discount > 0 && <><dt>{t('discount')}</dt><dd>-{fmt(sums.discount)}</dd></>}
                {inv.taxRate > 0 && <><dt>{taxLine(inv)}</dt><dd>{fmt(sums.tax)}</dd></>}
                <dt className="inv-total">{t('totalDue')}</dt><dd className="inv-total" data-testid="inv-total">{fmt(sums.total)}</dd>
              </dl>
            </Stack>
          </Panel>

          <Panel>
            <Stack>
              <Field label={t('notes')} htmlFor="inv-notes" hint={t('notesHint')}>
                <textarea id="inv-notes" className="inv-addr" value={inv.notes} onChange={(e) => set({ notes: e.target.value })} />
              </Field>
              <Row align="center">
                <Fixed>
                  <label className="btn compact inv-logo-btn">
                    {t(inv.logo ? 'changeLogo' : 'addLogo')}
                    <input type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) { try { set({ logo: await logoDataUrl(f) }); } catch { setError(t('imageUnreadable')); } } }} />
                  </label>
                </Fixed>
                {inv.logo && <><img className="inv-logo" src={inv.logo} alt={t('yourLogo')} /><Button compact variant="ghost" onClick={() => set({ logo: '' })}>{t('removeLogo')}</Button></>}
                <ColorInput label={t('accent')} value={inv.accent} onValue={(v) => set({ accent: v })} />
                <Fixed><Segmented value={inv.pageSize} onChange={(v) => set({ pageSize: v })} options={[{ value: 'a4', label: 'A4' }, { value: 'letter', label: t('letter') }]} /></Fixed>
              </Row>
            </Stack>
          </Panel>
        </Stack>

        <div className="inv-side">
          <div className="inv-preview" aria-label={t('preview')}>
            {preview ? <img src={preview.url} alt={t('previewOf', { number: inv.number })} /> : <Note>{t('building')}</Note>}
          </div>
          {preview && preview.pages > 1 && <Note>{t('firstPage', { total: preview.pages })}</Note>}
          <ErrorText>{error}</ErrorText>
          <Row align="center">
            <Button variant="primary" icon="download" disabled={busy} onClick={download}>{tu('downloadAs', { format: 'PDF' })}</Button>
            <Button onClick={newInvoice}>{t('newInvoice')}</Button>
          </Row>
          {saved && <p className="ok" role="status">{saved}</p>}
          <Note>{t.rich('kept', { link: (c) => <a href={toolsConfig().href({ page: 'settings' })}>{c}</a> })}</Note>
        </div>
      </div>
    </div>
  );
}
