// Presets shared by Gradient Generator, Box Shadow Generator and Screenshot Beautifier (TOOL-124).

import { messages } from '../i18n';
import en from '../i18n/en/design-presets';

const t = messages('design-presets', en);
/** The ids of gradients and shadows. */
export type PresetName = keyof typeof en;
/** What a gradient or shadow is called in the page's language. */
export const presetName = (id: PresetName) => t(id);

export type GradientKind = 'linear' | 'radial' | 'conic';
export interface Gradient { name: string; kind: GradientKind; angle: number; stops: [string, number][] }

export const GRADIENTS: (Gradient & { name: PresetName })[] = [
  { name: 'Dusk', kind: 'linear', angle: 135, stops: [['#4f46e5', 0], ['#db2777', 100]] },
  { name: 'Lagoon', kind: 'linear', angle: 160, stops: [['#0ea5e9', 0], ['#14b8a6', 55], ['#a3e635', 100]] },
  { name: 'Ember', kind: 'radial', angle: 0, stops: [['#fde68a', 0], ['#f97316', 45], ['#7c2d12', 100]] },
  { name: 'Prism', kind: 'conic', angle: 0, stops: [['#ef4444', 0], ['#f59e0b', 25], ['#10b981', 50], ['#6366f1', 75], ['#ef4444', 100]] },
  { name: 'Mist', kind: 'linear', angle: 180, stops: [['#f8fafc', 0], ['#cbd5e1', 100]] },
];

/** The gradient as a CSS value. */
export const gradientCss = (g: Gradient) => {
  const list = g.stops.map(([c, p]) => `${c} ${p}%`).join(', ');
  return g.kind === 'linear' ? `linear-gradient(${g.angle}deg, ${list})` : g.kind === 'radial' ? `radial-gradient(circle at center, ${list})` : `conic-gradient(from ${g.angle}deg at center, ${list})`;
};

export interface ShadowLayer { x: number; y: number; blur: number; spread: number; color: string; alpha: number; inset: boolean }
const L = (x: number, y: number, blur: number, spread: number, alpha: number, color = '#000000', inset = false): ShadowLayer => ({ x, y, blur, spread, color, alpha, inset });

export const SHADOWS: [PresetName, ShadowLayer[]][] = [
  ['Subtle', [L(0, 1, 2, 0, 0.06), L(0, 1, 3, 0, 0.1)]],
  ['Card', [L(0, 1, 3, 0, 0.08), L(0, 4, 12, -2, 0.1)]],
  ['Soft lift', [L(0, 2, 4, 0, 0.04), L(0, 8, 16, -4, 0.08), L(0, 24, 48, -12, 0.14)]],
  ['Floating', [L(0, 30, 60, -12, 0.25), L(0, 18, 36, -18, 0.3)]],
  ['Sharp', [L(6, 6, 0, 0, 1, '#16161d')]],
  ['Inset', [L(0, 2, 6, 0, 0.12, '#000000', true)]],
  ['Glow', [L(0, 0, 0, 3, 0.35, '#4f46e5'), L(0, 0, 24, 4, 0.35, '#4f46e5')]],
];

export const rgba = (hex: string, a: number) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(' ')} / ${+a.toFixed(2)})`;
export const layerCss = (l: ShadowLayer) => `${l.inset ? 'inset ' : ''}${l.x}px ${l.y}px ${l.blur}px ${l.spread}px ${rgba(l.color, l.alpha)}`;

