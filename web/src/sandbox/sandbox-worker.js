/*
 * Sandbox worker for code and tixy items (docs/spec/architecture.md).
 *
 * Plain JS on purpose: no build step. The server serves this file at GET /sandbox.js (server/sandbox-route.ts) and
 * prepends `self.__SANDBOX_CFG = {...}` with the SANDBOX constants of shared/limits.ts, so the budgets live in one place.
 *
 * Host -> worker messages:
 *   add    {id, kind, canvas (OffscreenCanvas) | pixels: true, w, h, pixelW, pixelH, data, fps}
 *                          pixels mode: own OffscreenCanvas with a CPU 2D context (willReadFrequently), every finished frame
 *                          is read with getImageData, copied into a recycled ArrayBuffer and posted (`pixels`, buffer
 *                          transferred); at most MAX_INFLIGHT unacked per item, the host returns the buffer with the ack
 *                          frames mode: no canvas is passed, the worker creates its own OffscreenCanvas and posts every
 *                          finished frame as a transferred ImageBitmap (`frame`), at most MAX_INFLIGHT unacked per item
 *   update {id, data, w, h, pixelW?, pixelH?, fps}     recompile, clears error/paused state
 *   remove {id}
 *   fps    {id, fps}
 *   resize {id, pixelW, pixelH}                          backing store size only, state is kept
 *   active {id, active}                                  false = offscreen / covered: no frames, canvas keeps its last picture
 *   ack    {id, buffer?}                                 frames / pixels mode: the host is done with one frame (pixels: buffer comes back for reuse)
 *   pause / resume                                       all items (tab hidden)
 * Worker -> host messages:
 *   ready {}                                             script is up
 *   status {id, status}      'ok' | 'error: ReferenceError: foo is not defined (line 3)' | 'paused: too slow'
 *   heartbeat {now}          at most every 200 ms while ticking, and every 250 ms from a timer
 * One worker serves many items (from several stages): the host passes a unique id per attachment. All items share one
 * frame loop with a time budget per tick (CFG.tickBudgetMs): the items that waited longest are drawn first.
 *   frame {id, bitmap}       frames mode only: a finished frame (ImageBitmap, transferred)
 *   pixels {id, buffer, width, height}   pixels mode only: RGBA bytes (not premultiplied, row 0 = top), buffer transferred
 *   busy {id}                posted right before user code runs, so the host knows the culprit of an endless loop
 *
 * This is not a boundary against a hostile user: it keeps accidents and AI mistakes (no network, no messaging to the
 * main thread, endless loops, slow frames) away from the page. Hardening that is cheap and still in place:
 *  - user code is strict mode (`this` is undefined in plain functions, so it cannot reach the global object),
 *  - dangerous globals are deleted on the global object and shadowed by undefined parameters of the wrapper,
 *  - `eval` and every `Function.prototype.constructor` (also async / generator ones) are replaced by a throwing stub,
 *    the worker compiles with a private reference to the real `Function`,
 *  - the canvas backing store is re-clamped before and after every frame (user code can set ctx.canvas.width).
 */
