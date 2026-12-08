// Photo Editor (TOOL-122): adjustments on the graphics chip (WebGL2), so sliders update live.
// One fragment shader applies every adjustment in a single pass; local contrast ("clarity")
// reads a blurred copy from the source's mipmaps, so it costs one extra texture read.
// The pure parts (settings, presets, .cube parsing) are unit-tested in Node.

export interface Adjust {
  exposure: number; brightness: number; contrast: number;
  highlights: number; shadows: number; whites: number; blacks: number;
  temperature: number; tint: number; saturation: number; vibrance: number;
  sharpness: number; clarity: number; vignette: number; grain: number;
}
export type AdjustKey = keyof Adjust;

/** Sliders, in display order: [key, label, min]. All run to 100; 0 is "no change". */
export const SLIDERS: { group: string; items: [AdjustKey, string, number][] }[] = [
  { group: 'Light', items: [['exposure', 'Exposure', -100], ['brightness', 'Brightness', -100], ['contrast', 'Contrast', -100], ['highlights', 'Highlights', -100], ['shadows', 'Shadows', -100], ['whites', 'Whites', -100], ['blacks', 'Blacks', -100]] },
  { group: 'Color', items: [['temperature', 'Temperature', -100], ['tint', 'Tint', -100], ['saturation', 'Saturation', -100], ['vibrance', 'Vibrance', -100]] },
  { group: 'Detail and effects', items: [['sharpness', 'Sharpness', 0], ['clarity', 'Clarity', -100], ['vignette', 'Vignette', -100], ['grain', 'Grain', 0]] },
];

export const NEUTRAL: Adjust = {
  exposure: 0, brightness: 0, contrast: 0, highlights: 0, shadows: 0, whites: 0, blacks: 0,
  temperature: 0, tint: 0, saturation: 0, vibrance: 0, sharpness: 0, clarity: 0, vignette: 0, grain: 0,
};

export interface Look { name: string; adjust: Partial<Adjust> }

/** Built-in looks. Each is a set of slider values, so it can be fine-tuned afterwards. */
export const LOOKS: Look[] = [
  { name: 'Natural', adjust: { contrast: 8, shadows: 12, highlights: -10, vibrance: 15, sharpness: 15 } },
  { name: 'Vivid', adjust: { contrast: 20, saturation: 18, vibrance: 30, clarity: 15, sharpness: 20 } },
  { name: 'Warm', adjust: { temperature: 30, tint: 5, vibrance: 10, shadows: 8 } },
  { name: 'Cool', adjust: { temperature: -28, tint: -4, contrast: 6, highlights: -8 } },
  { name: 'Matte', adjust: { contrast: -18, blacks: 30, highlights: -15, saturation: -10 } },
  { name: 'Faded', adjust: { contrast: -25, blacks: 40, whites: -15, saturation: -25, temperature: 8 } },
  { name: 'Film', adjust: { contrast: 12, blacks: 18, temperature: 12, saturation: -8, grain: 30, vignette: -20 } },
  { name: 'Golden', adjust: { temperature: 45, tint: 10, exposure: 6, shadows: 15, vibrance: 20, vignette: -15 } },
  { name: 'Dramatic', adjust: { contrast: 35, clarity: 40, highlights: -35, shadows: 25, saturation: -10, vignette: -35 } },
  { name: 'Soft', adjust: { contrast: -15, clarity: -30, highlights: -10, brightness: 8 } },
  { name: 'Black & white', adjust: { saturation: -100, contrast: 15, clarity: 10 } },
  { name: 'Noir', adjust: { saturation: -100, contrast: 45, blacks: -20, clarity: 30, vignette: -40, grain: 20 } },
];

export const withLook = (l: Look): Adjust => ({ ...NEUTRAL, ...l.adjust });
export const isNeutral = (a: Adjust) => (Object.keys(NEUTRAL) as AdjustKey[]).every((k) => a[k] === 0);

