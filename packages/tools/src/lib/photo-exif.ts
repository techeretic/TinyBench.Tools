// HEIC & RAW Converter (TOOL-129): carrying the photo's EXIF over to the converted file.
//
// - HEIC: the EXIF block is an "Exif" item inside the HEIF container (found through its iinf and
//   iloc boxes). Its IFD0, Exif and GPS tags are copied byte for byte; the maker note, thumbnail
//   and interoperability blocks are left out (they hold offsets that break when moved).
// - RAW: LibRaw's decoded metadata (make, model, date, exposure, lens, GPS) is written as a new
//   EXIF block.
// Orientation is always written as 1: the decoders have already turned the pixels upright.
// "Remove location" drops the GPS block entirely, and the blocks of other formats that can name a place.

export interface Entry { tag: number; type: number; count: number; bytes: Uint8Array }
export interface Exif { le: boolean; ifd0: Entry[]; exif: Entry[]; gps: Entry[] }

const SIZE: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8 };
const EXIF_PTR = 0x8769, GPS_PTR = 0x8825, INTEROP_PTR = 0xa005, MAKER_NOTE = 0x927c, ORIENTATION = 0x0112;
/** Never copied: pointers (rebuilt), maker notes and thumbnail/strip data. */
const DROP = new Set([EXIF_PTR, GPS_PTR, INTEROP_PTR, MAKER_NOTE, 0x0201, 0x0202, 0x0111, 0x0117, 0x014a, 0xc612, 0xc634]);

/** Other formats inside EXIF that can hold the location or the name of a place: XMP, IPTC and Photoshop. */
const PLACE = new Set([0x02bc, 0x83bb, 0x8649]);

/* ---------------- Reading ---------------- */

/** Reads a TIFF/EXIF block (starting at "II" or "MM"). Returns null if it isn't one. */
export function readTiff(t: Uint8Array): Exif | null {
  if (t.length < 8) return null;
  const le = t[0] === 0x49 && t[1] === 0x49;
  if (!le && !(t[0] === 0x4d && t[1] === 0x4d)) return null;
  const v = new DataView(t.buffer, t.byteOffset, t.byteLength);
  const u16 = (o: number) => v.getUint16(o, le), u32 = (o: number) => v.getUint32(o, le);
  const ifd = (off: number, seen: Set<number>): { entries: Entry[]; ptr: Map<number, number> } => {
    const entries: Entry[] = [], ptr = new Map<number, number>();
    if (!off || off + 2 > t.length || seen.has(off)) return { entries, ptr };
    seen.add(off);
    const n = u16(off);
    for (let i = 0; i < n; i++) {
      const e = off + 2 + i * 12;
      if (e + 12 > t.length) break;
      const tag = u16(e), type = u16(e + 2), count = u32(e + 4);
      if (tag === EXIF_PTR || tag === GPS_PTR) { ptr.set(tag, u32(e + 8)); continue; }
      const size = SIZE[type];
      if (!size || DROP.has(tag) || tag === ORIENTATION) continue;
      const len = size * count;
      if (len > 65_000) continue;
      const at = len <= 4 ? e + 8 : u32(e + 8);
      if (at + len > t.length) continue;
      entries.push({ tag, type, count, bytes: t.slice(at, at + len) });
    }
    return { entries, ptr };
  };
  const seen = new Set<number>();
  const zero = ifd(u32(4), seen);
  const ex = ifd(zero.ptr.get(EXIF_PTR) ?? 0, seen);
  const gps = ifd(zero.ptr.get(GPS_PTR) ?? ex.ptr.get(GPS_PTR) ?? 0, seen);
  return { le, ifd0: zero.entries, exif: ex.entries, gps: gps.entries };
}

const str4 = (b: Uint8Array, o: number) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);

