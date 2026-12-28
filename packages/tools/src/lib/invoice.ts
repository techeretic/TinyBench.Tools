// Invoice Generator (TOOL-23): totals, numbering and the PDF itself.
// Money is kept in minor units (cents) once rounded, so totals always add up.
//
// Languages: the printed words, dates and amounts follow the page's language, all together. A saved
// invoice holds only what the person entered (numbers, ISO dates, currency codes, their own words),
// so it opens in any language. Never save a printed word: see `openSaved`.
import type { PDFDocument, PDFFont, PDFPage } from 'pdf-lib';
import { prepareText, type PdfText } from './pdf-fonts';
import { toolsConfig } from '../config';
import { locale, messages, plainNumber } from '../i18n';
import en from '../i18n/en/invoice-generator';
import enUi from '../i18n/en/ui';
import { spans } from './words';

const t = messages('invoice-generator', en);
const tUi = messages('ui', enUi);

export interface Party { name: string; address: string; email: string; taxId: string }
export interface LineItem { desc: string; qty: number; price: number }
export interface Invoice {
  number: string;
  issued: string; // yyyy-mm-dd
  due: string;
  currency: string;
  from: Party;
  to: Party;
  items: LineItem[];
  taxRate: number; // percent
  /** null until the person names the tax: then it is the word for tax in the page's language. */
  taxLabel: string | null;
  discountType: 'percent' | 'amount';
  discount: number;
  notes: string;
  accent: string; // #rrggbb
  pageSize: 'a4' | 'letter';
  /** PNG or JPEG as a data: URL. */
  logo: string;
  /** How it was saved. Missing before languages (#129), when `taxLabel` started as the English word "Tax". */
  v?: 2;
}

/** A saved invoice, or the sender's details, from any earlier version. */
export function openSaved<T extends Pick<Invoice, 'taxLabel' | 'v'>>(saved: T | null): T | null {
  return !saved || saved.v ? saved : { ...saved, v: 2, taxLabel: saved.taxLabel === 'Tax' ? null : saved.taxLabel };
}

export const taxName = (inv: Pick<Invoice, 'taxLabel'>) => inv.taxLabel || t('tax');
/** "VAT (20%)" */
export const taxLine = (inv: Pick<Invoice, 'taxLabel' | 'taxRate'>) => t('taxLine', { name: taxName(inv), percent: plainNumber(inv.taxRate) });

export const emptyParty = (): Party => ({ name: '', address: '', email: '', taxId: '' });

export const CURRENCIES = ['USD', 'EUR', 'GBP', 'INR', 'JPY', 'CNY', 'CAD', 'AUD', 'NZD', 'CHF', 'SEK', 'NOK', 'DKK', 'PLN', 'CZK', 'SGD', 'HKD', 'AED', 'SAR', 'ZAR', 'BRL', 'MXN', 'KRW', 'IDR', 'THB', 'PHP', 'MYR', 'TRY', 'ILS', 'NGN', 'KES'];

/** Minor-unit digits for a currency (JPY 0, USD 2, ...). */
export const decimalsOf = (currency: string) => {
  try { return new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2; } catch { return 2; }
};

export function money(amount: number, currency: string) {
  // Narrow no-break spaces (fr, de-CH…) become plain no-break spaces, which the PDF base font has.
  try { return new Intl.NumberFormat(locale(), { style: 'currency', currency }).format(amount).replace(/[\u202f\u2009]/g, '\u00a0').replace(/\u2212/g, '-'); } catch { return `${currency} ${amount.toFixed(2)}`; }
}

const roundTo = (n: number, d: number) => { const f = 10 ** d; return Math.round((n + Number.EPSILON) * f) / f; };

export interface Totals { lines: number[]; subtotal: number; discount: number; taxable: number; tax: number; total: number }

