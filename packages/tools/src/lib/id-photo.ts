// ID Photo Maker (TOOL-125): document presets, where the head goes, and the print sheet.
// Sizes are in millimetres and become pixels at the chosen DPI. "Head" means chin to the top
// of the head (crown, hair included), as the official guidance measures it. No browser APIs
// except the sheet and JPEG density helpers at the end.

export interface Preset {
  id: string;
  label: string;
  /** Photo size, mm. */
  w: number;
  h: number;
  /** Head height (chin to crown), mm. */
  head: [number, number];
  /** Eye line, mm from the bottom edge, if the document sets one. */
  eyes?: [number, number];
  /** Space above the crown, mm, if the document sets one (used when it sets no eye line). */
  top?: [number, number];
  background: string;
  note: string;
}

const IN = 25.4;

/**
 * Presets from each issuer's published photo rules (checked 2026-12). Sizes are exact; head and
 * eye ranges are the published limits, and the tool aims for their middle.
 */
export const PRESETS: Preset[] = [
  { id: 'us-passport', label: 'United States: passport or visa (2 × 2 in)', w: 2 * IN, h: 2 * IN, head: [1 * IN, 1.375 * IN], eyes: [1.125 * IN, 1.375 * IN], background: '#ffffff', note: 'Head 1 to 1 3/8 in from chin to top of head; eyes 1 1/8 to 1 3/8 in from the bottom; white or off-white background.' },
  { id: 'uk-passport', label: 'United Kingdom: passport (35 × 45 mm)', w: 35, h: 45, head: [29, 34], top: [3, 6], background: '#e9e9e7', note: 'Head 29 to 34 mm from chin to crown; plain light grey or cream background.' },
  { id: 'eu-passport', label: 'EU / Schengen: passport, ID card or visa (35 × 45 mm)', w: 35, h: 45, head: [32, 36], top: [3, 5], background: '#f2f2f2', note: 'Head 32 to 36 mm from chin to crown (70–80% of the photo); plain light background.' },
  { id: 'in-passport', label: 'India: passport (35 × 45 mm)', w: 35, h: 45, head: [32, 36], top: [3, 5], background: '#ffffff', note: 'Face about 80% of the photo; plain white background.' },
  { id: 'in-visa', label: 'India: visa or OCI (2 × 2 in)', w: 2 * IN, h: 2 * IN, head: [1 * IN, 1.375 * IN], eyes: [1.125 * IN, 1.375 * IN], background: '#ffffff', note: 'Head 1 to 1 3/8 in; eyes 1 1/8 to 1 3/8 in from the bottom; plain white background.' },
  { id: 'ca-passport', label: 'Canada: passport (50 × 70 mm)', w: 50, h: 70, head: [31, 36], top: [9, 15], background: '#ffffff', note: 'Head 31 to 36 mm from chin to crown; plain white or light background.' },
  { id: 'cn-visa', label: 'China: passport or visa (33 × 48 mm)', w: 33, h: 48, head: [28, 33], top: [3, 5], background: '#ffffff', note: 'Head 28 to 33 mm high and 15 to 22 mm wide; 3 to 5 mm above the head; white background.' },
];

export const mmToPx = (mm: number, dpi: number) => Math.round((mm / IN) * dpi);
export const pxToMm = (px: number, dpi: number) => (px / dpi) * IN;
export const presetPx = (p: Preset, dpi = 300) => ({ w: mmToPx(p.w, dpi), h: mmToPx(p.h, dpi) });
const mid = ([a, b]: [number, number]) => (a + b) / 2;

/** Where the face is in the source photo: eyes (centre and tilt), chin and crown, in its pixels. */
export interface Face {
  eyeX: number;
  eyeY: number;
  /** Tilt of the eye line, radians (positive: the right-hand eye is lower). */
  angle: number;
  chinY: number;
  crownY: number;
}

/** Eyes from the detector's five landmarks (two eyes first), the line from the left one to the right one. */
export function eyesFrom(points: number[]) {
  const [ax, ay, bx, by] = points;
  const [l, r] = ax <= bx ? [[ax, ay], [bx, by]] : [[bx, by], [ax, ay]];
  return { x: (l[0] + r[0]) / 2, y: (l[1] + r[1]) / 2, angle: Math.atan2(r[1] - l[1], r[0] - l[0]), dist: Math.hypot(r[0] - l[0], r[1] - l[1]) };
}

