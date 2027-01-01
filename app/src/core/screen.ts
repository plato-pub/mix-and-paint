// Refinement on the GPU. Refinement tries swapping each chosen tube for likely replacements: dozens of candidate palettes, each
// with thousands of possible recipes. Scoring a palette exactly is CPU work (the recipes are chosen together, keeping the
// light-dark order). But a good first look is plain arithmetic, the same for every recipe, which is what a GPU is for:
//   pass 1  mix every recipe of every candidate palette (Kubelka-Munk over 12 bands) and write its color to a texture
//   pass 2  for every candidate and main color, the distance to the nearest recipe
// The exact step then takes its recipe tables from pass 1 as well, so during refinement no recipe is mixed on the CPU.
// The candidates are then ranked by weighted distance, and the exact step works down that ranking in groups of twelve, stopping
// as soon as a group holds an improvement (in tests the exact step's winner was always among the first eight).
import { oklab } from "./focus";
import { PM } from "./vendor.js";
import type { Paints, RGB } from "./types";

const WIDE = 2048, VS = `#version 300 es
in vec2 a; void main(){ gl_Position = vec4(a, 0., 1.); }`;
const MIX = `#version 300 es
precision highp float; precision highp int;
uniform sampler2D paints, slots, parts;          // paints: K and S of each candidate's tubes (6 texels a tube); slots, parts: the recipes
uniform vec3 M[12]; uniform vec3 off; uniform int rows, tall;
out vec4 o;
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy); int trial = p.y / tall, ry = p.y - trial * tall, r = ry * ${WIDE} + p.x;
  if (r >= rows) { o = vec4(9.); return; }
  vec4 id = texelFetch(slots, ivec2(p.x, ry), 0) * 255., w = texelFetch(parts, ivec2(p.x, ry), 0) * 255.;
  float k[12], s[12]; for (int b = 0; b < 12; b++) { k[b] = 0.; s[b] = 0.; }
  for (int i = 0; i < 4; i++) { if (w[i] < .5) continue; int row = trial * 8 + int(id[i] + .5);
    for (int j = 0; j < 3; j++) { vec4 kk = texelFetch(paints, ivec2(j, row), 0), ss = texelFetch(paints, ivec2(j + 3, row), 0); for (int c = 0; c < 4; c++) { k[j * 4 + c] += w[i] * kk[c]; s[j * 4 + c] += w[i] * ss[c]; } } }
  vec3 c = off; for (int b = 0; b < 12; b++) { float q = k[b] / s[b]; c += M[b] / (1. + q + sqrt(q * q + 2. * q)); }
  c = clamp(c, 0., 1.);
  vec3 l = pow(vec3(dot(c, vec3(.4122214708, .5363325363, .0514459929)), dot(c, vec3(.2119034982, .6806995451, .1073969566)), dot(c, vec3(.0883024619, .2817188376, .6299787005))), vec3(1. / 3.));
  o = vec4(dot(l, vec3(.2104542553, .793617785, -.0040720468)), dot(l, vec3(1.9779984951, -2.428592205, .4505937099)), dot(l, vec3(.0259040371, .7827717662, -.808675766)), 1.);
}`;
const NEAR = `#version 300 es
precision highp float; precision highp int;
uniform sampler2D mixes; uniform vec3 target[16]; uniform int rows, tall;
out vec4 o;
void main(){
  ivec2 p = ivec2(gl_FragCoord.xy); vec3 t = target[p.x]; float best = 1e9;
  for (int r = 0; r < rows; r++) { vec3 d = texelFetch(mixes, ivec2(r % ${WIDE}, p.y * tall + r / ${WIDE}), 0).rgb - t; best = min(best, dot(d, d)); }
  float v = clamp(sqrt(best) * .5, 0., 1.) * 255.; o = vec4(floor(v) / 255., fract(v), 0., 1.);     // the distance in 16 bits
}`;