/** Line amounts are rounded first; discount applies before tax. */
export function totals(inv: Pick<Invoice, 'items' | 'taxRate' | 'discountType' | 'discount' | 'currency'>): Totals {
  const d = decimalsOf(inv.currency);
  const lines = inv.items.map((i) => roundTo((Number(i.qty) || 0) * (Number(i.price) || 0), d));
  const subtotal = roundTo(lines.reduce((a, b) => a + b, 0), d);
  const rawDisc = inv.discountType === 'percent' ? (subtotal * (Number(inv.discount) || 0)) / 100 : Number(inv.discount) || 0;
  const discount = roundTo(Math.min(Math.max(rawDisc, 0), Math.max(subtotal, 0)), d);
  const taxable = roundTo(subtotal - discount, d);
  const tax = roundTo((taxable * (Number(inv.taxRate) || 0)) / 100, d);
  return { lines, subtotal, discount, taxable, tax, total: roundTo(taxable + tax, d) };
}

/** INV-0009 → INV-0010, 2026-099 → 2026-100, ABC → ABC-2. Keeps zero padding. */
export function nextNumber(n: string): string {
  const m = /^(.*?)(\d+)(\D*)$/.exec(n);
  if (!m) return n ? `${n}-2` : t('firstNumber');
  const next = String(Number(m[2]) + 1).padStart(m[2].length, '0');
  return m[1] + next + m[3];
}