/**
 * The top of the head from a subject mask (alpha 0–255, mw × mh, covering the region rx, ry,
 * rw, rh of the photo): the highest row, within the face's width, where the mask is solid.
 */
export function crownFromMask(mask: Uint8ClampedArray, mw: number, mh: number, region: { x: number; y: number; w: number; h: number }, faceX0: number, faceX1: number, eyeY: number): number | null {
  const sx = mw / region.w, sy = mh / region.h;
  const c0 = Math.max(0, Math.floor((faceX0 - region.x) * sx)), c1 = Math.min(mw - 1, Math.ceil((faceX1 - region.x) * sx));
  const lastRow = Math.min(mh - 1, Math.floor((eyeY - region.y) * sy));
  const need = Math.max(2, Math.round((c1 - c0 + 1) * 0.08)); // a few solid pixels, not one stray hair
  for (let row = 0; row <= lastRow; row++) {
    let n = 0;
    for (let c = c0; c <= c1; c++) if (mask[row * mw + c] > 127) n++;
    if (n >= need) return region.y + row / sy;
  }
  return null;
}

export interface Placement {
  /** Scale from photo pixels to output pixels. */
  scale: number;
  /** Rotation applied about the eye centre, radians (undoes the tilt). */
  rotate: number;
  /** Where the eye centre lands in the output, px. */
  eyeX: number;
  eyeY: number;
  /** Results, mm. */
  headMm: number;
  eyesFromBottomMm: number;
  topMm: number;
}

/**
 * Places the face: head height at the middle of the preset's range (times `size`, 1 = middle),
 * eyes level, centred across, and the eye line or the space above the head at the middle of its
 * range, then moved by `shiftMm` (positive: down).
 */
export function place(face: Face, p: Preset, dpi = 300, size = 1, shiftMm = 0): Placement {
  const { w: W, h: H } = presetPx(p, dpi);
  const headPx = face.chinY - face.crownY;
  const targetHead = (mid(p.head) / IN) * dpi * size;
  const scale = targetHead / headPx;
  const eyeToCrown = (face.eyeY - face.crownY) * scale;
  let eyeY = p.eyes ? H - (mid(p.eyes) / IN) * dpi : (mid(p.top ?? [4, 4]) / IN) * dpi + eyeToCrown;
  eyeY += (shiftMm / IN) * dpi;
  const top = eyeY - eyeToCrown;
  return {
    scale, rotate: -face.angle, eyeX: W / 2, eyeY,
    headMm: pxToMm(targetHead, dpi), eyesFromBottomMm: pxToMm(H - eyeY, dpi), topMm: pxToMm(top, dpi),
  };
}

export interface Check { ok: boolean | null; text: string }

const inRange = (v: number, [a, b]: [number, number], tol = 0.25) => v >= a - tol && v <= b + tol;
const mm = (v: number) => `${v.toFixed(1)} mm`;

