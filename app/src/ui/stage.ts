// The picture, drawn by the GPU (WebGL2): the photo, the focus area, and the mixed preview are one shader, so fading between
// them, dimming what is outside the focus and lighting up one color are per-pixel work on the graphics chip, at screen resolution.
// The mixed preview is the label map looked up in the palette, blended across block edges so they stay smooth when zoomed.
import { PALETTE_SLOTS } from "../core/limits";
import type { RGB } from "../core/types";
import { paintLabels } from "../photo";

const VS = `#version 300 es
in vec2 a; out vec2 uv; void main(){ uv = a * .5 + .5; uv.y = 1. - uv.y; gl_Position = vec4(a, 0., 1.); }`;
const FS = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D photo, labels, mask;
uniform vec3 palette[16]; uniform vec2 size; uniform float mixed, dim, pick, hasMask;
vec3 pal(vec2 p){ return palette[int(texelFetch(labels, ivec2(clamp(p, vec2(0.), size - 1.)), 0).r * 255. + .5)]; }
void main(){
  vec3 c = texture(photo, uv).rgb;
  if (mixed > 0.) { vec2 p = uv * size - .5, b = floor(p), f = smoothstep(.2, .8, fract(p));
    c = mix(c, mix(mix(pal(b), pal(b + vec2(1., 0.)), f.x), mix(pal(b + vec2(0., 1.)), pal(b + 1.), f.x), f.y), mixed); }
  float keep = 1.;
  if (hasMask > 0.) keep = smoothstep(.35, .65, texture(mask, uv).r);
  if (pick >= 0.) keep = abs(texelFetch(labels, ivec2(clamp(uv * size, vec2(0.), size - 1.)), 0).r * 255. - pick) < .5 ? 1. : 0.;
  float g = dot(c, vec3(.299, .587, .114));
  o = vec4(mix(c, mix(vec3(g), vec3(.5), .35) * .62 + .12, dim * (1. - keep)), 1.);
}`;

export class Stage {
  private gl: WebGL2RenderingContext | null = null; private u: Record<string, WebGLUniformLocation | null> = {}; private tex: WebGLTexture[] = [];
  private state = { mixed: 0, dim: 0, pick: -1, hasMask: 0, w: 1, h: 1 }; private goal = { mixed: 0, dim: 0 }; private raf = 0;
  // What was last shown, kept so the picture can be redrawn without the GPU, or uploaded again after the GPU context is lost and restored.
  private kept: { photo?: TexImageSource & CanvasImageSource; labels?: Uint8Array; palette?: RGB[]; mask?: Uint8Array | null; mw: number; mh: number } = { mw: 1, mh: 1 };
  private lost = (e: Event) => { e.preventDefault(); cancelAnimationFrame(this.raf); };
  private restored = () => { this.init(); const k = this.kept; if (k.photo) this.photo(k.photo); if (k.labels) this.labels(k.labels, this.state.w, this.state.h); if (k.palette) this.palette(k.palette); this.mask(k.mask || null, k.mw, k.mh); };
  constructor(private canvas: HTMLCanvasElement) { this.init(); canvas.addEventListener("webglcontextlost", this.lost); canvas.addEventListener("webglcontextrestored", this.restored); }
  /** Sets up the shader; if the GPU path cannot be set up for any reason, the plain 2D drawing below is used instead. */
  private init() {
    try {
      const gl = this.gl = this.canvas.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "high-performance" }); if (!gl) return;
      const sh = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || "shader"); return s; };
      const p = gl.createProgram()!; gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || "link"); gl.useProgram(p);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const a = gl.getAttribLocation(p, "a"); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
      for (const n of ["photo", "labels", "mask", "palette", "size", "mixed", "dim", "pick", "hasMask"]) this.u[n] = gl.getUniformLocation(p, n);
      this.tex = []; ["photo", "labels", "mask"].forEach((n, i) => { const t = gl.createTexture()!; this.tex.push(t); gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); const f = n === "labels" ? gl.NEAREST : gl.LINEAR;
        for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, f], [gl.TEXTURE_MAG_FILTER, f], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array([0])); gl.uniform1i(this.u[n], i); });
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    } catch { this.gl = null; }
  }
  /** Stops drawing and gives the GPU context back. */
  dispose() { cancelAnimationFrame(this.raf); this.canvas.removeEventListener("webglcontextlost", this.lost); this.canvas.removeEventListener("webglcontextrestored", this.restored); this.gl?.getExtension("WEBGL_lose_context")?.loseContext(); this.gl = null; this.kept = { mw: 1, mh: 1 }; }
  get gpu() { return !!this.gl; }
  private bytes(unit: number, data: Uint8Array, w: number, h: number) { const gl = this.gl!; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, this.tex[unit]); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, w, h, 0, gl.RED, gl.UNSIGNED_BYTE, data); }
  photo(src: TexImageSource & CanvasImageSource) { this.kept.photo = src; const gl = this.gl; if (gl) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex[0]); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, src); } this.draw(); }
  labels(data: Uint8Array, w: number, h: number) { this.state.w = w; this.state.h = h; this.kept.labels = data; if (this.gl) this.bytes(1, data, w, h); this.draw(); }
  palette(colors: RGB[]) { this.kept.palette = colors; if (this.gl) { const f = new Float32Array(48); colors.slice(0, PALETTE_SLOTS).forEach((c, i) => f.set(c.map(v => v / 255), i * 3)); this.gl.uniform3fv(this.u.palette, f); } this.draw(); }
  mask(data: Uint8Array | null, w = 1, h = 1) { Object.assign(this.kept, { mask: data, mw: w, mh: h }); this.state.hasMask = data ? 1 : 0; if (this.gl && data) { const m = new Uint8Array(data.length); for (let i = 0; i < m.length; i++) m[i] = data[i] ? 255 : 0; this.bytes(2, m, w, h); } this.draw(); }
  /** Light up one color (its index) and dim the rest; -1 for none. */
  pick(k: number) { this.state.pick = k; this.to({}); }
  /** Glide to: mixed 0 (photo) .. 1 (mixed preview); dim 0 .. 1 (how far what is outside the focus, or the picked color, falls back). */
  to(goal: { mixed?: number; dim?: number }, now = false) { Object.assign(this.goal, goal); if (now) Object.assign(this.state, this.goal); cancelAnimationFrame(this.raf);
    const step = () => { let moving = false; for (const k of ["mixed", "dim"] as const) { const d = this.goal[k] - this.state[k]; if (Math.abs(d) > 0.004) { this.state[k] += d * 0.22; moving = true; } else this.state[k] = this.goal[k]; } this.draw(); if (moving) this.raf = requestAnimationFrame(step); };
    step(); }
  resize(cssW: number, cssH: number) { const k = Math.min(2.5, window.devicePixelRatio || 1), w = Math.max(1, Math.round(cssW * k)), h = Math.max(1, Math.round(cssH * k)); if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; } this.draw(); }
  draw() {
    const gl = this.gl, s = this.state;
    if (gl && !gl.isContextLost()) { gl.viewport(0, 0, this.canvas.width, this.canvas.height); gl.uniform2f(this.u.size, s.w, s.h); gl.uniform1f(this.u.mixed, s.mixed); gl.uniform1f(this.u.dim, s.dim); gl.uniform1f(this.u.pick, s.pick); gl.uniform1f(this.u.hasMask, s.hasMask); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); return; }
    // No WebGL2: the photo or the flat mixed preview, without the effects.
    if (gl) return; const g = this.canvas.getContext("2d"), f = this.kept; if (!g) return;
    if (s.mixed > 0.5 && f.labels && f.palette) g.drawImage(paintLabels(f.labels, s.w, s.h, f.palette), 0, 0, this.canvas.width, this.canvas.height);
    else if (f.photo) g.drawImage(f.photo, 0, 0, this.canvas.width, this.canvas.height);
  }
}