(function () {
  'use strict';

  var CFG = self.__SANDBOX_CFG;
  delete self.__SANDBOX_CFG;

  // ---- private references, taken BEFORE the dangerous globals are removed ----
  var post = self.postMessage.bind(self);
  var raf = typeof self.requestAnimationFrame === 'function' ? self.requestAnimationFrame.bind(self) : null;
  var setTimer = self.setTimeout.bind(self);
  var setRepeat = self.setInterval.bind(self);
  var NewFunction = Function;
  var NewOffscreen = self.OffscreenCanvas; // frames mode creates its own canvases (the global is deleted below)
  /** Frames mode: frames posted but not yet acked by the host, per item. A slow main thread never builds a queue. */
  var MAX_INFLIGHT = 2;
  var perf = self.performance;
  function now() {
    return perf.now();
  }

  // ---- block the network and the main thread ----
  var EXTRA_BLOCKED = [
    'postMessage', 'Worker', 'SharedWorker', 'BroadcastChannel', 'WebTransport', 'close',
    'OffscreenCanvas', 'createImageBitmap', 'SharedArrayBuffer', 'Atomics', 'WebAssembly',
    'setTimeout', 'setInterval', 'clearTimeout', 'clearInterval', 'requestAnimationFrame', 'cancelAnimationFrame',
    'queueMicrotask', 'addEventListener', 'removeEventListener', 'dispatchEvent',
  ];
  var SHADOW = [];
  // `Function` and the message handlers are not deleted (the engine and our own handler need them) but shadowed.
  CFG.blockedGlobals.concat(EXTRA_BLOCKED, ['self', 'globalThis', 'Function', 'onmessage', 'onmessageerror']).forEach(function (n) {
    if (SHADOW.indexOf(n) < 0) SHADOW.push(n);
  });
  EXTRA_BLOCKED.concat(CFG.blockedGlobals).forEach(function (name) {
    // Delete on the global object and along its prototype chain (DedicatedWorkerGlobalScope, WorkerGlobalScope, ...).
    for (var o = self; o; o = Object.getPrototypeOf(o)) {
      try {
        delete o[name];
      } catch (e) {
        /* not configurable */
      }
    }
    try {
      Object.defineProperty(self, name, { value: undefined, writable: false, configurable: false });
    } catch (e) {
      /* ignore */
    }
  });
  // `eval` cannot be a parameter name in strict code, so replace the global itself. Indirect eval would run in the
  // sloppy global scope and hand out `globalThis`.
  function denied() {
    throw new Error('not allowed in the sandbox');
  }
  try {
    Object.defineProperty(self, 'eval', { value: denied, writable: false, configurable: false });
  } catch (e) {
    /* ignore */
  }
  // Every way to reach a Function constructor from a function value: Function.prototype.constructor and the
  // constructors of async / generator / async generator functions.
  [function () {}, async function () {}, function* () {}, async function* () {}].forEach(function (f) {
    try {
      Object.defineProperty(Object.getPrototypeOf(f), 'constructor', { value: denied, writable: false, configurable: false });
    } catch (e) {
      /* ignore */
    }
  });
  var SHADOW_VALUES = SHADOW.map(function () {
    return undefined;
  });

  // ---- helpers available to user code ----
  var TAU = Math.PI * 2;

  var PALETTE = Object.freeze({
    // scene palette
    skyDark: '#3A86E8',
    sky: '#6CB8F5',
    moon: '#FFE27A',
    snow: '#FFFFFF',
    snowBlue: '#E6F6FF',
    wood: '#8A5A2B',
    pine: '#187A43',
    pineLight: '#2FA36B',
    bulbRed: '#FF5A5A',
    bulbYellow: '#FFE27A',
    bulbGreen: '#5AE08F',
    // brand colours
    red: '#D7322A',
    yellow: '#FFC531',
    green: '#187A43',
    greenLight: '#22A45D',
    navy: '#17325C',
    // wall
    wall: '#1F5FC4',
    // medals
    gold: '#FFC531',
    silver: '#C9D6E3',
    bronze: '#E59A5C',
  });

  function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }
  function lerp(a, b, k) {
    return a + (b - a) * k;
  }
  /** In-out cubic, input clamped to 0..1. */
  function ease(k) {
    k = clamp01(k);
    return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
  }
  /** Damped spring from 0 to 1 over k = 0..1 (overshoots, then settles). */
  function spring(k) {
    if (k <= 0) return 0;
    if (k >= 1) return 1;
    return 1 - Math.exp(-6 * k) * Math.cos(k * 12);
  }
  /** Sawtooth 0..1 that repeats every `period` seconds. */
  function loop(t, period) {
    if (period === undefined) period = 1;
    if (!(period > 0)) return 0;
    var m = (t % period) / period;
    return m < 0 ? m + 1 : m;
  }
  /** Seeded PRNG (mulberry32). rand(seed) returns a function that gives numbers in 0..1. */
  function rand(seed) {
    var a = (seed === undefined ? 1 : Math.floor(Number(seed) * 1000)) >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  // Improved Perlin noise (3D), output mapped to 0..1.
  var PERM = (function () {
    var p = [];
    var i;
    for (i = 0; i < 256; i++) p[i] = i;
    var r = rand(7);
    for (i = 255; i > 0; i--) {
      var j = Math.floor(r() * (i + 1));
      var tmp = p[i];
      p[i] = p[j];
      p[j] = tmp;
    }
    var out = new Uint8Array(512);
    for (i = 0; i < 512; i++) out[i] = p[i & 255];
    return out;
  })();
  function fade(k) {
    return k * k * k * (k * (k * 6 - 15) + 10);
  }
  function grad(h, x, y, z) {
    h &= 15;
    var u = h < 8 ? x : y;
    var v = h < 4 ? y : h === 12 || h === 14 ? x : z;
    return ((h & 1) === 0 ? u : -u) + ((h & 2) === 0 ? v : -v);
  }
  function noise(x, y, z) {
    x = Number(x) || 0;
    y = Number(y) || 0;
    z = Number(z) || 0;
    var X = Math.floor(x) & 255;
    var Y = Math.floor(y) & 255;
    var Z = Math.floor(z) & 255;
    x -= Math.floor(x);
    y -= Math.floor(y);
    z -= Math.floor(z);
    var u = fade(x);
    var v = fade(y);
    var w = fade(z);
    var A = PERM[X] + Y;
    var AA = PERM[A] + Z;
    var AB = PERM[A + 1] + Z;
    var B = PERM[X + 1] + Y;
    var BA = PERM[B] + Z;
    var BB = PERM[B + 1] + Z;
    var n = lerp(
      lerp(
        lerp(grad(PERM[AA], x, y, z), grad(PERM[BA], x - 1, y, z), u),
        lerp(grad(PERM[AB], x, y - 1, z), grad(PERM[BB], x - 1, y - 1, z), u),
        v,
      ),
      lerp(
        lerp(grad(PERM[AA + 1], x, y, z - 1), grad(PERM[BA + 1], x - 1, y, z - 1), u),
        lerp(grad(PERM[AB + 1], x, y - 1, z - 1), grad(PERM[BB + 1], x - 1, y - 1, z - 1), u),
        v,
      ),
      w,
    );
    return clamp01(n * 0.5 + 0.5);
  }

  var HELPERS = { lerp: lerp, ease: ease, spring: spring, loop: loop, noise: noise, rand: rand, TAU: TAU, PALETTE: PALETTE };
  var HELPER_NAMES = Object.keys(HELPERS);
  var HELPER_VALUES = HELPER_NAMES.map(function (n) {
    return HELPERS[n];
  });
  // Tixy: every Math function and constant is in scope (sin, cos, abs, floor, random, PI, hypot, ...) plus the helpers.
  var TIXY_NAMES = Object.getOwnPropertyNames(Math).filter(function (n) {
    return HELPER_NAMES.indexOf(n) < 0;
  });
  var TIXY_VALUES = TIXY_NAMES.map(function (n) {
    return Math[n];
  });
  TIXY_NAMES = TIXY_NAMES.concat(HELPER_NAMES);
  TIXY_VALUES = TIXY_VALUES.concat(HELPER_VALUES);

  // ---- compiling user code ----
  var SOURCE_URL = 'xmas-user-code';
  // Strict mode for all user code. On the same line as the wrapper so the line numbers do not move.
  var STRICT = "'use strict';";
  var SOURCE_TAIL = '\n//# sourceURL=' + SOURCE_URL;
  // User code starts on line 2 of the inner function. `lineOffset` is how many lines the engine adds before that.
  var lineOffset = 3; // V8 default (2 header lines + our wrapper line - 1); calibrated below

  function makeFactory(names, body) {
    // new Function(...names, body)
    var args = names.slice();
    args.push(body);
    return NewFunction.apply(null, args);
  }

  /** Returns a function `() => draw` (runs the top-level user code once when called). */
  function buildCode(src) {
    var factory = makeFactory(HELPER_NAMES.concat(SHADOW), STRICT + 'return function () {\n' + src + '\n;return typeof draw === "function" ? draw : undefined;\n}' + SOURCE_TAIL);
    return factory.apply(undefined, HELPER_VALUES.concat(SHADOW_VALUES));
  }

  /** Returns a function (t, i, x, y). Expression form first, then statements with `return`. */
  function buildTixy(src) {
    var names = TIXY_NAMES.concat(SHADOW);
    var values = TIXY_VALUES.concat(SHADOW_VALUES);
    var factory;
    try {
      factory = makeFactory(names, STRICT + 'return function (t, i, x, y) { return (\n' + src + '\n);\n}' + SOURCE_TAIL);
    } catch (e1) {
      if (!(e1 instanceof SyntaxError)) throw e1;
      try {
        factory = makeFactory(names, STRICT + 'return function (t, i, x, y) {\n' + src + '\n}' + SOURCE_TAIL);
      } catch (e2) {
        throw e1;
      }
    }
    return factory.apply(undefined, values);
  }

  // Find out how many wrapper lines the engine puts before user line 1 (V8 vs. SpiderMonkey vs. JSC).
  try {
    buildCode('throw new Error("p")')();
  } catch (e) {
    var m = /xmas-user-code:(\d+):\d+/.exec(String(e && e.stack));
    if (m) lineOffset = Number(m[1]) - 1;
  }

  function userLine(e, srcLines) {
    var stack = e && e.stack;
    if (typeof stack === 'string') {
      var m = /xmas-user-code:(\d+):\d+/.exec(stack);
      if (m) {
        var line = Number(m[1]) - lineOffset;
        if (line >= 1 && line <= srcLines + 1) return Math.min(line, srcLines);
      }
    }
    // Firefox reports SyntaxError positions on the error itself; best effort.
    return 0;
  }

  function describe(e, srcLines) {
    var name = (e && e.name) || 'Error';
    var msg = e && e.message !== undefined ? String(e.message) : String(e);
    var line = userLine(e, srcLines);
    var s = 'error: ' + name + ': ' + msg + (line ? ' (line ' + line + ')' : '');
    var max = CFG.maxStatusChars || 200;
    return s.length > max ? s.slice(0, max - 1) + '…' : s;
  }

  // ---- items ----
  var DEFAULT_COLORS = ['#ffffff', '#ff3333'];
  var SHAPES = { dot: 1, square: 1, star: 1, flake: 1, bulb: 1 };
  var STATS_N = 30;
  var WARMUP_FRAMES = 3;

  var items = new Map();
  var paused = false;
  var pausedAt = 0;

  function setStatus(it, status) {
    if (it.status === status) return;
    it.status = status;
    post({ type: 'status', id: it.id, status: status });
  }

  function resetStats(it) {
    it.frames = 0;
    it.sum = 0;
    it.count = 0;
    it.idx = 0;
    it.ring = new Float64Array(STATS_N);
    it.throttled = false;
  }

  function effectiveFps(it) {
    var fps = it.fps > 0 ? it.fps : 60;
    return it.throttled ? Math.min(fps, CFG.throttledFps) : fps;
  }

  function sizeCanvas(it, pixelW, pixelH) {
    pixelW = Math.max(1, Math.min(CFG.maxCanvasW, Math.round(pixelW) || 1));
    pixelH = Math.max(1, Math.min(CFG.maxCanvasH, Math.round(pixelH) || 1));
    it.pixelW = pixelW;
    it.pixelH = pixelH;
    if (it.canvas.width !== pixelW) it.canvas.width = pixelW;
    if (it.canvas.height !== pixelH) it.canvas.height = pixelH;
  }

  function compileItem(it) {
    it.dead = false;
    it.fn = null;
    it.t0 = null;
    it.last = -Infinity;
    it.self = {};
    resetStats(it);
    var srcLines = 1;
    try {
      post({ type: 'busy', id: it.id });
      if (it.kind === 'code') {
        var src = String((it.data && it.data.code) || '');
        srcLines = src.split('\n').length;
        it.srcLines = srcLines;
        var draw = buildCode(src).call(it.self);
        if (typeof draw !== 'function') throw new Error('no function draw(ctx, t, w, h) found');
        it.fn = draw;
      } else {
        var expr = String((it.data && it.data.expr) || '');
        it.srcLines = expr.split('\n').length;
        it.fn = buildTixy(expr);
        var d = it.data || {};
        it.cols = Math.max(1, Math.min(128, Math.floor(d.cols) || 16));
        it.rows = Math.max(1, Math.min(128, Math.floor(d.rows) || 16));
        it.shape = SHAPES[d.shape] ? d.shape : 'dot';
        var c = Array.isArray(d.colors) ? d.colors : DEFAULT_COLORS;
        it.c0 = typeof c[0] === 'string' ? c[0] : DEFAULT_COLORS[0];
        it.c1 = typeof c[1] === 'string' ? c[1] : DEFAULT_COLORS[1];
        it.colorCache = new Map();
      }
      setStatus(it, 'ok');
    } catch (e) {
      it.dead = true;
      setStatus(it, describe(e, it.srcLines || srcLines));
    }
  }

  function addItem(msg) {
    var old = items.get(msg.id);
    if (old) items.delete(msg.id);
    var frames = !msg.canvas;
    var asPixels = frames && !!msg.pixels;
    var canvas = frames ? new NewOffscreen(Math.max(1, Math.min(CFG.maxCanvasW, Math.round(msg.pixelW) || 1)), Math.max(1, Math.min(CFG.maxCanvasH, Math.round(msg.pixelH) || 1))) : msg.canvas;
    var ctx = asPixels ? canvas.getContext('2d', { willReadFrequently: true }) : canvas.getContext('2d');
    var it = {
      id: msg.id,
      kind: msg.kind,
      canvas: canvas,
      asFrames: frames && !asPixels,
      asPixels: asPixels,
      free: [], // pixels mode: returned ArrayBuffers ready for reuse
      inflight: 0,
      ctx: ctx,
      w: msg.w,
      h: msg.h,
      data: msg.data,
      fps: msg.fps,
      status: null,
      active: true,
    };
    sizeCanvas(it, msg.pixelW, msg.pixelH);
    items.set(it.id, it);
    compileItem(it);
    schedule();
  }

  function updateItem(msg) {
    var it = items.get(msg.id);
    if (!it) return;
    it.data = msg.data;
    if (typeof msg.w === 'number') it.w = msg.w;
    if (typeof msg.h === 'number') it.h = msg.h;
    if (typeof msg.fps === 'number') it.fps = msg.fps;
    if (msg.pixelW && msg.pixelH) sizeCanvas(it, msg.pixelW, msg.pixelH);
    it.status = null; // always report again after an edit
    compileItem(it);
    schedule();
  }

  // ---- drawing ----
  function resetContext(it) {
    var ctx = it.ctx;
    if (typeof ctx.reset === 'function') {
      ctx.reset();
    } else {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, it.canvas.width, it.canvas.height);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      ctx.shadowBlur = 0;
      ctx.shadowColor = 'rgba(0,0,0,0)';
      ctx.filter = 'none';
    }
    ctx.setTransform(it.canvas.width / it.w, 0, 0, it.canvas.height / it.h, 0, 0);
  }

  function drawCode(it, t) {
    resetContext(it);
    it.fn.call(it.self, it.ctx, t, it.w, it.h);
  }

  function isColorString(it, s) {
    var hit = it.colorCache.get(s);
    if (hit !== undefined) return hit;
    var ok = false;
    if (s.length <= 40 && /^(#[0-9a-f]{3,8}|[a-z]+|(rgb|hsl|hwb|lab|lch|oklab|oklch|color)a?\(.*\))$/i.test(s)) {
      var ctx = it.ctx;
      var keep = ctx.fillStyle;
      ctx.fillStyle = '#000000';
      ctx.fillStyle = s;
      var a = ctx.fillStyle;
      ctx.fillStyle = '#ffffff';
      ctx.fillStyle = s;
      var b = ctx.fillStyle;
      ctx.fillStyle = keep;
      ok = a === b;
    }
    if (it.colorCache.size > 500) it.colorCache.clear();
    it.colorCache.set(s, ok);
    return ok;
  }

  function starPath(ctx, cx, cy, r) {
    ctx.beginPath();
    for (var k = 0; k < 10; k++) {
      var rr = k % 2 === 0 ? r : r * 0.45;
      var a = -Math.PI / 2 + (k * Math.PI) / 5;
      var px = cx + Math.cos(a) * rr;
      var py = cy + Math.sin(a) * rr;
      if (k === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  function drawShape(ctx, shape, cx, cy, r, color) {
    if (shape === 'square') {
      ctx.fillStyle = color;
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    } else if (shape === 'star') {
      ctx.fillStyle = color;
      starPath(ctx, cx, cy, r * 1.1);
      ctx.fill();
    } else if (shape === 'flake') {
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(0.6, r * 0.16);
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (var k = 0; k < 6; k++) {
        var a = (k * Math.PI) / 3 - Math.PI / 2;
        var ca = Math.cos(a);
        var sa = Math.sin(a);
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + ca * r, cy + sa * r);
        // little branches at 60% of the arm
        var bx = cx + ca * r * 0.6;
        var by = cy + sa * r * 0.6;
        var b1 = a + Math.PI / 3;
        var b2 = a - Math.PI / 3;
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + Math.cos(b1) * r * 0.32, by + Math.sin(b1) * r * 0.32);
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + Math.cos(b2) * r * 0.32, by + Math.sin(b2) * r * 0.32);
      }
      ctx.stroke();
    } else if (shape === 'bulb') {
      var br = r * 0.72;
      var by0 = cy + r * 0.2;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(cx, by0, br, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#4A5F80'; // the cap
      ctx.fillRect(cx - br * 0.4, by0 - br - r * 0.28, br * 0.8, r * 0.34);
      ctx.fillStyle = 'rgba(255,255,255,0.55)'; // highlight
      ctx.beginPath();
      ctx.arc(cx - br * 0.32, by0 - br * 0.32, br * 0.2, 0, TAU);
      ctx.fill();
    } else {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, TAU);
      ctx.fill();
    }
  }

  var HAS_PATH2D = typeof Path2D === 'function';

  /** Fills the batched dots/squares (one fill per colour instead of one per cell). */
  function flushBatch(it, b) {
    var ctx = it.ctx;
    if (b.p0) {
      ctx.fillStyle = it.c0;
      ctx.fill(b.p0);
      b.p0 = null;
    }
    if (b.p1) {
      ctx.fillStyle = it.c1;
      ctx.fill(b.p1);
      b.p1 = null;
    }
  }

  function drawTixy(it, t) {
    var ctx = it.ctx;
    resetContext(it);
    var cols = it.cols;
    var rows = it.rows;
    var cw = it.w / cols;
    var ch = it.h / rows;
    var cell = Math.min(cw, ch);
    var fontSet = false;
    var defShape = it.shape;
    var batchable = HAS_PATH2D && (defShape === 'dot' || defShape === 'square');
    var square = defShape === 'square';
    var b = { p0: null, p1: null };
    var fn = it.fn;
    var i = 0;
    for (var y = 0; y < rows; y++) {
      var cy = (y + 0.5) * ch;
      for (var x = 0; x < cols; x++, i++) {
        var v = fn(t, i, x, y);
        if (typeof v === 'function') {
          // `(t, i, x, y) => ...` pasted as the whole expression
          fn = it.fn = v;
          v = fn(t, i, x, y);
        }
        if (v === undefined || v === null || v === false) continue;
        var cx = (x + 0.5) * cw;
        var size = 1;
        var color = it.c0;
        var shape = defShape;
        var type = typeof v;
        if (type === 'number') {
          if (v !== v || v === 0) continue;
          size = Math.min(1, Math.abs(v));
          if (batchable) {
            // fast path: the default shape in one of the two scene colours, collected into one path per colour
            var r = (size * cell) / 2;
            var p;
            if (v > 0) p = b.p0 || (b.p0 = new Path2D());
            else p = b.p1 || (b.p1 = new Path2D());
            if (square) p.rect(cx - r, cy - r, r * 2, r * 2);
            else {
              p.moveTo(cx + r, cy);
              p.arc(cx, cy, r, 0, TAU);
            }
            continue;
          }
          color = v > 0 ? it.c0 : it.c1;
        } else if (type === 'boolean') {
          // true
          if (batchable) {
            var r2 = cell / 2;
            var p2 = b.p0 || (b.p0 = new Path2D());
            if (square) p2.rect(cx - r2, cy - r2, r2 * 2, r2 * 2);
            else {
              p2.moveTo(cx + r2, cy);
              p2.arc(cx, cy, r2, 0, TAU);
            }
            continue;
          }
        } else if (type === 'string') {
          if (v === '') continue;
          if (isColorString(it, v)) {
            color = v;
          } else {
            if (v.length > 12) v = v.slice(0, 12);
            if (b.p0 || b.p1) flushBatch(it, b);
            if (!fontSet) {
              fontSet = true;
              ctx.font = Math.max(2, Math.round(cell * 0.85)) + 'px sans-serif';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
            }
            ctx.fillStyle = '#000';
            ctx.fillText(v, cx, cy + cell * 0.04, cw * 1.5);
            continue;
          }
        } else if (type === 'object') {
          if (typeof v.size === 'number') {
            if (v.size !== v.size || v.size === 0) continue;
            size = Math.min(1, Math.abs(v.size));
          }
          if (typeof v.color === 'string' && isColorString(it, v.color)) color = v.color;
          if (typeof v.shape === 'string' && SHAPES[v.shape]) shape = v.shape;
        } else {
          continue;
        }
        if (b.p0 || b.p1) flushBatch(it, b);
        drawShape(ctx, shape, cx, cy, (size * cell) / 2, color);
      }
    }
    if (b.p0 || b.p1) flushBatch(it, b);
  }

  function frame(it, tNow) {
    if (it.t0 === null) it.t0 = tNow;
    var t = (tNow - it.t0) / 1000;
    var start = now();
    try {
      sizeCanvas(it, it.pixelW, it.pixelH); // user code may have set ctx.canvas.width = 30000 last frame
      if (it.kind === 'code') drawCode(it, t);
      else drawTixy(it, t);
      sizeCanvas(it, it.pixelW, it.pixelH);
    } catch (e) {
      it.dead = true;
      setStatus(it, describe(e, it.srcLines || 1));
      return;
    }
    var dt = now() - start;
    it.frames++;
    // rolling average over the last STATS_N frames
    it.sum += dt - it.ring[it.idx];
    it.ring[it.idx] = dt;
    it.idx = (it.idx + 1) % STATS_N;
    if (it.count < STATS_N) it.count++;
    var limit = it.frames <= WARMUP_FRAMES ? CFG.pauseMs * 4 : CFG.pauseMs; // the first frames pay for JIT
    if (dt > limit) {
      it.dead = true;
      setStatus(it, 'paused: too slow');
    } else if (!it.throttled && it.count >= STATS_N && it.sum / STATS_N > CFG.throttleAvgMs) {
      it.throttled = true;
    }
    if (it.asFrames && !it.dead) postFrame(it);
    else if (it.asPixels && !it.dead) postPixels(it);
  }

  /** Pixels mode: reads the canvas back and posts the bytes in a recycled buffer (no allocation in steady state on the host side). */
  function postPixels(it) {
    var w = it.canvas.width;
    var h = it.canvas.height;
    var size = w * h * 4;
    var buf = null;
    try {
      while (it.free.length) {
        var b = it.free.pop();
        if (b.byteLength === size) {
          buf = b;
          break;
        }
      }
      if (!buf) buf = new ArrayBuffer(size);
      new Uint8Array(buf).set(it.ctx.getImageData(0, 0, w, h).data);
    } catch (e) {
      it.dead = true;
      setStatus(it, 'error: could not read the frame');
      return;
    }
    it.inflight++;
    post({ type: 'pixels', id: it.id, buffer: buf, width: w, height: h }, [buf]);
  }

  /** Frames mode: hands the finished canvas to the host as a transferred ImageBitmap (the canvas is blank afterwards). */
  function postFrame(it) {
    var bitmap;
    try {
      bitmap = it.canvas.transferToImageBitmap();
    } catch (e) {
      it.dead = true;
      setStatus(it, 'error: could not read the frame');
      return;
    }
    it.inflight++;
    post({ type: 'frame', id: it.id, bitmap: bitmap }, [bitmap]);
  }

  // ---- the loop ----
  var scheduled = false;
  var lastBeat = 0;
  var due = [];

  function byLast(a, b) {
    return a.last < b.last ? -1 : a.last > b.last ? 1 : 0; // (-Infinity - -Infinity would be NaN)
  }

  function tick() {
    scheduled = false;
    if (paused) return;
    var tNow = now();
    if (tNow - lastBeat > 200) {
      lastBeat = tNow;
      post({ type: 'heartbeat', now: tNow });
    }
    due.length = 0;
    items.forEach(function (it) {
      if (it.dead || !it.active || it.inflight >= MAX_INFLIGHT) return;
      var interval = 1000 / effectiveFps(it);
      if (tNow - it.last < interval - 4) return;
      due.push(it);
    });
    // Longest waiting first; when the budget of this tick is used up the rest stays due for the next tick.
    if (due.length > 1) due.sort(byLast);
    for (var k = 0; k < due.length; k++) {
      var it = due[k];
      if (k > 0 && now() - tNow > CFG.tickBudgetMs) break;
      it.last = tNow;
      post({ type: 'busy', id: it.id });
      frame(it, tNow);
    }
    due.length = 0;
    schedule();
  }

  function schedule() {
    if (scheduled || paused || items.size === 0) return;
    scheduled = true;
    if (raf) raf(tick);
    else setTimer(tick, 16);
  }

  setRepeat(function heartbeat() {
    post({ type: 'heartbeat', now: now() });
  }, 250);

  // ---- messages ----
  self.onmessage = function (ev) {
    var msg = ev.data;
    if (!msg || typeof msg.type !== 'string') return;
    var it;
    switch (msg.type) {
      case 'add':
        addItem(msg);
        break;
      case 'update':
        updateItem(msg);
        break;
      case 'remove':
        items.delete(msg.id);
        break;
      case 'ack':
        it = items.get(msg.id);
        if (it && it.inflight > 0) {
          if (it.asPixels && msg.buffer instanceof ArrayBuffer && it.free.length < MAX_INFLIGHT) it.free.push(msg.buffer);
          it.inflight--;
          if (it.inflight === MAX_INFLIGHT - 1) schedule();
        }
        break;
      case 'fps':
        it = items.get(msg.id);
        if (it) it.fps = msg.fps;
        break;
      case 'resize':
        it = items.get(msg.id);
        if (it) sizeCanvas(it, msg.pixelW, msg.pixelH);
        break;
      case 'active':
        it = items.get(msg.id);
        if (it && it.active !== !!msg.active) {
          it.active = !!msg.active;
          if (it.active) {
            it.last = -Infinity; // draw soon
            schedule();
          }
        }
        break;
      case 'pause':
        if (!paused) {
          paused = true;
          pausedAt = now();
        }
        break;
      case 'resume':
        if (paused) {
          paused = false;
          var gap = now() - pausedAt;
          items.forEach(function (i2) {
            if (i2.t0 !== null) i2.t0 += gap; // animations continue where they stopped
            i2.last = -Infinity;
          });
          schedule();
        }
        break;
    }
  };

  post({ type: 'ready' });
})();