/** Measured checks for a placement (null `ok` = for the person to check). */
export function checks(pl: Placement, p: Preset, f: { tiltDeg: number; yaw: number; light: number; upscale: number; crownCut: boolean }): Check[] {
  const out: Check[] = [
    { ok: inRange(pl.headMm, p.head), text: `Head height ${mm(pl.headMm)} (allowed ${mm(p.head[0])} to ${mm(p.head[1])})` },
  ];
  if (p.eyes) out.push({ ok: inRange(pl.eyesFromBottomMm, p.eyes), text: `Eyes ${mm(pl.eyesFromBottomMm)} from the bottom (allowed ${mm(p.eyes[0])} to ${mm(p.eyes[1])})` });
  if (p.top) out.push({ ok: inRange(pl.topMm, p.top), text: `Space above the head ${mm(pl.topMm)} (allowed ${mm(p.top[0])} to ${mm(p.top[1])})` });
  out.push(
    Math.abs(f.tiltDeg) < 0.5
      ? { ok: true, text: 'Head is level' }
      : { ok: Math.abs(f.tiltDeg) <= 8, text: `Head tilt of ${Math.abs(f.tiltDeg).toFixed(1)}° straightened${Math.abs(f.tiltDeg) > 8 ? ': retake with the head upright' : ''}` },
    { ok: f.yaw < 0.12, text: f.yaw < 0.12 ? 'Facing the camera' : 'The face seems turned to one side: face the camera straight on' },
    { ok: f.light < 0.25, text: f.light < 0.25 ? 'Even light on the face' : 'One side of the face is darker: there may be a shadow' },
    { ok: f.upscale <= 1.6, text: f.upscale <= 1.6 ? 'Enough detail for print' : 'The face is small in this photo: it will print soft. Use a closer or larger photo' },
  );
  if (f.crownCut) out.push({ ok: false, text: 'The top of the head is cut off in the photo: the head size may be wrong' });
  out.push(
    { ok: null, text: 'Eyes open and clearly visible, no glare on glasses' },
    { ok: null, text: 'Neutral expression, mouth closed (most documents ask for this)' },
    { ok: null, text: 'No hat or head covering, unless worn every day for religious or medical reasons' },
  );
  return out;
}

/** Copies of a w × h photo that fit on a sheet (both px), with gaps for cutting, centred. */
export function sheetLayout(sw: number, sh: number, w: number, h: number, gap: number) {
  const cols = Math.max(0, Math.floor((sw - gap) / (w + gap)));
  const rows = Math.max(0, Math.floor((sh - gap) / (h + gap)));
  const x0 = (sw - (cols * w + (cols - 1) * gap)) / 2, y0 = (sh - (rows * h + (rows - 1) * gap)) / 2;
  const cells: { x: number; y: number }[] = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) cells.push({ x: Math.round(x0 + c * (w + gap)), y: Math.round(y0 + r * (h + gap)) });
  return cells;
}

/**
 * The most copies that fit, trying gaps of 4, 2 and 0 mm (in px, given): fewer gaps only when they
 * fit more copies. With no gap, cut lines go between copies instead of marks in the gaps.
 */
export function bestSheet(sw: number, sh: number, w: number, h: number, gaps: number[]) {
  let best = { cells: sheetLayout(sw, sh, w, h, gaps[0]), gap: gaps[0] };
  for (const g of gaps.slice(1)) {
    const cells = sheetLayout(sw, sh, w, h, g);
    if (cells.length > best.cells.length) best = { cells, gap: g };
  }
  return best;
}

export const SHEETS = [
  { id: '4x6', label: '4 × 6 in', w: 6 * IN, h: 4 * IN },
  { id: '10x15', label: '10 × 15 cm', w: 150, h: 100 },
] as const;

/** Sets the pixel density in a JPEG's JFIF header (canvas JPEGs carry one, at 72 or 1 dpi). */
export function setJpegDpi(bytes: Uint8Array, dpi: number): Uint8Array {
  // SOI, then APP0 "JFIF\0": units at offset 13, X density 14–15, Y density 16–17.
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff && bytes[3] === 0xe0 && String.fromCharCode(...bytes.subarray(6, 11)) === 'JFIF\0') {
    const out = bytes.slice();
    out[13] = 1;
    out[14] = dpi >> 8; out[15] = dpi & 255;
    out[16] = dpi >> 8; out[17] = dpi & 255;
    return out;
  }
  // No JFIF header: insert one.
  const app0 = Uint8Array.from([0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 1, dpi >> 8, dpi & 255, dpi >> 8, dpi & 255, 0, 0]);
  const out = new Uint8Array(bytes.length + app0.length);
  out.set(bytes.subarray(0, 2)); out.set(app0, 2); out.set(bytes.subarray(2), 2 + app0.length);
  return out;
}

/** Reads the JFIF density back (dots per inch), for tests. */
export function jpegDpi(bytes: Uint8Array): number | null {
  if (String.fromCharCode(...bytes.subarray(6, 11)) !== 'JFIF\0' || bytes[13] !== 1) return null;
  return (bytes[14] << 8) | bytes[15];
}
