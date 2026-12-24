// Read and strip photo metadata (EXIF, XMP, IPTC, text chunks) without re-encoding pixels.
// Supports JPEG, PNG and WebP. Everything is byte-level, so image quality is untouched.

import { messages, number } from '../i18n';
import en from '../i18n/en/metadata';
import { fixed } from './bytes';

const t = messages('metadata', en);

export interface MetaReport {
  format: 'JPEG' | 'PNG' | 'WebP';
  /** Names, in the page's language, and values. */
  fields: [string, string][];
  gps?: { lat: number; lon: number };
  blocks: string[]; // metadata blocks found that strip() removes, e.g. "EXIF", "XMP", in the page's language
  orientation: number;
}

const TAGS: Record<number, keyof typeof en> = {
  0x010f: 'make', 0x0110: 'model', 0x0131: 'software', 0x0132: 'modified',
  0x013b: 'artist', 0x8298: 'copyright', 0x9003: 'taken', 0xa434: 'lens', 0x829d: 'aperture',
  0x829a: 'exposure', 0x8827: 'iso', 0x920a: 'focal', 0xa431: 'serial',
  0xa430: 'owner', 0x010e: 'description', 0x9010: 'timeZone',
};

type Val = string | number | number[];

/** Parse a TIFF/EXIF block (starting at the "II"/"MM" byte order mark). */
function parseTiff(b: DataView, base: number) {
  const le = b.getUint16(base) === 0x4949;
  const u16 = (o: number) => b.getUint16(base + o, le);
  const u32 = (o: number) => b.getUint32(base + o, le);
  const out = new Map<string, Val>();
  const readVal = (entry: number): Val | undefined => {
    const type = u16(entry + 2);
    const count = u32(entry + 4);
    const size = ({ 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 } as Record<number, number>)[type];
    if (!size) return undefined;
    const off = size * count <= 4 ? entry + 8 : u32(entry + 8);
    if (base + off + size * count > b.byteLength) return undefined;
    if (type === 2) {
      let s = '';
      for (let i = 0; i < count; i++) { const c = b.getUint8(base + off + i); if (!c) break; s += String.fromCharCode(c); }
      return s.trim();
    }
    const vals: number[] = [];
    for (let i = 0; i < Math.min(count, 16); i++) {
      const o = off + i * size;
      if (type === 3) vals.push(u16(o));
      else if (type === 4) vals.push(u32(o));
      else if (type === 9) vals.push(b.getInt32(base + o, le));
      else if (type === 5) vals.push(u32(o) / (u32(o + 4) || 1));
      else if (type === 10) vals.push(b.getInt32(base + o, le) / (b.getInt32(base + o + 4, le) || 1));
      else vals.push(b.getUint8(base + o));
    }
    return vals.length === 1 ? vals[0] : vals;
  };
  const walk = (ifd: number, prefix: string, depth = 0) => {
    if (depth > 3 || base + ifd + 2 > b.byteLength) return;
    const n = u16(ifd);
    for (let i = 0; i < n && i < 500; i++) {
      const e = ifd + 2 + i * 12;
      if (base + e + 12 > b.byteLength) return;
      const tag = u16(e);
      if (tag === 0x8769 || tag === 0x8825) { walk(u32(e + 8), tag === 0x8825 ? 'gps:' : '', depth + 1); continue; }
      const v = readVal(e);
      if (v !== undefined) out.set(prefix + tag, v);
    }
  };
  if (u16(2) !== 42) return out;
  walk(u32(4), '');
  return out;
}

function describe(tiff: Map<string, Val>, fields: [string, string][]): { gps?: { lat: number; lon: number }; orientation: number } {
  for (const [k, label] of Object.entries(TAGS)) {
    const v = tiff.get(k);
    if (v === undefined || v === '') continue;
    const n = Number(k);
    let s = String(v);
    if (n === 0x829d && typeof v === 'number') s = `f/${fixed(v, 1)}`;
    if (n === 0x829a && typeof v === 'number') s = v < 1 ? `1/${Math.round(1 / v)} s` : `${number(v, { maximumFractionDigits: 20, useGrouping: false })} s`;
    if (n === 0x920a && typeof v === 'number') s = `${Math.round(v)} mm`;
    fields.push([t(label), s]);
  }
  const dms = (v: Val | undefined) => (Array.isArray(v) && v.length >= 3 ? v[0] + v[1] / 60 + v[2] / 3600 : undefined);
  const lat = dms(tiff.get('gps:2'));
  const lon = dms(tiff.get('gps:4'));
  let gps: { lat: number; lon: number } | undefined;
  if (lat !== undefined && lon !== undefined && (lat || lon)) {
    gps = { lat: tiff.get('gps:1') === 'S' ? -lat : lat, lon: tiff.get('gps:3') === 'W' ? -lon : lon };
    fields.unshift([t('gps'), `${gps.lat.toFixed(6)}, ${gps.lon.toFixed(6)}`]);
    const alt = tiff.get('gps:6');
    if (typeof alt === 'number') fields.push([t('altitude'), `${Math.round(alt)} m`]);
  }
  const o = tiff.get(String(0x0112));
  return { gps, orientation: typeof o === 'number' && o >= 1 && o <= 8 ? o : 1 };
}

