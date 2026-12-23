import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, ColorInput, ErrorText, Field, Fixed, Grid2, IconButton, Note, Panel, Row, Segmented, Stack, downloadBlob } from '../../components/ds';
import { CURRENCIES, addDays, buildInvoicePdf, emptyParty, money, nextNumber, today, totals, type Invoice, type LineItem, type Party } from '../../lib/invoice';
import { openPdf, pdfBlob, renderPage } from '../../lib/pdf';
import { toolsConfig } from '../../config';

const SENDER = 'pa:invoice:sender';
const NEXT = 'pa:invoice:next';
const DRAFT = 'pa:invoice:draft';
const DEFAULT_ACCENT = '#4f46e5';

/** Settings that carry over from one invoice to the next. */
type Sender = Pick<Invoice, 'from' | 'logo' | 'currency' | 'taxRate' | 'taxLabel' | 'notes' | 'accent' | 'pageSize'>;

const read = <T,>(k: string): T | null => { try { return JSON.parse(localStorage.getItem(k) ?? 'null'); } catch { return null; } };
const guessCurrency = () => {
  const region = (navigator.language.split('-')[1] ?? '').toUpperCase();
  const map: Record<string, string> = { US: 'USD', GB: 'GBP', IN: 'INR', JP: 'JPY', CN: 'CNY', CA: 'CAD', AU: 'AUD', NZ: 'NZD', CH: 'CHF', SE: 'SEK', NO: 'NOK', DK: 'DKK', PL: 'PLN', SG: 'SGD', HK: 'HKD', AE: 'AED', ZA: 'ZAR', BR: 'BRL', MX: 'MXN', KR: 'KRW' };
  return map[region] ?? (['DE', 'FR', 'ES', 'IT', 'NL', 'BE', 'AT', 'IE', 'PT', 'FI', 'GR'].includes(region) ? 'EUR' : 'USD');
};

