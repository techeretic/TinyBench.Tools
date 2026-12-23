export interface RGB { r: number; g: number; b: number; a: number }

let ctx: CanvasRenderingContext2D | null = null;
/** Parse any CSS color string the browser understands. */
export function parseColor(input: string): RGB | null {
  const s = input.trim();
  if (!s) return null;
  if (!CSS.supports('color', s)) return null;
  ctx ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  ctx.clearRect(0, 0, 1, 1);
  ctx.fillStyle = '#000';
  ctx.fillStyle = s;
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
  return { r, g, b, a: +(a / 255).toFixed(3) };
}

const h2 = (n: number) => Math.round(n).toString(16).padStart(2, '0');
export const toHex = ({ r, g, b, a }: RGB) => `#${h2(r)}${h2(g)}${h2(b)}${a < 1 ? h2(a * 255) : ''}`;
export const toRgbString = ({ r, g, b, a }: RGB) => (a < 1 ? `rgb(${r} ${g} ${b} / ${a})` : `rgb(${r}, ${g}, ${b})`);

export function toHsl({ r, g, b }: RGB) {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0, s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    h = max === rn ? (gn - bn) / d + (gn < bn ? 6 : 0) : max === gn ? (bn - rn) / d + 2 : (rn - gn) / d + 4;
    h *= 60;
  }
  return { h: Math.round(h), s: Math.round(s * 100), l: Math.round(l * 100) };
}
export const toHslString = (c: RGB) => { const { h, s, l } = toHsl(c); return `hsl(${h}, ${s}%, ${l}%)`; };

export function hslToRgb(h: number, s: number, l: number): RGB {
  s /= 100; l /= 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return { r: Math.round(f(0) * 255), g: Math.round(f(8) * 255), b: Math.round(f(4) * 255), a: 1 };
}

const lin = (c: number) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };

export function toOklch({ r, g, b }: RGB) {
  const [R, G, B] = [lin(r), lin(g), lin(b)];
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const Bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const C = Math.sqrt(A * A + Bb * Bb);
  let H = (Math.atan2(Bb, A) * 180) / Math.PI;
  if (H < 0) H += 360;
  return { l: L, c: C, h: C < 0.0001 ? 0 : H };
}
export const toOklchString = (c: RGB) => { const o = toOklch(c); return `oklch(${(o.l * 100).toFixed(1)}% ${o.c.toFixed(3)} ${o.h.toFixed(1)})`; };

/** WCAG 2 relative luminance and contrast ratio. */
export const luminance = ({ r, g, b }: RGB) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
export function contrast(a: RGB, b: RGB) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

/**
 * A ratio to show with two decimals, cut down and never rounded up: 4.496 is "4.49", because
 * the limit is 4.5 and "4.50:1 Fail" would contradict itself. (WCAG says the same: no rounding up.)
 */
export const displayRatio = (ratio: number) => Math.floor(ratio * 100 + 1e-9) / 100;

const enc = (x: number) => (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);
function oklchRaw(L: number, C: number, H: number) {
  const a = C * Math.cos((H * Math.PI) / 180);
  const b = C * Math.sin((H * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
}
/** OKLCH (L 0–1) to sRGB, reducing chroma until the colour fits the sRGB gamut. */
export function oklchToRgb(L: number, C: number, H: number): RGB {
  let c = C;
  let rgb = oklchRaw(L, c, H);
  for (let i = 0; i < 30 && rgb.some((v) => v < -0.0005 || v > 1.0005); i++) { c *= 0.92; rgb = oklchRaw(L, c, H); }
  const [r, g, b] = rgb.map((v) => Math.round(Math.min(1, Math.max(0, enc(Math.min(1, Math.max(0, v))))) * 255));
  return { r, g, b, a: 1 };
}