const ascii = (u: Uint8Array, o: number, n: number) => String.fromCharCode(...u.subarray(o, o + n));

function detect(u: Uint8Array): MetaReport['format'] | null {
  if (u[0] === 0xff && u[1] === 0xd8) return 'JPEG';
  if (u[0] === 0x89 && ascii(u, 1, 3) === 'PNG') return 'PNG';
  if (ascii(u, 0, 4) === 'RIFF' && ascii(u, 8, 4) === 'WEBP') return 'WebP';
  return null;
}

/** EXIF APP1 segment that only records orientation, so stripped photos don't turn sideways. */
function orientationApp1(o: number) {
  const seg = new Uint8Array(36);
  const dv = new DataView(seg.buffer);
  dv.setUint16(0, 0xffe1); dv.setUint16(2, 34);
  seg.set([0x45, 0x78, 0x69, 0x66, 0, 0], 4); // "Exif\0\0"
  seg.set([0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8], 10); // big-endian TIFF, IFD at 8
  dv.setUint16(18, 1); // one entry
  dv.setUint16(20, 0x0112); dv.setUint16(22, 3); dv.setUint32(24, 1); dv.setUint16(28, o);
  dv.setUint32(32, 0); // no next IFD
  return seg;
}

export function inspect(buf: ArrayBuffer): MetaReport {
  const u = new Uint8Array(buf);
  const dv = new DataView(buf);
  const format = detect(u);
  if (!format) throw new Error(t('unsupported'));
  const fields: [string, string][] = [];
  const blocks = new Set<string>();
  let info: ReturnType<typeof describe> = { orientation: 1 };
  if (format === 'JPEG') {
    let i = 2;
    while (i + 4 <= u.length && u[i] === 0xff) {
      const m = u[i + 1];
      if (m === 0xda || m === 0xd9) break;
      const len = dv.getUint16(i + 2);
      if (m === 0xe1 && ascii(u, i + 4, 6) === 'Exif\0\0') { blocks.add('EXIF'); info = describe(parseTiff(dv, i + 10), fields); }
      else if (m === 0xe1) blocks.add('XMP');
      else if (m === 0xed) blocks.add('IPTC / Photoshop');
      else if (m === 0xfe) { blocks.add(t('comment')); fields.push([t('comment'), new TextDecoder().decode(u.subarray(i + 4, i + 2 + len)).slice(0, 200)]); }
      // Not APP2: that is the color profile, which stays.
      else if (m >= 0xe3 && m <= 0xef && m !== 0xee) blocks.add(`APP${m - 0xe0}`);
      i += 2 + len;
    }
  } else if (format === 'PNG') {
    for (let i = 8; i + 12 <= u.length;) {
      const len = dv.getUint32(i);
      const type = ascii(u, i + 4, 4);
      if (type === 'eXIf') { blocks.add('EXIF'); info = describe(parseTiff(dv, i + 8), fields); }
      if (type === 'tEXt' || type === 'iTXt' || type === 'zTXt') {
        const data = u.subarray(i + 8, i + 8 + len);
        const z = data.indexOf(0);
        const key = new TextDecoder('latin1').decode(data.subarray(0, z));
        blocks.add(key === 'XML:com.adobe.xmp' ? 'XMP' : t('text'));
        if (type === 'tEXt' && key !== 'XML:com.adobe.xmp') fields.push([key, new TextDecoder('latin1').decode(data.subarray(z + 1)).slice(0, 200)]);
      }
      if (type === 'tIME') blocks.add(t('timestamp'));
      if (type === 'IEND') break;
      i += 12 + len;
    }
  } else {
    for (let i = 12; i + 8 <= u.length;) {
      const type = ascii(u, i, 4);
      const len = dv.getUint32(i + 4, true);
      if (type === 'EXIF') {
        blocks.add('EXIF');
        const off = ascii(u, i + 8, 6) === 'Exif\0\0' ? 6 : 0;
        info = describe(parseTiff(dv, i + 8 + off), fields);
      }
      if (type === 'XMP ') blocks.add('XMP');
      i += 8 + len + (len & 1);
    }
  }
  return { format, fields, gps: info.gps, blocks: [...blocks], orientation: info.orientation };
}