function freshInvoice(): Invoice {
  const s = read<Sender>(SENDER);
  const issued = today();
  return {
    number: localStorage.getItem(NEXT) || 'INV-0001',
    issued,
    due: addDays(issued, 14),
    currency: s?.currency ?? guessCurrency(),
    from: s?.from ?? emptyParty(),
    to: emptyParty(),
    items: [{ desc: '', qty: 1, price: 0 }],
    taxRate: s?.taxRate ?? 0,
    taxLabel: s?.taxLabel ?? 'Tax',
    discountType: 'percent',
    discount: 0,
    notes: s?.notes ?? '',
    accent: s?.accent ?? DEFAULT_ACCENT,
    pageSize: s?.pageSize ?? (/^en-(US|CA)$/.test(navigator.language) ? 'letter' : 'a4'),
    logo: s?.logo ?? '',
  };
}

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
  useEffect(() => { setInv({ ...freshInvoice(), ...(read<Invoice>(DRAFT) ?? {}) }); }, []);
  useEffect(() => { if (inv) localStorage.setItem(DRAFT, JSON.stringify(inv)); }, [inv]);

  /* Live preview: build the real PDF and render page 1 (debounced). */
  useEffect(() => {
    if (!inv) return;
    let live = true;
    const t = setTimeout(async () => {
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
    return () => { live = false; clearTimeout(t); };
  }, [inv]);

  const t = useMemo(() => (inv ? totals(inv) : null), [inv]);
  if (!inv || !t) return <Note>Loading…</Note>;

  const set = (patch: Partial<Invoice>) => { setInv({ ...inv, ...patch }); setSaved(''); };
  const setParty = (who: 'from' | 'to', patch: Partial<Party>) => set({ [who]: { ...inv[who], ...patch } });
  const setItem = (i: number, patch: Partial<LineItem>) => set({ items: inv.items.map((it, k) => (k === i ? { ...it, ...patch } : it)) });
  const fmt = (n: number) => money(n, inv.currency);

  const download = async () => {
    setBusy(true); setError('');
    try {
      const bytes = await buildInvoicePdf(inv);
      const file = `invoice-${inv.number.replace(/[^\w.-]+/g, '-')}${inv.to.name ? '-' + inv.to.name.replace(/[^\w.-]+/g, '-').slice(0, 40) : ''}.pdf`;
      downloadBlob(pdfBlob(bytes), file);
      const sender: Sender = { from: inv.from, logo: inv.logo, currency: inv.currency, taxRate: inv.taxRate, taxLabel: inv.taxLabel, notes: inv.notes, accent: inv.accent, pageSize: inv.pageSize };
      localStorage.setItem(SENDER, JSON.stringify(sender));
      localStorage.setItem(NEXT, nextNumber(inv.number));
      setSaved(`Saved your details. The next invoice will be ${nextNumber(inv.number)}.`);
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
        <Field label="Name or business" htmlFor={id('name')}><input id={id('name')} value={p.name} onChange={(e) => setParty(who, { name: e.target.value })} autoComplete={who === 'from' ? 'organization' : 'off'} /></Field>
        <Field label="Address" htmlFor={id('addr')}><textarea id={id('addr')} className="inv-addr" value={p.address} onChange={(e) => setParty(who, { address: e.target.value })} /></Field>
        <Row>
          <Field label="Email" htmlFor={id('email')}><input id={id('email')} type="email" value={p.email} onChange={(e) => setParty(who, { email: e.target.value })} /></Field>
          <Field label="Tax ID" htmlFor={id('tax')}><input id={id('tax')} value={p.taxId} onChange={(e) => setParty(who, { taxId: e.target.value })} /></Field>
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
              <Field label="Invoice number" htmlFor="inv-no"><input id="inv-no" value={inv.number} onChange={(e) => set({ number: e.target.value })} /></Field>
              <Field label="Issue date" htmlFor="inv-issued"><input id="inv-issued" type="date" value={inv.issued} onChange={(e) => set({ issued: e.target.value })} /></Field>
              <Field label="Due date" htmlFor="inv-due"><input id="inv-due" type="date" value={inv.due} onChange={(e) => set({ due: e.target.value })} /></Field>
            </Row>
            <Row spaced align="center">
              <Note>Due in</Note>
              {[0, 7, 14, 30].map((d) => <Button key={d} compact onClick={() => set({ due: addDays(inv.issued, d) })}>{d ? `${d} days` : 'On receipt'}</Button>)}
            </Row>
          </Panel>

          <Grid2 top>
            {party('from', 'From (you)')}
            {party('to', 'Bill to')}
          </Grid2>

          <Panel>
            <Stack>
              <div className="inv-items" role="group" aria-label="Line items">
                <div className="inv-item inv-head" aria-hidden="true">
                  <span>Description</span><span>Qty</span><span>Unit price</span><span className="num">Amount</span><span />
                </div>
                {inv.items.map((it, i) => (
                  <div className="inv-item" key={i}>
                    <input aria-label={`Item ${i + 1} description`} placeholder="What you did or sold" value={it.desc} onChange={(e) => setItem(i, { desc: e.target.value })} />
                    <input aria-label={`Item ${i + 1} quantity`} type="number" min={0} step="any" inputMode="decimal" value={it.qty} onChange={(e) => setItem(i, { qty: e.target.valueAsNumber || 0 })} />
                    <input aria-label={`Item ${i + 1} unit price`} type="number" min={0} step="any" inputMode="decimal" value={it.price} onChange={(e) => setItem(i, { price: e.target.valueAsNumber || 0 })} />
                    <span className="num inv-amt" aria-label={`Item ${i + 1} amount`}>{fmt(t.lines[i])}</span>
                    <IconButton icon="trash" label={`Remove item ${i + 1}`} disabled={inv.items.length === 1} onClick={() => set({ items: inv.items.filter((_, k) => k !== i) })} />
                  </div>
                ))}
              </div>
              <Row align="center">
                <Button compact onClick={() => set({ items: [...inv.items, { desc: '', qty: 1, price: 0 }] })}>+ Add item</Button>
              </Row>
              <Row>
                <Field label="Currency" htmlFor="inv-cur">
                  <select id="inv-cur" value={inv.currency} onChange={(e) => set({ currency: e.target.value })}>
                    {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </Field>
                <Field label="Tax name" htmlFor="inv-taxl"><input id="inv-taxl" value={inv.taxLabel} placeholder="Tax, VAT, GST…" onChange={(e) => set({ taxLabel: e.target.value })} /></Field>
                <Field label="Tax rate (%)" htmlFor="inv-tax"><input id="inv-tax" type="number" min={0} step="any" value={inv.taxRate} onChange={(e) => set({ taxRate: e.target.valueAsNumber || 0 })} /></Field>
              </Row>
              <Row>
                <Field label="Discount" htmlFor="inv-disc"><input id="inv-disc" type="number" min={0} step="any" value={inv.discount} onChange={(e) => set({ discount: e.target.valueAsNumber || 0 })} /></Field>
                <Fixed>
                  <Segmented value={inv.discountType} onChange={(v) => set({ discountType: v })} options={[{ value: 'percent', label: '%' }, { value: 'amount', label: inv.currency }]} />
                </Fixed>
              </Row>
              <dl className="inv-totals" aria-live="polite">
                <dt>Subtotal</dt><dd>{fmt(t.subtotal)}</dd>
                {t.discount > 0 && <><dt>Discount</dt><dd>-{fmt(t.discount)}</dd></>}
                {inv.taxRate > 0 && <><dt>{inv.taxLabel || 'Tax'} ({inv.taxRate}%)</dt><dd>{fmt(t.tax)}</dd></>}
                <dt className="inv-total">Total due</dt><dd className="inv-total" data-testid="inv-total">{fmt(t.total)}</dd>
              </dl>
            </Stack>
          </Panel>

          <Panel>
            <Stack>
              <Field label="Notes and payment details" htmlFor="inv-notes" hint="Bank details, payment link, thanks… Kept for your next invoice.">
                <textarea id="inv-notes" className="inv-addr" value={inv.notes} onChange={(e) => set({ notes: e.target.value })} />
              </Field>
              <Row align="center">
                <Fixed>
                  <label className="btn compact inv-logo-btn">
                    {inv.logo ? 'Change logo' : 'Add a logo'}
                    <input type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) { try { set({ logo: await logoDataUrl(f) }); } catch { setError('Could not read that image.'); } } }} />
                  </label>
                </Fixed>
                {inv.logo && <><img className="inv-logo" src={inv.logo} alt="Your logo" /><Button compact variant="ghost" onClick={() => set({ logo: '' })}>Remove logo</Button></>}
                <ColorInput label="Accent" value={inv.accent} onValue={(v) => set({ accent: v })} />
                <Fixed><Segmented value={inv.pageSize} onChange={(v) => set({ pageSize: v })} options={[{ value: 'a4', label: 'A4' }, { value: 'letter', label: 'Letter' }]} /></Fixed>
              </Row>
            </Stack>
          </Panel>
        </Stack>

        <div className="inv-side">
          <div className="inv-preview" aria-label="Invoice preview">
            {preview ? <img src={preview.url} alt={`Preview of invoice ${inv.number}, page 1`} /> : <Note>Building the preview…</Note>}
          </div>
          {preview && preview.pages > 1 && <Note>Page 1 of {preview.pages}.</Note>}
          <ErrorText>{error}</ErrorText>
          <Row align="center">
            <Button variant="primary" icon="download" disabled={busy} onClick={download}>Download PDF</Button>
            <Button onClick={newInvoice}>New invoice</Button>
          </Row>
          {saved && <p className="ok" role="status">{saved}</p>}
          <Note>Your details, logo and the next invoice number are kept in this browser only. So is the invoice you are working on, with your client’s details, until you press New invoice. Clear them any time in <a href={toolsConfig().href({ page: 'settings' })}>Settings</a>.</Note>
        </div>
      </div>
    </div>
  );
}