// ---- User presets (localStorage) -----------------------------------------------------------

const PRESETS = 'tb:photo-editor:presets';
export function loadPresets(): Look[] {
  try {
    const v = JSON.parse(localStorage.getItem(PRESETS) || '[]');
    return Array.isArray(v) ? v.filter((p) => p && typeof p.name === 'string' && p.adjust && typeof p.adjust === 'object') : [];
  } catch { return []; }
}
export const savePresets = (p: Look[]) => localStorage.setItem(PRESETS, JSON.stringify(p));

/** Only the non-zero values, so presets stay small and readable. */
export const changed = (a: Adjust): Partial<Adjust> => Object.fromEntries(Object.entries(a).filter(([, v]) => v !== 0)) as Partial<Adjust>;

// ---- .cube color lookup tables ------------------------------------------------------------

export interface Lut { name: string; size: number; data: Float32Array /* RGBA, red fastest */ }

/** Parses an Adobe/Resolve-style .cube 3D LUT. Throws a readable error for anything else. */
export function parseCube(text: string, name = 'LUT'): Lut {
  let size = 0;
  let min = [0, 0, 0], max = [1, 1, 1];
  const rows: number[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim();
    if (!line) continue;
    const [key, ...rest] = line.split(/\s+/);
    const up = key.toUpperCase();
    if (up === 'TITLE') continue;
    if (up === 'LUT_1D_SIZE') throw new Error('This is a 1D LUT. Choose a 3D .cube file.');
    if (up === 'LUT_3D_SIZE') { size = Number(rest[0]); continue; }
    if (up === 'DOMAIN_MIN') { min = rest.map(Number); continue; }
    if (up === 'DOMAIN_MAX') { max = rest.map(Number); continue; }
    if (up === 'LUT_3D_INPUT_RANGE') { min = [Number(rest[0]), Number(rest[0]), Number(rest[0])]; max = [Number(rest[1]), Number(rest[1]), Number(rest[1])]; continue; }
    if (/^[-+.\d]/.test(key)) {
      const v = [key, ...rest].slice(0, 3).map(Number);
      if (v.length !== 3 || v.some((x) => !Number.isFinite(x))) throw new Error(`Couldn’t read this line of the LUT: “${raw.trim()}”`);
      rows.push(...v);
    }
  }
  if (!Number.isInteger(size) || size < 2 || size > 128) throw new Error('No LUT_3D_SIZE in this file (it should be between 2 and 128).');
  if (rows.length !== size ** 3 * 3) throw new Error(`The LUT should have ${size ** 3} entries but has ${rows.length / 3}.`);
  const data = new Float32Array(size ** 3 * 4);
  for (let i = 0; i < size ** 3; i++) {
    for (let c = 0; c < 3; c++) data[i * 4 + c] = (rows[i * 3 + c] - min[c]) / ((max[c] - min[c]) || 1);
    data[i * 4 + 3] = 1;
  }
  return { name, size, data };
}

// ---- Renderer -----------------------------------------------------------------------------

const VERT = `#version 300 es
in vec2 p; out vec2 uv;
void main() { uv = vec2(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5); gl_Position = vec4(p, 0.0, 1.0); }`;