/** Return a copy of the image with metadata blocks removed (ICC colour profiles are kept). */
export function strip(buf: ArrayBuffer): Uint8Array {
  const u = new Uint8Array(buf);
  const dv = new DataView(buf);
  const format = detect(u);
  const parts: Uint8Array[] = [];
  if (format === 'JPEG') {
    const { orientation } = inspect(buf);
    parts.push(u.subarray(0, 2));
    let i = 2;
    let inserted = false;
    const insertOrientation = () => { if (!inserted && orientation !== 1) parts.push(orientationApp1(orientation)); inserted = true; };
    while (i + 4 <= u.length && u[i] === 0xff) {
      const m = u[i + 1];
      if (m === 0xda) break;
      const len = dv.getUint16(i + 2);
      const seg = u.subarray(i, i + 2 + len);
      const keep = m === 0xe0 || m === 0xee || (m === 0xe2 && ascii(u, i + 4, 11) === 'ICC_PROFILE') || (m < 0xe0 || m > 0xef) && m !== 0xfe;
      if (m !== 0xe0) insertOrientation(); // after JFIF (APP0), which must come first
      if (keep) parts.push(seg);
      i += 2 + len;
    }
    insertOrientation();
    parts.push(u.subarray(i));
  } else if (format === 'PNG') {
    parts.push(u.subarray(0, 8));
    for (let i = 8; i + 12 <= u.length;) {
      const len = dv.getUint32(i);
      const type = ascii(u, i + 4, 4);
      if (!['tEXt', 'iTXt', 'zTXt', 'eXIf', 'tIME'].includes(type)) parts.push(u.subarray(i, i + 12 + len));
      i += 12 + len;
      if (type === 'IEND') break;
    }
  } else if (format === 'WebP') {
    parts.push(new Uint8Array(12));
    for (let i = 12; i + 8 <= u.length;) {
      const type = ascii(u, i, 4);
      const len = dv.getUint32(i + 4, true);
      const end = i + 8 + len + (len & 1);
      if (type === 'VP8X') {
        const c = u.slice(i, end);
        c[8] &= ~(0x08 | 0x04); // clear EXIF and XMP flags
        parts.push(c);
      } else if (type !== 'EXIF' && type !== 'XMP ') parts.push(u.subarray(i, end));
      i = end;
    }
  } else throw new Error(t('unsupported'));
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  if (format === 'WebP') {
    out.set(u.subarray(0, 12));
    new DataView(out.buffer).setUint32(4, total - 8, true);
  }
  return out;
}

/**
 * Copy the camera info (the EXIF block) from a source JPEG into an edited JPEG (TOOL-122).
 * The orientation is set to 1, since the edited pixels are already upright, and the embedded
 * thumbnail is dropped, since it would still show the unedited photo. Returns `dst` unchanged
 * when either file isn't a JPEG or the source has no EXIF.
 */
export function copyExif(src: ArrayBuffer, dst: Uint8Array): Uint8Array {
  const s = new Uint8Array(src);
  if (detect(s) !== 'JPEG' || detect(dst) !== 'JPEG') return dst;
  const sv = new DataView(src);
  let exif: Uint8Array | null = null;
  for (let i = 2; i + 4 <= s.length && s[i] === 0xff;) {
    const m = s[i + 1];
    if (m === 0xda) break;
    const len = sv.getUint16(i + 2);
    if (m === 0xe1 && ascii(s, i + 4, 6) === 'Exif\0\0') { exif = s.slice(i, i + 2 + len); break; }
    i += 2 + len;
  }
  if (!exif) return dst;
  const dv = new DataView(exif.buffer);
  const base = 10, le = dv.getUint16(base) === 0x4949;
  const ifd0 = base + dv.getUint32(base + 4, le);
  if (ifd0 + 2 <= exif.length) {
    const n = dv.getUint16(ifd0, le);
    for (let k = 0; k < n; k++) {
      const e = ifd0 + 2 + k * 12;
      if (e + 12 > exif.length) break;
      if (dv.getUint16(e, le) === 0x0112) dv.setUint16(e + 8, 1, le);
    }
    const next = ifd0 + 2 + n * 12;
    if (next + 4 <= exif.length) dv.setUint32(next, 0, le); // no IFD1: no thumbnail
  }
  // Drop the destination's own EXIF (the browser writes none, but be safe), then insert after
  // SOI and JFIF (APP0), which must come first.
  const parts: Uint8Array[] = [dst.subarray(0, 2)];
  const ddv = new DataView(dst.buffer, dst.byteOffset, dst.byteLength);
  let i = 2, placed = false;
  while (i + 4 <= dst.length && dst[i] === 0xff) {
    const m = dst[i + 1];
    if (m === 0xda) break;
    const len = ddv.getUint16(i + 2);
    if (m !== 0xe0 && !placed) { parts.push(exif); placed = true; }
    if (!(m === 0xe1 && ascii(dst, i + 4, 6) === 'Exif\0\0')) parts.push(dst.subarray(i, i + 2 + len));
    i += 2 + len;
  }
  if (!placed) parts.push(exif);
  parts.push(dst.subarray(i));
  const out = new Uint8Array(parts.reduce((t, p) => t + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