export const addDays = (iso: string, days: number) => {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export function formatDate(iso: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  return new Date(iso + 'T00:00:00Z').toLocaleDateString(locale(), { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
}

/* ---------- PDF ---------- */

const PAGE = { a4: [595.28, 841.89], letter: [612, 792] } as const;
const M = 48; // margin
const INK: [number, number, number] = [0.1, 0.1, 0.12];
const MUTED: [number, number, number] = [0.42, 0.42, 0.47];
const RULE: [number, number, number] = [0.85, 0.85, 0.88];

const hex = (h: string): [number, number, number] => {
  const n = parseInt((/^#?([0-9a-f]{6})$/i.exec(h)?.[1]) ?? '4f46e5', 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

interface Ctx { doc: PDFDocument; lib: typeof import('pdf-lib'); }
type Color = [number, number, number];

async function draw(c: Ctx, page: PDFPage, text: PdfText | string, x: number, y: number, size: number, color: Color = INK, bold = false) {
  const p = typeof text === 'string' ? await prepareText(c.doc, text, { bold }) : text;
  let dx = 0;
  for (const r of p.runs) {
    page.drawText(r.text, { x: x + dx, y, size, font: r.font as PDFFont, color: c.lib.rgb(...color) });
    dx += r.font.widthOfTextAtSize(r.text, size);
  }
  return p.width(size);
}

async function drawRight(c: Ctx, page: PDFPage, text: string, right: number, y: number, size: number, color: Color = INK, bold = false) {
  const p = await prepareText(c.doc, text, { bold });
  await draw(c, page, p, right - p.width(size), y, size, color);
}

/** Greedy word wrap; words longer than the width are broken by character. */
async function wrap(c: Ctx, text: string, size: number, width: number, bold = false): Promise<string[]> {
  const out: string[] = [];
  const fits = async (s: string) => (await prepareText(c.doc, s, { bold })).width(size) <= width;
  for (const para of text.split(/\r?\n/)) {
    let line = '';
    let end = 0;
    for (const { index, text: word } of spans(para)) {
      const cand = line ? `${line}${index > end ? ' ' : ''}${word}` : word; // no space between Chinese words
      end = index + word.length;
      if (await fits(cand)) { line = cand; continue; }
      if (line) out.push(line);
      if (await fits(word)) { line = word; continue; }
      let piece = '';
      for (const ch of word) {
        if (await fits(piece + ch)) piece += ch;
        else { out.push(piece); piece = ch; }
      }
      line = piece;
    }
    out.push(line);
  }
  return out;
}

/** Build the invoice PDF. Throws UnsupportedCharsError for text no font can draw. */
export async function buildInvoicePdf(inv: Invoice): Promise<Uint8Array> {
  const lib = await import('pdf-lib');
  const doc = await lib.PDFDocument.create();
  const c: Ctx = { doc, lib };
  const [W, H] = PAGE[inv.pageSize];
  const accent = hex(inv.accent);
  const sums = totals(inv);
  const fmt = (n: number) => money(n, inv.currency);
  doc.setTitle(t('pdfTitle', { number: inv.number }));
  doc.setSubject(inv.to.name ? t('pdfSubject', { number: inv.number, client: inv.to.name }) : t('pdfTitle', { number: inv.number }));
  doc.setAuthor(inv.from.name || '');
  doc.setCreator(t('pdfCreator', { site: toolsConfig().siteName }));
  doc.setProducer(toolsConfig().siteName);

  const pages: PDFPage[] = [];
  const newPage = () => { const p = doc.addPage([W, H]); pages.push(p); return p; };
  let page = newPage();
  let y = H - M;

  // Accent band
  page.drawRectangle({ x: 0, y: H - 6, width: W, height: 6, color: lib.rgb(...accent) });

  // Logo (top left) and title block (top right)
  let logoH = 0;
  if (inv.logo) {
    const bytes = Uint8Array.from(atob(inv.logo.split(',')[1] ?? ''), (ch) => ch.charCodeAt(0));
    const img = inv.logo.startsWith('data:image/png') ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
    const s = Math.min(150 / img.width, 60 / img.height, 1);
    logoH = img.height * s;
    page.drawImage(img, { x: M, y: y - logoH, width: img.width * s, height: logoH });
  }
  await drawRight(c, page, t('title').toUpperCase(), W - M, y - 22, 24, accent, true);
  let ry = y - 44;
  const meta: [string, string][] = [[t('printedNumber'), inv.number], [t('printedIssued'), formatDate(inv.issued)]];
  if (inv.due) meta.push([t('printedDue'), formatDate(inv.due)]);
  for (const [k, v] of meta) {
    await drawRight(c, page, v, W - M, ry, 10, INK, true);
    const vw = (await prepareText(doc, v, { bold: true })).width(10);
    await drawRight(c, page, k, W - M - vw - 8, ry, 10, MUTED);
    ry -= 15;
  }
  y = Math.min(y - logoH - 20, ry - 10);
  if (!inv.logo && inv.from.name) {
    // No logo: the sender's name stands in as the heading.
    await draw(c, page, inv.from.name, M, H - M - 22, 16, INK, true);
  }

  // From / Bill to
  const colW = (W - 2 * M - 24) / 2;
  const party = async (label: string, p: Party, x: number, top: number) => {
    let py = top;
    await draw(c, page, label.toUpperCase(), x, py, 8, accent, true);
    py -= 14;
    if (p.name) { for (const l of await wrap(c, p.name, 11, colW, true)) { await draw(c, page, l, x, py, 11, INK, true); py -= 14; } }
    for (const l of p.address ? await wrap(c, p.address, 9.5, colW) : []) { if (l) await draw(c, page, l, x, py, 9.5); py -= 12.5; }
    if (p.email) { await draw(c, page, p.email, x, py, 9.5, MUTED); py -= 12.5; }
    if (p.taxId) { await draw(c, page, t('printedTaxId', { id: p.taxId }), x, py, 9.5, MUTED); py -= 12.5; }
    return py;
  };
  const yA = await party(t('printedFrom'), inv.from, M, y);
  const yB = await party(t('billTo'), inv.to, M + colW + 24, y);
  y = Math.min(yA, yB) - 18;

  // Items table
  const cols = { desc: M, qty: W - M - 230, price: W - M - 100, amount: W - M };
  const descW = cols.qty - 60 - M;
  const header = async () => {
    page.drawRectangle({ x: M, y: y - 6, width: W - 2 * M, height: 22, color: lib.rgb(accent[0] * 0.12 + 0.88, accent[1] * 0.12 + 0.88, accent[2] * 0.12 + 0.88) });
    await draw(c, page, t('description'), cols.desc + 6, y, 9, INK, true);
    await drawRight(c, page, t('quantity'), cols.qty, y, 9, INK, true);
    await drawRight(c, page, t('unitPrice'), cols.price, y, 9, INK, true);
    await drawRight(c, page, t('amount'), cols.amount - 6, y, 9, INK, true);
    y -= 24;
  };
  await header();
  const bottom = M + 30;
  for (let i = 0; i < inv.items.length; i++) {
    const it = inv.items[i];
    if (!it.desc.trim() && !it.qty && !it.price) continue;
    const lines = await wrap(c, it.desc || '—', 10, descW);
    const rowH = lines.length * 13 + 8;
    if (y - rowH < bottom) { page = newPage(); y = H - M; await header(); }
    await drawRight(c, page, plainNumber(Number(it.qty) || 0), cols.qty, y, 10);
    await drawRight(c, page, fmt(Number(it.price) || 0), cols.price, y, 10);
    await drawRight(c, page, fmt(sums.lines[i]), cols.amount - 6, y, 10);
    for (const l of lines) { await draw(c, page, l, cols.desc + 6, y, 10); y -= 13; }
    y -= 8;
    page.drawLine({ start: { x: M, y: y + 10 }, end: { x: W - M, y: y + 10 }, thickness: 0.5, color: lib.rgb(...RULE) });
  }

  // Totals
  const rows: [string, string, boolean][] = [[t('subtotal'), fmt(sums.subtotal), false]];
  if (sums.discount) rows.push([inv.discountType === 'percent' ? t('discountPercent', { percent: plainNumber(inv.discount) }) : t('discount'), '-' + fmt(sums.discount), false]);
  if (inv.taxRate) rows.push([taxLine(inv), fmt(sums.tax), false]);
  const need = rows.length * 16 + 40;
  if (y - need < bottom) { page = newPage(); y = H - M; }
  y -= 6;
  for (const [k, v] of rows) {
    await drawRight(c, page, k, cols.price, y, 10, MUTED);
    await drawRight(c, page, v, cols.amount - 6, y, 10);
    y -= 16;
  }
  y -= 8;
  page.drawRectangle({ x: cols.qty - 40, y: y - 10, width: cols.amount - cols.qty + 40, height: 28, color: lib.rgb(...accent) });
  // White text unless the accent is light, then dark text (keeps the total readable).
  const lum = 0.2126 * accent[0] + 0.7152 * accent[1] + 0.0722 * accent[2];
  const on: Color = lum > 0.55 ? INK : [1, 1, 1];
  await drawRight(c, page, t('totalDue'), cols.price, y, 12, on, true);
  await drawRight(c, page, fmt(sums.total), cols.amount - 6, y, 12, on, true);
  y -= 44;

  // Notes / payment details
  if (inv.notes.trim()) {
    const lines = await wrap(c, inv.notes, 9.5, W - 2 * M);
    if (y - 16 - lines.length * 12.5 < bottom) { page = newPage(); y = H - M; }
    await draw(c, page, t('printedNotes').toUpperCase(), M, y, 8, accent, true);
    y -= 14;
    for (const l of lines) {
      if (y < bottom) { page = newPage(); y = H - M; }
      await draw(c, page, l, M, y, 9.5);
      y -= 12.5;
    }
  }

  // Footer on every page
  for (let i = 0; i < pages.length; i++) {
    const foot = pages.length > 1 ? `${inv.number} · ${tUi('pageOf', { page: i + 1, total: pages.length })}` : inv.number;
    const p = await prepareText(doc, foot);
    await draw(c, pages[i], p, (W - p.width(8)) / 2, M - 20, 8, MUTED);
  }
  return doc.save();
}
