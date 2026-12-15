// The one WebGL context of the page (browsers allow ~16; the wall shows 15+ stages plus tour, focus and vote cards).
// Every GL stage has its own visible <canvas>; the shared context draws a stage and hands the picture to that canvas:
//   'copy'  : (default) the context's canvas is an HTMLCanvasElement. With one GL stage on the page (the phone
//             editor) that canvas itself is in the stage ("solo": no copy at all); with several, each stage is drawn
//             and copied into its own 2D canvas with drawImage in the same task.
//   'bitmap': the context lives on an OffscreenCanvas; transferToImageBitmap() + the stage canvas's 'bitmaprenderer'.
//             Measured on a Redmi 12C (Mali-G52): a new shared image per frame, 38 fps vs 51 fps for 'copy'; only
//             with ?glpresent=bitmap.
// Context loss is not restored: the page falls back to DOM.
import { markGlFailed, registerGlCheck, rendererPref } from './renderer';
import { probeSvgAnimCapture } from './svgAnim';
import type { Mat } from './effects';

export type PresentMode = 'bitmap' | 'copy';

export interface GlCore {
  gl: WebGLRenderingContext;
  canvas: HTMLCanvasElement | OffscreenCanvas;
  mode: PresentMode;
  maxTex: number;
  isWebgl2: boolean;
}

let core: GlCore | null = null;
let tried = false;
let lost = false;
let prog: WebGLProgram | null = null;
let uM: WebGLUniformLocation | null = null;
let uUv: WebGLUniformLocation | null = null;
let uA: WebGLUniformLocation | null = null;
let uMx: WebGLUniformLocation | null = null;
let boundTex: WebGLTexture | null = null;
let boundTex2: WebGLTexture | null = null;
let lastMx = 0;
/** Current target size (px) of the drawing (the stage's canvas size). */
let tw = 1;
let th = 1;
let copyH = 1;

// p.z is 1 for affine quads; for tilted items (projective m) it becomes the clip-space w, so the GPU divides the
// position by it and interpolates the texture coordinates perspective-correctly.
const VS = `attribute vec2 a;uniform mat3 m;uniform vec4 uv;varying vec2 v;
void main(){vec3 p=m*vec3(a,1.0);gl_Position=vec4(p.xy,0.0,p.z);v=uv.xy+a*uv.zw;}`;
const FS = `precision mediump float;uniform sampler2D t;uniform sampler2D t2;uniform float al;uniform float mx;varying vec2 v;
void main(){vec4 c=texture2D(t,v);if(mx>0.0)c=mix(c,texture2D(t2,v),mx);gl_FragColor=c*al;}`;

const ATTRS: WebGLContextAttributes = {
  alpha: true,
  premultipliedAlpha: true,
  antialias: false,
  depth: false,
  stencil: false,
  preserveDrawingBuffer: false,
  powerPreference: 'default',
};

function forcedMode(): PresentMode | null {
  try {
    const q = new URLSearchParams(location.search).get('glpresent');
    return q === 'copy' || q === 'bitmap' ? q : null;
  } catch {
    return null;
  }
}

function makeContext(allowSlow: boolean): GlCore | null {
  const attrs = { ...ATTRS, failIfMajorPerformanceCaveat: !allowSlow };
  const want = forcedMode();
  const bitmapOk =
    typeof OffscreenCanvas !== 'undefined' &&
    'transferToImageBitmap' in OffscreenCanvas.prototype &&
    typeof ImageBitmapRenderingContext !== 'undefined';
  if (want === 'bitmap' && bitmapOk) {
    try {
      const c = new OffscreenCanvas(1, 1);
      const gl = c.getContext('webgl', attrs) as WebGLRenderingContext | null;
      if (gl) return { gl, canvas: c, mode: 'bitmap', maxTex: gl.getParameter(gl.MAX_TEXTURE_SIZE) as number, isWebgl2: false };
    } catch {
      /* fall through */
    }
  }
  try {
    const c = document.createElement('canvas');
    c.width = c.height = 1;
    const gl = c.getContext('webgl', attrs) as WebGLRenderingContext | null;
    if (gl) return { gl, canvas: c, mode: 'copy', maxTex: gl.getParameter(gl.MAX_TEXTURE_SIZE) as number, isWebgl2: false };
  } catch {
    /* no WebGL */
  }
  return null;
}

function compile(gl: WebGLRenderingContext, type: number, src: string): WebGLShader {
  const s = gl.createShader(type)!;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
  return s;
}