export class Screen {
  private gl: WebGL2RenderingContext; private mix: WebGLProgram; private near: WebGLProgram; private tex: Record<string, WebGLTexture> = {}; private fb: WebGLFramebuffer[]; private laid = -1; private size = [0, 0]; private wide = false; private trials = 0; private rows = 0;
  /** A screen for these paints, or null where the GPU cannot do it (no WebGL2, or no float render targets). */
  static make(P: Paints): Screen | null { try { return new Screen(P); } catch { return null; } }
  private constructor(private P: Paints) {
    const gl = document.createElement("canvas").getContext("webgl2", { antialias: false, powerPreference: "high-performance" }); if (!gl) throw new Error("no WebGL2");
    // The recipe colors are kept in a float texture between the passes. Full floats where the GPU can draw to them: with 16-bit
    // floats the rounding is as large as the differences between good candidates.
    this.wide = !!gl.getExtension("EXT_color_buffer_float"); if (!this.wide && !gl.getExtension("EXT_color_buffer_half_float")) throw new Error("no float targets");
    this.gl = gl; const sh = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || "shader"); return s; };
    const program = (fs: string) => { const p = gl.createProgram()!; gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.bindAttribLocation(p, 0, "a"); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || "link"); return p; };
    this.mix = program(MIX); this.near = program(NEAR);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    for (const n of ["paints", "slots", "parts", "mixes", "near"]) { const t = this.tex[n] = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, t); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); }
    this.fb = [gl.createFramebuffer()!, gl.createFramebuffer()!]; gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.pixelStorei(gl.PACK_ALIGNMENT, 1);
    gl.useProgram(this.mix); gl.uniform3fv(gl.getUniformLocation(this.mix, "M"), Float32Array.from(P.M.flat())); gl.uniform3fv(gl.getUniformLocation(this.mix, "off"), Float32Array.from(P.off));
  }
  private bind(unit: number, name: string) { const gl = this.gl; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, this.tex[name]); }
  /** Each candidate's weighted distance to the picture's colors (lower is better). All candidates hold the same number of tubes (at most 8). */
  scores(colors: RGB[], weights: number[], trials: number[][]): Float32Array {
    const gl = this.gl, P = this.P, n = trials[0].length, T = trials.length, K = colors.length, L = PM.layout(n, "parts", 4), tall = Math.ceil(L.rows / WIDE);
    this.rows = 0;   // nothing to read back until this scoring has drawn
    if (gl.isContextLost() || n > 8 || K > 16 || trials.some(t => t.length !== n)) throw new Error("screen: cannot take this");
    if (this.laid !== n) { const pad = (a: Uint8Array) => { const b = new Uint8Array(WIDE * tall * 4); b.set(a); return b; };   // the recipes of n tubes, once
      this.bind(1, "slots"); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, WIDE, tall, 0, gl.RGBA, gl.UNSIGNED_BYTE, pad(L.idx)); this.bind(2, "parts"); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, WIDE, tall, 0, gl.RGBA, gl.UNSIGNED_BYTE, pad(L.w)); this.laid = n; this.size = [0, 0]; }
    const ks = new Float32Array(T * 8 * 24); trials.forEach((set, t) => set.forEach((id, i) => { ks.set(P.K[id], (t * 8 + i) * 24); ks.set(P.S[id], (t * 8 + i) * 24 + 12); }));
    this.bind(0, "paints"); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 6, T * 8, 0, gl.RGBA, gl.FLOAT, ks);
    if (this.size[0] !== T * tall || this.size[1] !== K) { this.size = [T * tall, K];
      this.bind(3, "mixes"); gl.texImage2D(gl.TEXTURE_2D, 0, this.wide ? gl.RGBA32F : gl.RGBA16F, WIDE, T * tall, 0, gl.RGBA, this.wide ? gl.FLOAT : gl.HALF_FLOAT, null); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb[0]); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tex.mixes, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error("screen: float target refused");
      this.bind(4, "near"); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, K, T, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb[1]); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tex.near, 0); }
    const set = (p: WebGLProgram, name: string, v: number) => gl.uniform1i(gl.getUniformLocation(p, name), v);
    gl.useProgram(this.mix); set(this.mix, "paints", 0); set(this.mix, "slots", 1); set(this.mix, "parts", 2); set(this.mix, "rows", L.rows); set(this.mix, "tall", tall);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb[0]); gl.viewport(0, 0, WIDE, T * tall); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    const target = new Float32Array(48); colors.forEach((c, k) => target.set(oklab(c).map(v => v / 100), k * 3));
    gl.useProgram(this.near); this.bind(3, "mixes"); set(this.near, "mixes", 3); set(this.near, "rows", L.rows); set(this.near, "tall", tall); gl.uniform3fv(gl.getUniformLocation(this.near, "target"), target);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb[1]); gl.viewport(0, 0, K, T); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    const px = new Uint8Array(K * T * 4), out = new Float32Array(T); gl.readPixels(0, 0, K, T, gl.RGBA, gl.UNSIGNED_BYTE, px); this.trials = T; this.rows = L.rows;
    for (let t = 0; t < T; t++) for (let k = 0; k < K; k++) { const o = (t * K + k) * 4; out[t] += weights[k] * 150 * 2 * (px[o] + px[o + 1] / 255) / 255; }
    return out;
  }
  /** The recipe tables of some of the candidates just scored (their positions), as the colors the CPU's table builder would give:
   *  three numbers a recipe. Read back from pass 1, so the CPU does not mix those recipes again. Null without full-float textures. */
  tables(positions: number[]): Float32Array[] | null {
    const gl = this.gl, tall = this.size[0] / Math.max(1, this.trials), rows = this.rows; if (!this.wide || gl.isContextLost() || !rows) return null;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb[0]); const px = new Float32Array(WIDE * tall * 4);
    return positions.map(t => { gl.readPixels(0, t * tall, WIDE, tall, gl.RGBA, gl.FLOAT, px); const col = new Float32Array(rows * 3); for (let r = 0, i = 0, o = 0; r < rows; r++, i += 4) { col[o++] = px[i]; col[o++] = px[i + 1]; col[o++] = px[i + 2]; } return col; });
  }
  /** Every candidate's position, most promising first. */
  rank(colors: RGB[], weights: number[], trials: number[][]) { const s = this.scores(colors, weights, trials); return [...s.keys()].sort((a, b) => s[a] - s[b]); }
  /** Whether the in-between texture holds full 32-bit floats (else 16-bit). */
  get precise() { return this.wide; }
}