const FRAG = `#version 300 es
precision highp float;
precision highp sampler3D;
in vec2 uv; out vec4 o;
uniform sampler2D src; uniform sampler3D lut;
uniform float lutMix, lutSize, blurLod, aspect, seed;
uniform vec2 texel;
uniform float ex, br, ct, hi, sh, wh, bk, tp, tn, sa, vi, sp, cl, vg, gr;
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 lin(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
vec3 srgb(vec3 c) { c = max(c, 0.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + seed) * 43758.5453); }
void main() {
  vec4 s = texture(src, uv);
  vec3 c = s.rgb;
  // Detail: sharpening against the 4 neighbours, clarity against a wide blur (mipmaps).
  vec3 nb = (texture(src, uv + vec2(texel.x, 0.0)).rgb + texture(src, uv - vec2(texel.x, 0.0)).rgb
           + texture(src, uv + vec2(0.0, texel.y)).rgb + texture(src, uv - vec2(0.0, texel.y)).rgb) * 0.25;
  c += (c - nb) * sp * 2.0;
  float L0 = luma(c);
  float Lb = luma(textureLod(src, uv, blurLod).rgb);
  c += (L0 - Lb) * cl * 1.2 * (4.0 * L0 * (1.0 - L0) + 0.1);
  // Exposure and white balance, in linear light.
  vec3 l = lin(clamp(c, 0.0, 1.0)) * exp2(ex * 2.0);
  l *= vec3(1.0 + tp * 0.3, 1.0 - tn * 0.25, 1.0 - tp * 0.3) * vec3(1.0 + tn * 0.08, 1.0, 1.0 + tn * 0.08);
  c = srgb(l);
  // Whites and blacks move the end points.
  float bp = -bk * 0.12, wp = 1.0 - wh * 0.25;
  c = (c - bp) / (wp - bp);
  // Brightness bends the mid-tones; contrast is an S-curve around middle grey.
  c = pow(max(c, 0.0), vec3(exp2(-br * 0.9)));
  vec3 cc = clamp(c, 0.0, 1.0);
  vec3 sc = cc * cc * (3.0 - 2.0 * cc);
  c = ct >= 0.0 ? mix(c, sc, ct) : mix(c, vec3(0.5) + (c - 0.5) * 0.6, -ct);
  // Highlights and shadows: lift or lower each end, keeping the hue.
  float L = max(luma(c), 1e-4);
  float dL = sh * 0.45 * pow(1.0 - clamp(L, 0.0, 1.0), 2.0) * clamp(L * 3.0, 0.15, 1.0)
           + hi * 0.45 * pow(clamp(L, 0.0, 1.0), 2.0);
  c *= max(L + dL, 0.0) / L;
  // Saturation and vibrance (vibrance protects colours that are already strong).
  L = luma(c);
  c = mix(vec3(L), c, 1.0 + sa);
  float sat = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
  c = mix(vec3(L), c, 1.0 + vi * (1.0 - clamp(sat, 0.0, 1.0)));
  c = clamp(c, 0.0, 1.0);
  // Color grading with a 3D LUT.
  if (lutMix > 0.0) c = mix(c, texture(lut, (c * (lutSize - 1.0) + 0.5) / lutSize).rgb, lutMix);
  // Vignette (negative darkens the corners) and grain.
  vec2 d = (uv - 0.5) * vec2(aspect, 1.0) / max(aspect, 1.0) * 2.0;
  float r = length(d) / 1.4142;
  c *= 1.0 + vg * smoothstep(0.35, 1.0, r) * (vg < 0.0 ? 1.0 : 0.6);
  if (gr > 0.0) c += (hash(floor(uv / texel / 1.5)) - 0.5) * gr * 0.18;
  o = vec4(clamp(c, 0.0, 1.0), s.a);
}`;

/** The uniform for each slider. Slider values are -100…100, the shader takes -1…1. */
const UNI: Record<AdjustKey, string> = {
  exposure: 'ex', brightness: 'br', contrast: 'ct', highlights: 'hi', shadows: 'sh', whites: 'wh', blacks: 'bk',
  temperature: 'tp', tint: 'tn', saturation: 'sa', vibrance: 'vi', sharpness: 'sp', clarity: 'cl', vignette: 'vg', grain: 'gr',
};

export class PhotoRenderer {
  readonly gl: WebGL2RenderingContext;
  private prog: WebGLProgram;
  private tex: WebGLTexture;
  private lutTex: WebGLTexture;
  private loc: Record<string, WebGLUniformLocation | null> = {};
  private lutSize = 2;
  hasLut = false;
  w = 0;
  h = 0;