function setup(c: GlCore) {
  const { gl } = c;
  const p = gl.createProgram()!;
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, VS));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, FS));
  gl.bindAttribLocation(p, 0, 'a');
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link');
  gl.useProgram(p);
  prog = p;
  uM = gl.getUniformLocation(p, 'm');
  uUv = gl.getUniformLocation(p, 'uv');
  uA = gl.getUniformLocation(p, 'al');
  uMx = gl.getUniformLocation(p, 'mx');
  gl.uniform1i(gl.getUniformLocation(p, 't'), 0);
  gl.uniform1i(gl.getUniformLocation(p, 't2'), 1);
  gl.uniform1f(uMx, 0);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.disable(gl.DEPTH_TEST);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.clearColor(0, 0, 0, 0);
  gl.activeTexture(gl.TEXTURE0);
  const canvas = c.canvas as EventTarget;
  canvas.addEventListener('webglcontextlost', () => {
    lost = true;
    markGlFailed('WebGL context lost');
  });
}

/** The shared context, created on first use. null when WebGL is not available (or lost). */
export function getGl(): GlCore | null {
  if (lost) return null;
  if (!tried) init(false);
  return core;
}

function init(allowSlow: boolean): boolean {
  if (tried) return !!core;
  tried = true;
  if (typeof document === 'undefined') return false;
  const c = makeContext(allowSlow);
  if (!c) return false;
  try {
    setup(c);
  } catch (e) {
    console.warn('[renderer] GL setup failed', e);
    return false;
  }
  core = c;
  console.info(`[renderer] WebGL context (${c.mode}, max texture ${c.maxTex})`);
  runProbe();
  return true;
}

/** SVG animations must reach the textures: probe once (when the page is visible); if not, the page uses DOM. */
function runProbe() {
  const go = () => {
    void probeSvgAnimCapture().then(({ smil, css }) => {
      const ok = smil && css;
      const forced = rendererPref() === 'gl';
      console.info(`[renderer] ${ok || forced ? 'gl' : 'dom'} (svg anim capture: smil=${smil}, css=${css}${!ok && forced ? ', gl forced' : ''})`);
      (window as unknown as { __xmasRenderer?: unknown }).__xmasRenderer = { smil, css };
      if (!ok && !forced) markGlFailed('svg animation capture not supported');
    });
  };
  if (!document.hidden) go();
  else {
    const on = () => {
      if (document.hidden) return;
      document.removeEventListener('visibilitychange', on);
      go();
    };
    document.addEventListener('visibilitychange', on);
  }
}

registerGlCheck((forcedGl) => init(forcedGl));

export function isLost(): boolean {
  return lost;
}

/** For testing the fallback: `__xmasGl.lose()` in the console. */
if (typeof window !== 'undefined') {
  (window as unknown as { __xmasGl: unknown }).__xmasGl = {
    lose() {
      const ext = core?.gl.getExtension('WEBGL_lose_context');
      if (ext) ext.loseContext();
      else markGlFailed('lose() without the extension');
    },
    get core() {
      return core;
    },
  };
}

// ---------- textures ----------

export function createTexture(): WebGLTexture | null {
  const c = getGl();
  if (!c) return null;
  const { gl } = c;
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  boundTex = t;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return t;
}

export function upload(tex: WebGLTexture, src: TexImageSource): void {
  const c = getGl();
  if (!c) return;
  const { gl } = c;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  boundTex = tex;
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
}

/** Raw RGBA rows (row 0 at the top, not premultiplied: UNPACK_PREMULTIPLY_ALPHA does it). Same size: sub-image. */
export function uploadPixels(tex: WebGLTexture, w: number, h: number, data: Uint8Array, sameSize: boolean): void {
  const c = getGl();
  if (!c) return;
  const { gl } = c;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  boundTex = tex;
  if (sameSize) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, data);
  else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
}

export function uploadSub(tex: WebGLTexture, x: number, y: number, src: TexImageSource): void {
  const c = getGl();
  if (!c) return;
  const { gl } = c;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  boundTex = tex;
  gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, gl.RGBA, gl.UNSIGNED_BYTE, src);
}

export function deleteTexture(tex: WebGLTexture | null): void {
  if (!tex || !core || lost) return;
  if (boundTex === tex) boundTex = null;
  if (boundTex2 === tex) boundTex2 = null;
  core.gl.deleteTexture(tex);
}

// ---------- drawing ----------

/** Start drawing a stage of w x h px (canvas px). Clears it. `clip`: scissor rect in target px (top-left origin). */
export function begin(w: number, h: number, clip: [number, number, number, number] | null): boolean {
  const c = getGl();
  if (!c || c.gl.isContextLost()) return false;
  const { gl } = c;
  tw = w;
  th = h;
  if (c.mode === 'bitmap') {
    if (c.canvas.width !== w) c.canvas.width = w;
    if (c.canvas.height !== h) c.canvas.height = h;
    copyH = h;
  } else {
    // grow-only shared canvas; the stage is drawn into its top-left corner
    if (c.canvas.width < w) c.canvas.width = w;
    if (c.canvas.height < h) c.canvas.height = h;
    copyH = c.canvas.height;
  }
  gl.viewport(0, copyH - h, w, h);
  gl.disable(gl.SCISSOR_TEST);
  if (c.mode === 'copy') {
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, copyH - h, w, h);
  }
  gl.clear(gl.COLOR_BUFFER_BIT);
  if (clip) {
    const x0 = Math.max(0, Math.floor(clip[0]));
    const y0 = Math.max(0, Math.floor(clip[1]));
    const x1 = Math.min(w, Math.ceil(clip[2]));
    const y1 = Math.min(h, Math.ceil(clip[3]));
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(x0, copyH - y1, Math.max(0, x1 - x0), Math.max(0, y1 - y0));
  }
  return true;
}