/** The EXIF block of a HEIC/HEIF file, as TIFF bytes, or null when it has none. */
export function heifExif(file: Uint8Array): Uint8Array | null {
  const v = new DataView(file.buffer, file.byteOffset, file.byteLength);
  /** Child boxes of [start, end): [type, payload start, box end]. */
  const boxes = (start: number, end: number) => {
    const out: [string, number, number][] = [];
    for (let o = start; o + 8 <= end;) {
      let size = v.getUint32(o), head = 8;
      if (size === 1) { size = Number(v.getBigUint64(o + 8)); head = 16; } else if (size === 0) size = end - o;
      if (size < head || o + size > end) break;
      out.push([str4(file, o + 4), o + head, o + size]);
      o += size;
    }
    return out;
  };
  const meta = boxes(0, file.length).find((b) => b[0] === 'meta');
  if (!meta) return null;
  const inner = boxes(meta[1] + 4, meta[2]); // meta is a full box: skip version and flags
  const iinf = inner.find((b) => b[0] === 'iinf'), iloc = inner.find((b) => b[0] === 'iloc');
  if (!iinf || !iloc) return null;
  // Find the Exif item's ID.
  let exifId = -1;
  {
    const ver = file[iinf[1]];
    const first = iinf[1] + 4 + (ver === 0 ? 2 : 4);
    for (const [type, p, end] of boxes(first, iinf[2])) {
      if (type !== 'infe') continue;
      const iv = file[p];
      if (iv < 2) continue;
      const id = iv === 2 ? v.getUint16(p + 4) : v.getUint32(p + 4);
      const at = p + 4 + (iv === 2 ? 2 : 4) + 2;
      if (at + 4 <= end && str4(file, at) === 'Exif') { exifId = id; break; }
    }
  }
  if (exifId < 0) return null;
  // Find its extents.
  let o = iloc[1];
  const ver = file[o]; o += 4;
  const sizes = v.getUint16(o); o += 2;
  const offSize = sizes >> 12, lenSize = (sizes >> 8) & 15, baseSize = (sizes >> 4) & 15, idxSize = ver >= 1 ? sizes & 15 : 0;
  const read = (n: number) => { let x = 0; for (let i = 0; i < n; i++) x = x * 256 + file[o + i]; o += n; return x; };
  const count = ver < 2 ? read(2) : read(4);
  for (let i = 0; i < count; i++) {
    const id = ver < 2 ? read(2) : read(4);
    const method = ver >= 1 ? read(2) & 15 : 0;
    read(2); // data reference index
    const base = read(baseSize);
    const extents = read(2);
    const parts: Uint8Array[] = [];
    for (let k = 0; k < extents; k++) {
      if (idxSize) read(idxSize);
      const off = read(offSize), len = read(lenSize);
      parts.push(file.subarray(base + off, base + off + len));
    }
    if (id !== exifId) continue;
    if (method !== 0) return null; // stored in an idat box: rare for EXIF
    const data = parts.length === 1 ? parts[0] : concat(parts);
    if (data.length < 8) return null;
    const tiffAt = 4 + new DataView(data.buffer, data.byteOffset).getUint32(0);
    return tiffAt < data.length ? data.slice(tiffAt) : null;
  }
  return null;
}