  constructor(readonly canvas: HTMLCanvasElement | OffscreenCanvas, preserve = false) {
    const gl = canvas.getContext('webgl2', { premultipliedAlpha: false, preserveDrawingBuffer: preserve, antialias: false }) as WebGL2RenderingContext | null;
    if (!gl) throw new Error('This browser can’t run the photo editor: it needs WebGL 2.');
    this.gl = gl;
    const sh = (type: number, code: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, code); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'Shader error');
      return s;
    };
    const p = gl.createProgram()!;
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'Shader error');
    this.prog = p;
    gl.useProgram(p);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(p, 'p');
    gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    for (const n of ['src', 'lut', 'lutMix', 'lutSize', 'blurLod', 'aspect', 'seed', 'texel', ...Object.values(UNI)]) this.loc[n] = gl.getUniformLocation(p, n);
    gl.uniform1i(this.loc.src, 0); gl.uniform1i(this.loc.lut, 1);
    this.tex = gl.createTexture()!;
    this.lutTex = gl.createTexture()!;
    this.setLut(null);
  }

  get maxSize() { return this.gl.getParameter(this.gl.MAX_TEXTURE_SIZE) as number; }

  /** Uploads the photo, with mipmaps for the clarity blur. */
  setSource(img: TexImageSource & { width: number; height: number }) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.w = img.width; this.h = img.height;
  }

  setLut(lut: Lut | null) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_3D, this.lutTex);
    const size = lut?.size ?? 2;
    const data = lut?.data ?? new Float32Array(2 ** 3 * 4).fill(0);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA16F, size, size, size, 0, gl.RGBA, gl.FLOAT, data);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_3D, p, gl.LINEAR);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, p, gl.CLAMP_TO_EDGE);
    gl.activeTexture(gl.TEXTURE0);
    this.lutSize = size; this.hasLut = !!lut;
  }

  /** Draws the photo with these settings, at the canvas's size (by default, the photo's). */
  render(a: Adjust, lutMix = 0, width = this.w, height = this.h) {
    const gl = this.gl;
    if (this.canvas.width !== width) this.canvas.width = width;
    if (this.canvas.height !== height) this.canvas.height = height;
    gl.viewport(0, 0, width, height);
    gl.useProgram(this.prog);
    for (const k of Object.keys(UNI) as AdjustKey[]) gl.uniform1f(this.loc[UNI[k]], a[k] / 100);
    gl.uniform1f(this.loc.lutMix, this.hasLut ? lutMix : 0);
    gl.uniform1f(this.loc.lutSize, this.lutSize);
    // The clarity blur covers about 1/100 of the photo's long side, whatever its resolution.
    gl.uniform1f(this.loc.blurLod, Math.max(0, Math.log2(Math.max(this.w, this.h) / 100)));
    gl.uniform1f(this.loc.aspect, width / height);
    gl.uniform1f(this.loc.seed, 3.7);
    gl.uniform2f(this.loc.texel, 1 / width, 1 / height);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  dispose() { this.gl.getExtension('WEBGL_lose_context')?.loseContext(); }
}

/** Red, green, blue and brightness counts in 64 bins, from a small copy of the image. */
export function histogram(src: CanvasImageSource & { width: number; height: number }): number[][] {
  const k = Math.min(1, 256 / Math.max(src.width, src.height));
  const w = Math.max(1, Math.round(src.width * k)), h = Math.max(1, Math.round(src.height * k));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(src, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;
  const bins = [0, 1, 2, 3].map(() => new Array(64).fill(0));
  for (let i = 0; i < d.length; i += 4) {
    bins[0][d[i] >> 2]++; bins[1][d[i + 1] >> 2]++; bins[2][d[i + 2] >> 2]++;
    bins[3][Math.round(0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) >> 2]++;
  }
  return bins;
}