const m3 = new Float32Array(9);

/**
 * Draws `tex` on the quad `m` maps the unit square to (m: unit square -> target px, top-left origin), with opacity
 * `alpha` (premultiplied). `uv`: sub-rectangle of the texture [u0, v0, du, dv].
 */
export function drawQuad(tex: WebGLTexture, m: Mat, alpha: number, uv?: [number, number, number, number], tex2?: WebGLTexture, mx = 0): void {
  if (!core || alpha <= 0.002) return;
  const { gl } = core;
  const mix = tex2 && mx > 0 ? Math.min(1, mx) : 0;
  if (mix > 0 && boundTex2 !== tex2) {
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, tex2!);
    gl.activeTexture(gl.TEXTURE0);
    boundTex2 = tex2!;
  }
  if (mix !== lastMx) {
    gl.uniform1f(uMx, mix);
    lastMx = mix;
  }
  if (boundTex !== tex) {
    gl.bindTexture(gl.TEXTURE_2D, tex);
    boundTex = tex;
  }
  // target px -> clip space: C * m with C = [sx 0 -1; 0 sy 1; 0 0 1], column-major. m's bottom row [g h i] is
  // [0 0 1] unless the quad is tilted (projective).
  const sx = 2 / tw;
  const sy = -2 / th;
  const g = m.length === 9 ? m[6] : 0;
  const h = m.length === 9 ? m[7] : 0;
  const i = m.length === 9 ? m[8] : 1;
  m3[0] = m[0] * sx - g;
  m3[1] = m[1] * sy + g;
  m3[2] = g;
  m3[3] = m[2] * sx - h;
  m3[4] = m[3] * sy + h;
  m3[5] = h;
  m3[6] = m[4] * sx - i;
  m3[7] = m[5] * sy + i;
  m3[8] = i;
  gl.uniformMatrix3fv(uM, false, m3);
  if (uv) gl.uniform4f(uUv, uv[0], uv[1], uv[2], uv[3]);
  else gl.uniform4f(uUv, 0, 0, 1, 1);
  gl.uniform1f(uA, Math.min(1, alpha));
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
}

export interface PresentTarget {
  canvas: HTMLCanvasElement;
  ctx: ImageBitmapRenderingContext | CanvasRenderingContext2D | null;
}

/** The shared canvas when it can be shown directly in a stage ('copy' mode), else null. */
export function glCanvasElement(): HTMLCanvasElement | null {
  const c = getGl();
  return c && c.mode === 'copy' ? (c.canvas as HTMLCanvasElement) : null;
}

/** Start drawing straight into the shared canvas shown in the (only) stage: exactly w x h. */
export function beginSolo(w: number, h: number, clip: [number, number, number, number] | null): boolean {
  const c = getGl();
  if (!c || c.mode !== 'copy') return false;
  if (c.canvas.width !== w) c.canvas.width = w;
  if (c.canvas.height !== h) c.canvas.height = h;
  return begin(w, h, clip);
}

/** Hands the finished drawing to the stage's own canvas. */
export function present(t: PresentTarget): void {
  const c = core;
  if (!c) return;
  t.ctx ??= stageContext(t.canvas);
  if (!t.ctx) return;
  if (t.canvas.width !== tw) t.canvas.width = tw;
  if (t.canvas.height !== th) t.canvas.height = th;
  if (c.mode === 'bitmap') {
    const bm = (c.canvas as OffscreenCanvas).transferToImageBitmap();
    (t.ctx as ImageBitmapRenderingContext).transferFromImageBitmap(bm);
  } else {
    const ctx = t.ctx as CanvasRenderingContext2D;
    ctx.globalCompositeOperation = 'copy';
    ctx.drawImage(c.canvas as HTMLCanvasElement, 0, 0, tw, th, 0, 0, tw, th);
  }
}

/** The context type a stage canvas needs for `present`. */
export function stageContext(canvas: HTMLCanvasElement): PresentTarget['ctx'] {
  const c = getGl();
  if (!c) return null;
  return c.mode === 'bitmap' ? canvas.getContext('bitmaprenderer') : canvas.getContext('2d');
}

export function unusedProgram() {
  return prog;
}
