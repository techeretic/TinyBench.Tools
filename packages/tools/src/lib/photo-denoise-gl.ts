// Photo Noise Remover (#12), classic mode on the graphics chip: the same two filters as
// classicCpu in photo-denoise.ts (non-local means on luminance, then a cross-bilateral filter on
// colour), as WebGL2 shaders on 32-bit float textures, in tiles so big photos fit.
import { Stopped } from './stopped';
import { CHROMA_R, NLM_P, NLM_R, classicCpu, classicParams, fromYcc, type Img16 } from './photo-denoise';

const KR = 0.299, KG = 0.587, KB = 0.114;
/** Tile size (without its margin), and the margin both passes need around it. */
const T = 1024, PAD = NLM_R + NLM_P + CHROMA_R;

const VS = `#version 300 es
in vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }`;

const LUMA = `#version 300 es
precision highp float;
uniform highp sampler2D src; uniform float s2; uniform float h2;
out vec4 o;
float Y(ivec2 q) { return texelFetch(src, clamp(q, ivec2(0), textureSize(src, 0) - 1), 0).r; }
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  float sum = 0.0, ws = 0.0, wmax = 0.0;
  for (int dy = -${NLM_R}; dy <= ${NLM_R}; dy++) for (int dx = -${NLM_R}; dx <= ${NLM_R}; dx++) {
    if (dx == 0 && dy == 0) continue;
    float d2 = 0.0;
    for (int j = -${NLM_P}; j <= ${NLM_P}; j++) for (int i = -${NLM_P}; i <= ${NLM_P}; i++) {
      float e = Y(c + ivec2(i, j)) - Y(c + ivec2(dx + i, dy + j)); d2 += e * e;
    }
    float w = exp(-max(d2 / ${(2 * NLM_P + 1) ** 2}.0 - s2, 0.0) / h2);
    sum += w * Y(c + ivec2(dx, dy)); ws += w; wmax = max(wmax, w);
  }
  float self = wmax > 0.0 ? wmax : 1.0;
  vec4 s = texelFetch(src, c, 0);
  o = vec4((sum + self * s.r) / (ws + self), s.g, s.b, 1.0);
}`;

const CHROMA = `#version 300 es
precision highp float;
uniform highp sampler2D src; uniform highp sampler2D lum; uniform float g2; uniform float c2; uniform float sp;
out vec4 o;
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy), mx = textureSize(src, 0) - 1;
  float y0 = texelFetch(lum, c, 0).r; vec2 c0 = texelFetch(src, c, 0).gb;
  vec2 s = vec2(0.0); float ws = 0.0;
  for (int dy = -${CHROMA_R}; dy <= ${CHROMA_R}; dy++) for (int dx = -${CHROMA_R}; dx <= ${CHROMA_R}; dx++) {
    ivec2 q = clamp(c + ivec2(dx, dy), ivec2(0), mx);
    vec2 cc = texelFetch(src, q, 0).gb; float dyv = texelFetch(lum, q, 0).r - y0; vec2 dc = cc - c0;
    float w = exp(-float(dx * dx + dy * dy) / sp - dyv * dyv / g2 - dot(dc, dc) / c2);
    s += w * cc; ws += w;
  }
  o = vec4(y0, s / ws, 1.0);
}`;

interface Gl { gl: WebGL2RenderingContext; luma: WebGLProgram; chroma: WebGLProgram }

function program(gl: WebGL2RenderingContext, fs: string): WebGLProgram {
  const p = gl.createProgram()!;
  for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]] as const) {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader'); // text-ok: setup() catches it
    gl.attachShader(p, s);
  }
  gl.bindAttribLocation(p, 0, 'p');
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'link'); // text-ok: setup() catches it
  return p;
}

let cached: Gl | null | undefined;
/** A WebGL2 context that can render to float textures, or null. */
function setup(): Gl | null {
  if (cached !== undefined) return cached;
  cached = null;
  try {
    const c = new OffscreenCanvas(1, 1);
    const gl = c.getContext('webgl2', { antialias: false, depth: false, premultipliedAlpha: false }) as WebGL2RenderingContext | null;
    if (!gl || !gl.getExtension('EXT_color_buffer_float')) return null;
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    cached = { gl, luma: program(gl, LUMA), chroma: program(gl, CHROMA) };
  } catch { cached = null; }
  return cached;
}

/** Whether the classic filter can run on the graphics chip here. */
export const classicOnGpu = () => !!setup();

function texture(gl: WebGL2RenderingContext, w: number, h: number, data: Float32Array | null) {
  const t = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, w, h, 0, gl.RGBA, gl.FLOAT, data);
  return t;
}