function concat(parts: Uint8Array[]) {
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

/* ---------------- Building from camera metadata ---------------- */

export interface CameraInfo {
  make?: string; model?: string; software?: string; artist?: string; description?: string;
  /** Local date and time the photo was taken. */
  taken?: { y: number; mo: number; d: number; h: number; mi: number; s: number };
  exposure?: number; fNumber?: number; iso?: number; focal?: number; focal35?: number; lens?: string; lensMake?: string;
  gps?: { lat: [number, number, number]; latRef: string; lon: [number, number, number]; lonRef: string; alt?: number; altRef?: number };
}

function ascii(tag: number, s: string): Entry {
  const b = new Uint8Array(s.length + 1);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 0x7f;
  return { tag, type: 2, count: b.length, bytes: b };
}
function rationals(tag: number, vals: [number, number][], signed = false): Entry {
  const b = new Uint8Array(vals.length * 8), v = new DataView(b.buffer);
  vals.forEach(([n, d], i) => { if (signed) { v.setInt32(i * 8, n); v.setInt32(i * 8 + 4, d); } else { v.setUint32(i * 8, n); v.setUint32(i * 8 + 4, d); } });
  return { tag, type: signed ? 10 : 5, count: vals.length, bytes: b };
}
function shorts(tag: number, vals: number[]): Entry {
  const b = new Uint8Array(vals.length * 2), v = new DataView(b.buffer);
  vals.forEach((x, i) => v.setUint16(i * 2, x));
  return { tag, type: 3, count: vals.length, bytes: b };
}
function bytes(tag: number, vals: number[], type = 1): Entry { return { tag, type, count: vals.length, bytes: Uint8Array.from(vals) }; }

/** A number as a rational with a sensible denominator. */
export function toRational(x: number, maxDen = 10_000): [number, number] {
  if (!Number.isFinite(x) || x <= 0) return [0, 1];
  if (x < 1) { const d = Math.round(1 / x); if (Math.abs(1 / d - x) / x < 0.01) return [1, d]; }
  let best: [number, number] = [Math.round(x), 1];
  for (const d of [1, 2, 4, 5, 8, 10, 16, 100, 1000, maxDen]) {
    const n = Math.round(x * d);
    if (Math.abs(n / d - x) < Math.abs(best[0] / best[1] - x) - 1e-12) best = [n, d];
    if (Math.abs(n / d - x) < 1e-9) return [n, d];
  }
  return best;
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

/** A new EXIF block (big-endian) from camera metadata, such as LibRaw's. */
export function fromCamera(c: CameraInfo): Exif {
  const ifd0: Entry[] = [], exif: Entry[] = [], gps: Entry[] = [];
  if (c.description) ifd0.push(ascii(0x010e, c.description));
  if (c.make) ifd0.push(ascii(0x010f, c.make));
  if (c.model) ifd0.push(ascii(0x0110, c.model));
  if (c.software) ifd0.push(ascii(0x0131, c.software));
  let when = '';
  if (c.taken && c.taken.y > 1900) {
    const t = c.taken;
    when = `${pad(t.y, 4)}:${pad(t.mo)}:${pad(t.d)} ${pad(t.h)}:${pad(t.mi)}:${pad(t.s)}`;
    ifd0.push(ascii(0x0132, when));
  }
  if (c.artist) ifd0.push(ascii(0x013b, c.artist));
  if (c.exposure && c.exposure > 0) exif.push(rationals(0x829a, [toRational(c.exposure)]));
  if (c.fNumber && c.fNumber > 0) exif.push(rationals(0x829d, [toRational(c.fNumber, 10)]));
  if (c.iso && c.iso > 0) exif.push(shorts(0x8827, [Math.min(65535, Math.round(c.iso))]));
  if (when) { exif.push(ascii(0x9003, when)); exif.push(ascii(0x9004, when)); }
  if (c.focal && c.focal > 0) exif.push(rationals(0x920a, [toRational(c.focal, 10)]));
  if (c.focal35 && c.focal35 > 0) exif.push(shorts(0xa405, [Math.round(c.focal35)]));
  if (c.lensMake) exif.push(ascii(0xa433, c.lensMake));
  if (c.lens) exif.push(ascii(0xa434, c.lens));
  if (c.gps) {
    const dms = (a: [number, number, number]) => a.map((x) => toRational(Math.abs(x), 10_000)) as [number, number][];
    gps.push(bytes(0x0000, [2, 3, 0, 0]));
    gps.push(ascii(0x0001, c.gps.latRef));
    gps.push(rationals(0x0002, dms(c.gps.lat)));
    gps.push(ascii(0x0003, c.gps.lonRef));
    gps.push(rationals(0x0004, dms(c.gps.lon)));
    if (c.gps.alt != null && Number.isFinite(c.gps.alt)) { gps.push(bytes(0x0005, [c.gps.altRef ? 1 : 0])); gps.push(rationals(0x0006, [toRational(Math.abs(c.gps.alt), 100)])); }
  }
  return { le: false, ifd0, exif, gps };
}

/* ---------------- Writing ---------------- */

/** Serialises EXIF as a TIFF block, with Orientation 1 and, if asked, without GPS. */
export function writeTiff(x: Exif, opts: { dropGps: boolean }): Uint8Array {
  const le = x.le;
  const gps = opts.dropGps ? [] : x.gps;
  const orient: Entry = { tag: ORIENTATION, type: 3, count: 1, bytes: new Uint8Array(2) };
  new DataView(orient.bytes.buffer).setUint16(0, 1, le);
  const keep = (e: Entry) => !opts.dropGps || !PLACE.has(e.tag);
  const ifd0 = [...x.ifd0.filter(keep), orient], exif = x.exif.filter(keep);
  // Pointer entries are filled in once offsets are known.
  const ptr = (tag: number): Entry => ({ tag, type: 4, count: 1, bytes: new Uint8Array(4) });
  const exifPtr = exif.length ? ptr(EXIF_PTR) : null, gpsPtr = gps.length ? ptr(GPS_PTR) : null;
  if (exifPtr) ifd0.push(exifPtr);
  if (gpsPtr) ifd0.push(gpsPtr);
  const lists = [ifd0, exif, gps].map((l) => [...l].sort((a, b) => a.tag - b.tag));
  const extra = (l: Entry[]) => l.reduce((s, e) => s + (e.bytes.length > 4 ? e.bytes.length + (e.bytes.length & 1) : 0), 0);
  const sizeOf = (l: Entry[]) => (l.length ? 2 + l.length * 12 + 4 + extra(l) : 0);
  const offs = [8, 8 + sizeOf(lists[0]), 8 + sizeOf(lists[0]) + sizeOf(lists[1])];
  if (exifPtr) new DataView(exifPtr.bytes.buffer).setUint32(0, offs[1], le);
  if (gpsPtr) new DataView(gpsPtr.bytes.buffer).setUint32(0, offs[2], le);
  const total = offs[2] + sizeOf(lists[2]);
  const out = new Uint8Array(total), v = new DataView(out.buffer);
  out.set(le ? [0x49, 0x49, 42, 0] : [0x4d, 0x4d, 0, 42]);
  v.setUint32(4, 8, le);
  lists.forEach((l, k) => {
    if (!l.length) return;
    let at = offs[k];
    let data = at + 2 + l.length * 12 + 4;
    v.setUint16(at, l.length, le); at += 2;
    for (const e of l) {
      v.setUint16(at, e.tag, le); v.setUint16(at + 2, e.type, le); v.setUint32(at + 4, e.count, le);
      if (e.bytes.length <= 4) out.set(e.bytes, at + 8);
      else { v.setUint32(at + 8, data, le); out.set(e.bytes, data); data += e.bytes.length + (e.bytes.length & 1); }
      at += 12;
    }
    v.setUint32(at, 0, le); // no next IFD (no thumbnail)
  });
  return out;
}

/** Multi-byte values built by fromCamera are big-endian; a block read from a file keeps its order. */

/** True if the EXIF has a GPS position. */
export const hasGps = (x: Exif | null) => !!x && x.gps.some((e) => e.tag === 2 || e.tag === 4);

/* ---------------- Putting EXIF into files ---------------- */

/** JPEG: an APP1 "Exif" segment right after the start marker. Skipped if it would be too big. */
export function jpegWithExif(jpeg: Uint8Array, tiff: Uint8Array): Uint8Array {
  const len = 2 + 6 + tiff.length;
  if (len > 0xffff || jpeg[0] !== 0xff || jpeg[1] !== 0xd8) return jpeg;
  const out = new Uint8Array(jpeg.length + 2 + len);
  out.set([0xff, 0xd8, 0xff, 0xe1, len >> 8, len & 255, 0x45, 0x78, 0x69, 0x66, 0, 0]);
  out.set(tiff, 12);
  out.set(jpeg.subarray(2), 12 + tiff.length);
  return out;
}

let crcTable: Uint32Array | null = null;
function crc32(b: Uint8Array) {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcTable[n] = c >>> 0; }
  }
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = crcTable[(c ^ b[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** PNG: an eXIf chunk right after IHDR. */
export function pngWithExif(png: Uint8Array, tiff: Uint8Array): Uint8Array {
  const v = new DataView(png.buffer, png.byteOffset, png.byteLength);
  if (str4(png, 12) !== 'IHDR') return png;
  const after = 8 + 8 + v.getUint32(8) + 4;
  const chunk = new Uint8Array(12 + tiff.length), cv = new DataView(chunk.buffer);
  cv.setUint32(0, tiff.length);
  chunk.set([0x65, 0x58, 0x49, 0x66], 4); // eXIf
  chunk.set(tiff, 8);
  cv.setUint32(8 + tiff.length, crc32(chunk.subarray(4, 8 + tiff.length)));
  return concat([png.subarray(0, after), chunk, png.subarray(after)]);
}

/** WebP: add an EXIF chunk, turning a simple file into the extended format (VP8X) if needed. */
export function webpWithExif(webp: Uint8Array, tiff: Uint8Array, w: number, h: number): Uint8Array {
  if (str4(webp, 0) !== 'RIFF' || str4(webp, 8) !== 'WEBP') return webp;
  const first = str4(webp, 12);
  const exif = new Uint8Array(8 + tiff.length + (tiff.length & 1)), ev = new DataView(exif.buffer);
  exif.set([0x45, 0x58, 0x49, 0x46], 0); ev.setUint32(4, tiff.length, true); exif.set(tiff, 8);
  if (first === 'VP8X') {
    // Extended already (e.g. with a colour profile): set the EXIF flag, drop any old EXIF chunk,
    // and put the new one after the image data (before XMP, as the format asks).
    const v = new DataView(webp.buffer, webp.byteOffset, webp.byteLength);
    const chunks: Uint8Array[] = [];
    let xmp: Uint8Array | null = null;
    for (let o = 12; o + 8 <= webp.length;) {
      const end = Math.min(webp.length, o + 8 + v.getUint32(o + 4, true) + (v.getUint32(o + 4, true) & 1));
      const id = str4(webp, o), c = webp.slice(o, end);
      if (id === 'VP8X') c[8] |= 0x08;
      if (id === 'XMP ') xmp = c; else if (id !== 'EXIF') chunks.push(c);
      o = end;
    }
    const out = concat([webp.subarray(0, 12), ...chunks, exif, ...(xmp ? [xmp] : [])]);
    new DataView(out.buffer).setUint32(4, out.length - 8, true);
    return out;
  }
  if (first !== 'VP8 ' && first !== 'VP8L') return webp;
  const body = webp.subarray(12);
  const vp8x = new Uint8Array(18), xv = new DataView(vp8x.buffer);
  vp8x.set([0x56, 0x50, 0x38, 0x58], 0); xv.setUint32(4, 10, true);
  vp8x[8] = 0x08; // EXIF present
  xv.setUint16(12, (w - 1) & 0xffff, true); vp8x[14] = ((w - 1) >> 16) & 255;
  xv.setUint16(15, (h - 1) & 0xffff, true); vp8x[17] = ((h - 1) >> 16) & 255;
  const out = concat([webp.subarray(0, 12), vp8x, body, exif]);
  new DataView(out.buffer).setUint32(4, out.length - 8, true);
  return out;
}