const mirror = (v: number, n: number) => {
  if (n === 1) return 0;
  const p = 2 * n - 2;
  v = ((v % p) + p) % p;
  return v < n ? v : p - v;
};

/**
 * The classic filter, on the graphics chip when it can (else on the processor). `noise` is the
 * photo's measured noise (estimateNoise). Calls `onTile` after each tile.
 */
export async function classicDenoise(img: Img16, noise: { luma: number; color: number }, onTile?: (done: number, total: number) => void, stop?: () => boolean, luma?: Img16): Promise<{ img: Img16; gpu: boolean }> {
  const p = classicParams(noise);
  const g = setup();
  if (!g) { const r = classicCpu(img, p, luma); onTile?.(1, 1); return { img: r, gpu: false }; }
  const { gl } = g;
  const out = new Uint16Array(img.data.length);
  const nx = Math.ceil(img.w / T), ny = Math.ceil(img.h / T), total = nx * ny;
  const fb = gl.createFramebuffer();
  let done = 0;
  for (let ty = 0; ty < ny; ty++) {
    for (let tx = 0; tx < nx; tx++) {
      if (stop?.()) throw new Stopped();
      const x0 = tx * T, y0 = ty * T, cw = Math.min(T, img.w - x0), ch = Math.min(T, img.h - y0);
      const W = cw + 2 * PAD, H = ch + 2 * PAD, src = new Float32Array(W * H * 4);
      for (let j = 0; j < H; j++) {
        const sy = mirror(y0 - PAD + j, img.h);
        for (let i = 0; i < W; i++) {
          const q = (sy * img.w + mirror(x0 - PAD + i, img.w)) * 3, o = (j * W + i) * 4;
          const R = img.data[q] / 65535, G = img.data[q + 1] / 65535, B = img.data[q + 2] / 65535, Y = KR * R + KG * G + KB * B;
          src[o] = Y; src[o + 1] = B - Y; src[o + 2] = R - Y; src[o + 3] = 1;
        }
      }
      let given: Float32Array | null = null;
      if (luma) {
        given = new Float32Array(W * H * 4);
        for (let j = 0; j < H; j++) {
          const sy = mirror(y0 - PAD + j, img.h);
          for (let i = 0; i < W; i++) {
            const q = (sy * img.w + mirror(x0 - PAD + i, img.w)) * 3;
            given[(j * W + i) * 4] = (KR * luma.data[q] + KG * luma.data[q + 1] + KB * luma.data[q + 2]) / 65535;
          }
        }
      }
      const t0 = texture(gl, W, H, src), t1 = texture(gl, W, H, given), t2 = texture(gl, W, H, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.viewport(0, 0, W, H);
      // Pass 1: luminance (unless the AI model already cleaned it).
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t1, 0);
      gl.useProgram(g.luma);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t0);
      gl.uniform1i(gl.getUniformLocation(g.luma, 'src'), 0);
      gl.uniform1f(gl.getUniformLocation(g.luma, 's2'), 2 * p.sigma * p.sigma);
      gl.uniform1f(gl.getUniformLocation(g.luma, 'h2'), p.h * p.h);
      if (!given) gl.drawArrays(gl.TRIANGLES, 0, 3);
      // Pass 2: colour, guided by the cleaned luminance.
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t2, 0);
      gl.useProgram(g.chroma);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, t1);
      gl.uniform1i(gl.getUniformLocation(g.chroma, 'src'), 0);
      gl.uniform1i(gl.getUniformLocation(g.chroma, 'lum'), 1);
      gl.uniform1f(gl.getUniformLocation(g.chroma, 'g2'), 2 * p.guide * p.guide);
      gl.uniform1f(gl.getUniformLocation(g.chroma, 'c2'), 2 * p.hc * p.hc);
      gl.uniform1f(gl.getUniformLocation(g.chroma, 'sp'), 2 * (CHROMA_R / 2) ** 2);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      const res = new Float32Array(cw * ch * 4);
      gl.readPixels(PAD, PAD, cw, ch, gl.RGBA, gl.FLOAT, res);
      gl.deleteTexture(t0); gl.deleteTexture(t1); gl.deleteTexture(t2);
      // Planar YCbCr for fromYcc, then into place.
      const n = cw * ch, ycc = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { ycc[i] = res[i * 4]; ycc[n + i] = res[i * 4 + 1]; ycc[2 * n + i] = res[i * 4 + 2]; }
      const part = fromYcc(ycc, cw, ch);
      for (let j = 0; j < ch; j++) out.set(part.data.subarray(j * cw * 3, (j + 1) * cw * 3), ((y0 + j) * img.w + x0) * 3);
      onTile?.(++done, total);
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.deleteFramebuffer(fb);
  return { img: { w: img.w, h: img.h, data: out }, gpu: true };
}
