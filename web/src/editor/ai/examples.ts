// Starter code and tixy examples for the Gizmos tab.
import type { TixyShape } from '@shared';
import { CODE_EXAMPLES_A } from './examples-code-a';
import { CODE_EXAMPLES_B } from './examples-code-b';

const CODE_STARTER = `// A bouncing bauble. Edit it and watch the preview.
// Helpers: lerp, ease, spring, loop, noise, rand, TAU, PALETTE
function draw(ctx, t, w, h) {
  const k = ease(Math.abs(loop(t, 2) * 2 - 1));
  const r = h * 0.2;
  const y = lerp(h * 0.3, h * 0.7, k);
  ctx.fillStyle = PALETTE.gold;
  ctx.fillRect(w / 2 - 6, y - r - 12, 12, 14);
  ctx.fillStyle = PALETTE.bulbRed;
  ctx.beginPath();
  ctx.arc(w / 2, y, r, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.7)';
  ctx.beginPath();
  ctx.arc(w / 2 - r * 0.35, y - r * 0.35, r * 0.2, 0, TAU);
  ctx.fill();
}
`;

export const CODE_DEFAULT_SIZE = { w: 480, h: 270 };

export interface CodeExample {
  id: string;
  name: string;
  code: string;
  /** Item box (stage px); the preview uses its aspect. */
  w: number;
  h: number;
}

const CODE_SNOWBALL = `// A spinning snowball flies across in an arc, leaves a snowy trail and goes "poof" at the edge.
// Helpers: lerp, ease, spring, loop, noise, rand, TAU, PALETTE
const FLY = 1.8, PUFF = 0.9, REST = 0.5, PERIOD = FLY + PUFF + REST;
const R = rand(3);
const BITS = []; // puff: angle, speed, size
for (let k = 0; k < 22; k++) BITS.push([R() * TAU, 0.4 + R() * 0.8, 3 + R() * 6]);
const LUMPS = []; // lumps on the ball: angle, distance, size
for (let k = 0; k < 11; k++) LUMPS.push([R() * TAU, 0.2 + R() * 0.65, 0.06 + R() * 0.08]);
const FLECKS = []; // bits falling off the trail
for (let k = 0; k < 18; k++) FLECKS.push([R(), R() - 0.5, 1 + R() * 2.2]);

function pos(k, w, h, r) {
  const x = lerp(-r, w - r * 1.3, k);
  const y = h * 0.82 - Math.sin(k * Math.PI * 0.92) * h * 0.55 + k * h * 0.1;
  return [x, y];
}

function draw(ctx, t, w, h) {
  const r = Math.min(w, h) * 0.1;
  const c = loop(t, PERIOD) * PERIOD;
  const k = Math.min(1, c / FLY);
  const [bx, by] = pos(k, w, h, r);

  // trail: a tapered streak along the path behind the ball
  const fade = c > FLY ? Math.max(0, 1 - (c - FLY) / 0.25) : 1;
  if (k > 0.02 && fade > 0) {
    const L = [], Rt = [], N = 16;
    for (let j = 0; j <= N; j++) {
      const kk = Math.max(0, k - (j / N) * 0.3);
      const [x, y] = pos(kk, w, h, r);
      const [x2, y2] = pos(kk + 0.001, w, h, r);
      const d = Math.hypot(x2 - x, y2 - y) || 1;
      const nx = -(y2 - y) / d, ny = (x2 - x) / d, wd = r * 0.85 * (1 - j / N);
      L.push([x + nx * wd, y + ny * wd]);
      Rt.push([x - nx * wd, y - ny * wd]);
    }
    const [tx, ty] = pos(Math.max(0, k - 0.3), w, h, r);
    const g = ctx.createLinearGradient(tx, ty, bx, by);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(1, 'rgba(255,255,255,' + 0.6 * fade + ')');
    ctx.fillStyle = g;
    ctx.beginPath();
    L.forEach(([x, y], j) => (j ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    for (let j = N; j >= 0; j--) ctx.lineTo(Rt[j][0], Rt[j][1]);
    ctx.fill();
  }
  // flecks that drop off the trail and fall
  for (const [ph, dx, sz] of FLECKS) {
    const born = ph * FLY;
    const age = c - born;
    if (age < 0 || age > 0.9 || born > k * FLY) continue;
    const [x, y] = pos(born / FLY, w, h, r);
    ctx.fillStyle = 'rgba(255,255,255,' + (1 - age / 0.9) + ')';
    ctx.beginPath();
    ctx.arc(x + dx * r * 1.2 - age * 10, y + dx * r + age * age * h * 0.5, sz, 0, TAU);
    ctx.fill();
  }

  if (c < FLY) {
    // the ball: shadowed sphere, spinning lumps, highlight
    ctx.save();
    ctx.translate(bx, by);
    let g = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r);
    g.addColorStop(0, '#FFFFFF');
    g.addColorStop(0.65, PALETTE.snowBlue);
    g.addColorStop(1, '#A9CCEB');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fill();
    ctx.rotate(t * 9);
    ctx.fillStyle = 'rgba(120,165,215,.35)';
    for (const [a, d, s] of LUMPS) {
      ctx.beginPath();
      ctx.arc(Math.cos(a) * d * r, Math.sin(a) * d * r, s * r, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    ctx.beginPath();
    ctx.ellipse(bx - r * 0.38, by - r * 0.42, r * 0.22, r * 0.14, -0.6, 0, TAU);
    ctx.fill();
  } else if (c < FLY + PUFF) {
    // poof! a burst of snow at the edge
    const p = (c - FLY) / PUFF;
    const e = 1 - Math.pow(1 - p, 3);
    let [px, py] = pos(1, w, h, r);
    px -= r * 0.2;
    // one cloud path (no overlap seams), made of a few round lobes
    ctx.fillStyle = 'rgba(255,255,255,' + 0.95 * (1 - p * p) + ')';
    ctx.beginPath();
    for (let j = 0; j < 7; j++) {
      const a = (j / 6) * TAU + 0.4, d = j ? r * 0.9 * e : 0;
      const cx = px + Math.cos(a) * d, cy = py + Math.sin(a) * d - p * r * 0.6;
      const rr = r * (0.75 + 0.45 * e) * (1 - p * 0.5) * (j % 2 ? 0.85 : 1);
      ctx.moveTo(cx + rr, cy);
      ctx.arc(cx, cy, rr, 0, TAU);
    }
    ctx.fill('nonzero');
    for (const [a, sp, sz] of BITS) {
      const d = r * (0.6 + sp * 3.2 * e);
      ctx.fillStyle = 'rgba(255,255,255,' + (1 - p) + ')';
      ctx.beginPath();
      ctx.arc(px + Math.cos(a) * d - e * r * 0.8, py + Math.sin(a) * d + p * p * r * 2.5, sz * (1 - p * 0.5), 0, TAU);
      ctx.fill();
    }
  }
}
`;

const CODE_SNOWSTORM = `// A blizzard: snow blown from left to right in gusts, with curly wind streaks.
// Helpers: lerp, ease, spring, loop, noise, rand, TAU, PALETTE
// Speed: many small outlines are slow to draw. So the soft blobs and the snow crystals are painted only once, in two
// sizes, and then stamped for every flake. r: radius, half: half the side of the stamp, zoom: painted this much bigger
// (crystals spin and change size, that keeps them crisp).
const BLOBS = [{ r: 2.9, half: 7, zoom: 1 }, { r: 3.7, half: 9, zoom: 1 }];
const CRYSTALS = [{ r: 4.5, half: 5.5, zoom: 2 }, { r: 8.5, half: 9.5, zoom: 2 }];
let stamps = null; // all stamps side by side, as a fill pattern
let k = 0; // canvas pixels per unit when the stamps were painted

const R = rand(5);
const FLAKES = [];
for (let n = 0; n < 220; n++) {
  const z = R(); // depth: 0 far, 1 near
  FLAKES.push({ x: R(), y: R(), z, r: 0.8 + z * z * 3.4, sp: 0.6 + R() * 0.8, wob: R() * TAU, star: R() < 0.14, spin: R() * TAU });
}
FLAKES.sort((a, b) => a.z - b.z);

// wind: smooth gusts. W is how far the wind has carried things, V how fast it blows now.
const W = (t) => t * 0.5 + 0.55 * Math.sin(t * 0.7) / 0.7 * 0.5 + 0.35 * Math.sin(t * 1.9 + 1) / 1.9 * 0.5;
const V = (t) => 0.5 + 0.275 * Math.cos(t * 0.7) + 0.175 * Math.cos(t * 1.9 + 1);

function draw(ctx, t, w, h) {
  if (k !== ctx.canvas.width / w) paintStamps(ctx, w, h);
  const wind = W(t), v = V(t);
  const m = 20; // margin so flakes wrap off screen
  ctx.strokeStyle = PALETTE.snow;
  // curved wind streaks, made of short pieces that fade in and out
  for (let n = 0; n < 5; n++) {
    const p = loop(wind * 0.55 + n * 0.37, 1);
    const x0 = lerp(-w * 0.6, w * 1.2, p);
    const y0 = h * (0.15 + ((n * 0.29) % 0.8)) + p * h * 0.25;
    const len = w * (0.35 + 0.15 * (n % 2));
    if (x0 > w || x0 + len < 0) continue; // out of sight
    const Y = (u) => y0 + u * len * 0.22 + Math.sin(u * 5 + n + t * 1.3) * h * 0.035;
    const bright = 0.2 + v * 0.3;
    ctx.lineWidth = 2 + (n % 3);
    for (let j = 0; j < 24; j++) {
      const a = j / 24, b = (j + 1) / 24;
      ctx.globalAlpha = bright * Math.min(b / 0.6, (1 - a) / 0.4);
      ctx.beginPath(); ctx.moveTo(x0 + a * len, Y(a)); ctx.lineTo(x0 + b * len, Y(b)); ctx.stroke();
    }
    // a faint curl at the end of some streaks
    if (n % 2 === 0) {
      ctx.globalAlpha = bright * 0.1;
      ctx.beginPath(); ctx.arc(x0 + len, Y(1) - 10, 10, -Math.PI / 2, -Math.PI * 0.9, true); ctx.stroke();
    }
  }

  ctx.lineCap = 'round';
  for (const f of FLAKES) {
    const depth = 0.35 + f.z * 0.9;
    const travel = wind * f.sp * depth;
    let x = ((f.x + travel * 1.1) % 1) * (w + 2 * m) - m;
    let y = ((f.y + travel * 0.45 + t * 0.03 * depth) % 1) * (h + 2 * m) - m;
    y += Math.sin(t * 2 + f.wob) * 4 * depth;
    x += noise(f.wob, t * 0.5) * 12 - 6;
    const a = 0.45 + f.z * 0.55;
    if (f.star) {
      const r = f.r * 2 + 2, s = CRYSTALS[r < 6 ? 0 : 1];
      stamp(ctx, s, x, y, f.spin + t * (1 + f.sp), r / s.r, a);
    } else if (f.z > 0.72) {
      // near: a soft, blurry blob with a faint streak behind it (longer in a gust)
      const s = 4 + v * 22 * f.z;
      ctx.globalAlpha = a * 0.22;
      ctx.lineWidth = f.r;
      ctx.beginPath(); ctx.moveTo(x - s, y - s * 0.42); ctx.lineTo(x, y); ctx.stroke();
      stamp(ctx, BLOBS[f.r < 3.3 ? 0 : 1], x, y, 0, 1, a);
    } else {
      ctx.globalAlpha = a;
      ctx.fillStyle = f.z < 0.3 ? PALETTE.snowBlue : PALETTE.snow;
      ctx.beginPath(); ctx.arc(x, y, f.r, 0, TAU); ctx.fill();
    }
  }
}

// Paints the stamps side by side in the top left corner, keeps them as a pattern and wipes the canvas.
function paintStamps(ctx, w, h) {
  k = ctx.canvas.width / w;
  let left = 0;
  ctx.save();
  for (const s of [...BLOBS, ...CRYSTALS]) {
    s.px = Math.ceil(s.half * s.zoom * k); // half the side, in canvas pixels
    s.mid = left + s.px;
    left += s.px * 2;
    ctx.setTransform(k * s.zoom, 0, 0, k * s.zoom, s.mid, s.px);
    if (BLOBS.includes(s)) blob(ctx, s.r);
    else crystal(ctx, s.r);
  }
  ctx.restore();
  stamps = ctx.createPattern(ctx.canvas, 'no-repeat');
  ctx.clearRect(0, 0, w, h);
}

function stamp(ctx, s, x, y, angle, size, alpha) {
  ctx.save();
  // in whole canvas pixels: a stamp that is not turned is then simply copied, which is fastest
  ctx.setTransform(size / s.zoom, 0, 0, size / s.zoom, Math.round(x * k), Math.round(y * k));
  if (angle) ctx.rotate(angle);
  ctx.translate(-s.mid, -s.px);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = stamps;
  ctx.fillRect(s.mid - s.px, 0, s.px * 2, s.px * 2);
  ctx.restore();
}

function blob(ctx, r) {
  for (const [size, alpha] of [[2.1, 0.18], [1.45, 0.3], [0.85, 0.9]]) {
    ctx.fillStyle = 'rgba(255,255,255,' + alpha + ')';
    ctx.beginPath(); ctx.arc(0, 0, r * size, 0, TAU); ctx.fill();
  }
}

function crystal(ctx, r) {
  ctx.strokeStyle = PALETTE.snow;
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(1, r * 0.18);
  ctx.beginPath();
  for (let n = 0; n < 6; n++) {
    const a = (n * TAU) / 6, x = Math.cos(a) * r, y = Math.sin(a) * r;
    ctx.moveTo(0, 0);
    ctx.lineTo(x, y);
    for (const twig of [a - 0.9, a + 0.9]) {
      ctx.moveTo(x * 0.55, y * 0.55);
      ctx.lineTo(x * 0.55 + Math.cos(twig) * r * 0.35, y * 0.55 + Math.sin(twig) * r * 0.35);
    }
  }
  ctx.stroke();
}
`;

const CODE_FIREPLACE = `// A cosy brick fireplace: mantel, log pile, flickering fire, rising embers.
// Helpers: lerp, ease, spring, loop, noise, rand, TAU, PALETTE
const R = rand(12);
const EMBERS = [];
for (let k = 0; k < 26; k++) EMBERS.push([R() * 2 - 1, R(), 2 + R() * 2.5, 1 + R() * 1.8]);

function draw(ctx, t, w, h) {
  const s = Math.min(w / 400, h / 340);
  ctx.translate(w / 2 - 200 * s, h - 340 * s);
  ctx.scale(s, s);
  const flick = noise(t * 3, 1.5) * 0.6 + noise(t * 9, 4.2) * 0.4; // 0..1
  const fx = 200, fy = 296; // fire base


  // brick surround
  ctx.save();
  ctx.beginPath();
  ctx.rect(28, 66, 344, 254);
  ctx.clip();
  ctx.fillStyle = '#B4432F';
  ctx.fillRect(28, 66, 344, 254);
  ctx.fillStyle = 'rgba(255,190,150,.16)'; // a few lighter bricks
  for (let k = 0; k < 16; k++) {
    const row = (k * 7) % 14, col = (k * 5) % 10;
    ctx.fillRect(9 + col * 38 + (row % 2) * 19, 66 + row * 18, 38, 18);
  }
  ctx.fillStyle = '#7E2A1E'; // mortar lines
  for (let y = 66, row = 0; y < 320; y += 18, row++) {
    ctx.fillRect(28, y, 344, 2);
    for (let x = 9 + (row % 2) * 19; x < 372; x += 38) ctx.fillRect(x, y, 2, 18);
  }
  ctx.restore();
  // hearth slab
  ctx.fillStyle = '#9AA9BD';
  rr(ctx, 6, 318, 388, 22, 6);
  ctx.fillStyle = '#C9D6E3';
  rr(ctx, 6, 318, 388, 8, 4);

  // warm firelight on the bricks and the hearth
  let g = ctx.createRadialGradient(fx, fy - 40, 30, fx, fy - 40, 240);
  g.addColorStop(0, 'rgba(255,200,90,' + (0.45 + flick * 0.3) + ')');
  g.addColorStop(1, 'rgba(255,160,60,0)');
  ctx.fillStyle = g;
  ctx.fillRect(6, 66, 388, 274);
  // firebox opening (arched)
  const ox = 96, ow = 208, oy = 140;
  ctx.fillStyle = '#E8DCC8';
  arch(ctx, ox - 10, oy - 10, ow + 20, 320 - oy + 10);
  ctx.fill();
  g = ctx.createLinearGradient(0, oy, 0, 320);
  g.addColorStop(0, '#1A0B07');
  g.addColorStop(1, '#3B1A0E');
  ctx.fillStyle = g;
  arch(ctx, ox, oy, ow, 320 - oy);
  ctx.fill();

  // glow inside the box
  ctx.save();
  arch(ctx, ox, oy, ow, 320 - oy);
  ctx.clip();
  g = ctx.createRadialGradient(fx, fy - 20, 10, fx, fy - 30, 150);
  g.addColorStop(0, 'rgba(255,130,40,' + (0.4 + flick * 0.25) + ')');
  g.addColorStop(1, 'rgba(255,90,20,0)');
  ctx.fillStyle = g;
  ctx.fillRect(ox, oy, ow, 320 - oy);

  // back logs, flames in four layers, front logs of the pile
  log(ctx, fx - 74, 290, 100, 22, -0.18);
  log(ctx, fx - 26, 290, 100, 22, 0.18);
  flames(ctx, t, fx, fy - 6, 7, 58, 130, '#FF4E1F', 0);
  flames(ctx, t, fx, fy - 6, 6, 46, 100, '#FF8A1F', 3);
  flames(ctx, t, fx, fy - 6, 5, 32, 72, PALETTE.yellow, 6);
  flames(ctx, t, fx, fy - 6, 3, 18, 42, '#FFF4C2', 9);
  log(ctx, fx - 82, 306, 82, 22, 0);
  log(ctx, fx + 2, 306, 82, 22, 0);
  log(ctx, fx - 40, 288, 80, 20, 0);
  // embers glowing on the grate
  for (let k = 0; k < 9; k++) {
    const a = 0.4 + 0.6 * noise(t * 4, k * 1.7);
    ctx.fillStyle = 'rgba(255,' + (120 + k * 10) + ',40,' + a + ')';
    ctx.beginPath();
    ctx.ellipse(fx - 64 + k * 16, 318, 7, 3, 0, 0, TAU);
    ctx.fill();
  }
  ctx.restore();

  // rising embers (can leave the box)
  ctx.globalCompositeOperation = 'lighter';
  for (const [ex, ph, sp, r] of EMBERS) {
    const k = loop(t / sp + ph, 1);
    const y = fy - 20 - k * 210;
    const x = fx + ex * 60 * (1 - k * 0.4) + Math.sin(t * 2 + ph * 9) * 10 * k;
    if (y < oy - 4 && Math.abs(x - fx) > ow / 2 - 14) continue;
    ctx.fillStyle = 'rgba(255,' + Math.round(200 - k * 120) + ',60,' + (1 - k) + ')';
    ctx.beginPath();
    ctx.arc(x, y, r * (1 - k * 0.5), 0, TAU);
    ctx.fill();
  }

  ctx.globalCompositeOperation = 'source-over';

  // mantel shelf
  ctx.fillStyle = 'rgba(0,0,0,.25)';
  ctx.fillRect(22, 66, 356, 8);
  ctx.fillStyle = PALETTE.wood;
  rr(ctx, 0, 40, 400, 28, 6);
  ctx.fillStyle = '#B07A40';
  rr(ctx, 0, 40, 400, 9, 5);
  ctx.fillStyle = '#5E3A18';
  ctx.fillRect(8, 64, 384, 4);
  gift(ctx, 300, 14, 30, 26, PALETTE.sky, PALETTE.red);
  gift(ctx, 334, 22, 24, 18, PALETTE.yellow, PALETTE.greenLight);
  gift(ctx, 60, 18, 28, 22, PALETTE.bulbGreen, PALETTE.gold);
  // garland with bulbs on the mantel
  ctx.strokeStyle = PALETTE.pine;
  ctx.lineWidth = 9;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(12, 70);
  for (let k = 0; k < 4; k++) ctx.quadraticCurveTo(12 + k * 94 + 47, 98, 12 + (k + 1) * 94, 70);
  ctx.stroke();
  const cols = [PALETTE.bulbRed, PALETTE.bulbYellow, PALETTE.bulbGreen, PALETTE.sky];
  for (let k = 0; k < 12; k++) {
    const u = (k + 0.5) / 12, seg = u * 4, p = seg % 1;
    const bx = 12 + seg * 94, by = 70 + 4 * p * (1 - p) * 14 + 6;
    const on = noise(t * 1.5, k * 3.1) > 0.35;
    ctx.fillStyle = cols[k % 4];
    ctx.globalAlpha = on ? 1 : 0.55;
    ctx.beginPath();
    ctx.arc(bx, by, 5, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  // stockings
  stocking(ctx, 90, 80, PALETTE.red, t);
  stocking(ctx, 290, 80, PALETTE.greenLight, t + 1);
}

function flames(ctx, t, fx, fy, n, spread, tall, col, seed) {
  ctx.fillStyle = col;
  for (let k = 0; k < n; k++) {
    const u = n === 1 ? 0 : k / (n - 1) - 0.5;
    const x = fx + u * spread * 2;
    const hgt = tall * (1 - Math.abs(u) * 1.2) * (0.55 + 0.7 * noise(t * 2.6 + k * 0.7, seed + k));
    const sw = (noise(t * 1.8, k + seed * 2.3) - 0.5) * 30;
    const wd = (spread / n) * 1.6 + 6;
    ctx.beginPath();
    ctx.moveTo(x - wd, fy);
    ctx.bezierCurveTo(x - wd, fy - hgt * 0.5, x + sw * 0.4 - wd * 0.3, fy - hgt * 0.7, x + sw, fy - hgt);
    ctx.bezierCurveTo(x + sw * 0.4 + wd * 0.3, fy - hgt * 0.7, x + wd, fy - hgt * 0.5, x + wd, fy);
    ctx.fill();
  }
}

function log(ctx, x, y, len, d, a) {
  ctx.save();
  ctx.translate(x + len / 2, y);
  ctx.rotate(a);
  ctx.fillStyle = '#6B4220';
  rr(ctx, -len / 2, -d / 2, len, d, d / 2);
  ctx.fillStyle = '#4E2E14';
  ctx.fillRect(-len / 2 + 10, -2, len - 26, 2);
  ctx.fillRect(-len / 2 + 20, d / 4, len - 40, 2);
  ctx.fillStyle = '#E2B47A'; // cut end with rings
  ctx.beginPath(); ctx.ellipse(len / 2 - 2, 0, d * 0.32, d / 2, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#B07A40';
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.ellipse(len / 2 - 2, 0, d * 0.18, d * 0.28, 0, 0, TAU); ctx.stroke();
  ctx.restore();
}

function stocking(ctx, x, y, col, t) {
  const a = Math.sin(t * 1.3) * 0.04;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(a);
  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.moveTo(-12, 8);
  ctx.lineTo(-12, 44);
  ctx.quadraticCurveTo(-12, 62, 6, 62);
  ctx.lineTo(18, 62);
  ctx.quadraticCurveTo(28, 62, 28, 53);
  ctx.quadraticCurveTo(28, 46, 18, 44);
  ctx.lineTo(12, 42);
  ctx.lineTo(12, 8);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  rr(ctx, -15, 0, 30, 13, 6);
  ctx.restore();
}

function arch(ctx, x, y, w, h) {
  const r = w / 2;
  ctx.beginPath();
  ctx.moveTo(x, y + h);
  ctx.lineTo(x, y + r * 0.5);
  ctx.ellipse(x + r, y + r * 0.5, r, r * 0.5, 0, Math.PI, 0);
  ctx.lineTo(x + w, y + h);
  ctx.closePath();
}

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
}

function gift(ctx, x, y, w, h, c, rib) {
  ctx.fillStyle = c;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = rib;
  ctx.fillRect(x + w / 2 - 3, y, 6, h);
  ctx.fillRect(x, y + 4, w, 5);
  ctx.beginPath();
  ctx.ellipse(x + w / 2 - 6, y - 3, 6, 4, -0.4, 0, TAU);
  ctx.ellipse(x + w / 2 + 6, y - 3, 6, 4, 0.4, 0, TAU);
  ctx.fill();
}
`;

const CODE_CANDLE = `// A red candle with wax drips and a flickering flame.
// Helpers: lerp, ease, spring, loop, noise, rand, TAU, PALETTE
function draw(ctx, t, w, h) {
  const s = Math.min(w / 200, h / 300);
  ctx.translate(w / 2, h);
  ctx.scale(s, s);
  // flicker: smooth noise, plus a quick shiver now and then
  const f = noise(t * 2.2, 0.5) - 0.5;
  const q = (noise(t * 9, 3.3) - 0.5) * 0.25;
  const sway = (noise(t * 0.8, 7.1) - 0.5) * 16 + f * 6;
  const fh = 66 * (1 + f * 0.25 + q);
  const glow = 0.85 + f * 0.3 + q;
  const top = -170, cw = 34, wy = top - 14;

  // soft halo behind everything
  let g = ctx.createRadialGradient(sway * 0.4, wy - fh * 0.45, 4, 0, wy - fh * 0.3, 120);
  g.addColorStop(0, 'rgba(255,214,120,' + 0.55 * glow + ')');
  g.addColorStop(0.35, 'rgba(255,170,70,' + 0.22 * glow + ')');
  g.addColorStop(1, 'rgba(255,150,60,0)');
  ctx.fillStyle = g;
  ctx.fillRect(-100, -300, 200, 300);

  // gold saucer
  ctx.fillStyle = '#C98A12';
  ctx.beginPath(); ctx.ellipse(0, -16, 70, 15, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = PALETTE.gold;
  ctx.beginPath(); ctx.ellipse(0, -21, 70, 14, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#FFE08A';
  ctx.beginPath(); ctx.ellipse(-6, -24, 52, 8, 0, 0, TAU); ctx.fill();
  // handle ring
  ctx.strokeStyle = '#C98A12'; ctx.lineWidth = 7;
  ctx.beginPath(); ctx.arc(74, -24, 11, -2.2, 2.2); ctx.stroke();

  // wax body
  g = ctx.createLinearGradient(-cw, 0, cw, 0);
  g.addColorStop(0, '#9E1C17');
  g.addColorStop(0.3, PALETTE.red);
  g.addColorStop(0.55, '#F05A4E');
  g.addColorStop(1, '#8E1813');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(-cw, top);
  ctx.lineTo(-cw, -26);
  ctx.ellipse(0, -26, cw, 8, 0, Math.PI, 0, true);
  ctx.lineTo(cw, top);
  ctx.fill();
  // warm light on the wax near the flame
  g = ctx.createLinearGradient(0, top - 4, 0, top + 70);
  g.addColorStop(0, 'rgba(255,200,120,' + 0.45 * glow + ')');
  g.addColorStop(1, 'rgba(255,200,120,0)');
  ctx.fillStyle = g;
  ctx.fillRect(-cw, top, cw * 2, 70);

  // drips (fixed spots, lengths breathe very slowly)
  const drips = [[-26, 34, 7], [-8, 18, 6], [12, 46, 7.5], [27, 24, 5.5]];
  for (const [dx, len, r] of drips) {
    const L = len + Math.sin(t * 0.3 + dx) * 2;
    g = ctx.createLinearGradient(dx - r, 0, dx + r, 0);
    g.addColorStop(0, '#C42A22');
    g.addColorStop(0.45, '#FF6B5E');
    g.addColorStop(1, '#B3221B');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(dx - r, top + 4);
    ctx.lineTo(dx - r * 0.8, top + L);
    ctx.arc(dx, top + L, r * 0.8 + 0.6, Math.PI, 0, true);
    ctx.lineTo(dx + r, top + 4);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.35)';
    ctx.beginPath(); ctx.ellipse(dx - r * 0.3, top + L - 1, r * 0.22, r * 0.4, 0, 0, TAU); ctx.fill();
  }
  // top rim and melted pool
  ctx.fillStyle = '#FF6A5C';
  ctx.beginPath(); ctx.ellipse(0, top, cw, 9, 0, 0, TAU); ctx.fill();
  g = ctx.createRadialGradient(0, top, 2, 0, top, cw);
  g.addColorStop(0, 'rgba(255,230,160,' + 0.9 * glow + ')');
  g.addColorStop(0.5, '#FF8A6E');
  g.addColorStop(1, '#E2463A');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.ellipse(0, top + 1, cw - 5, 6, 0, 0, TAU); ctx.fill();
  // shine stripe
  ctx.fillStyle = 'rgba(255,255,255,.28)';
  ctx.fillRect(-cw + 8, top + 14, 6, 120);

  // holly in front
  holly(ctx, -38, -16, -0.35);
  holly(ctx, 34, -14, 0.4);
  // wick
  ctx.strokeStyle = '#2B1A12'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(0, top); ctx.quadraticCurveTo(1, top - 8, 2 + sway * 0.08, wy + 2); ctx.stroke();

  // flame: outer, middle, core (teardrop with a swaying tip)
  ctx.globalCompositeOperation = 'lighter';
  flame(ctx, 2, wy + 6, 15, fh, sway, 'rgba(255,120,30,.55)', 'rgba(255,60,20,0)');
  flame(ctx, 2, wy + 4, 11, fh * 0.82, sway * 0.85, 'rgba(255,190,60,.9)', 'rgba(255,120,30,0)');
  flame(ctx, 2, wy + 2, 6, fh * 0.5, sway * 0.6, 'rgba(255,255,235,1)', 'rgba(255,240,170,.2)');
  ctx.globalCompositeOperation = 'source-over';
  // blue base by the wick
  g = ctx.createRadialGradient(2, wy + 2, 1, 2, wy + 2, 9);
  g.addColorStop(0, 'rgba(90,140,255,.75)');
  g.addColorStop(1, 'rgba(90,140,255,0)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.ellipse(2, wy + 1, 8, 6, 0, 0, TAU); ctx.fill();
}

function flame(ctx, x, y, r, len, sway, c0, c1) {
  const tx = x + sway, ty = y - len;
  const g = ctx.createRadialGradient(x, y - r * 0.6, 1, x + sway * 0.3, y - len * 0.35, len * 0.75);
  g.addColorStop(0, c0);
  g.addColorStop(0.6, c0);
  g.addColorStop(1, c1);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(tx, ty);
  ctx.bezierCurveTo(x + sway * 0.3 + r * 0.9, y - len * 0.55, x + r * 1.1, y - r * 0.6, x, y + r * 0.15);
  ctx.bezierCurveTo(x - r * 1.1, y - r * 0.6, x + sway * 0.3 - r * 0.9, y - len * 0.55, tx, ty);
  ctx.fill();
}

function holly(ctx, x, y, a) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(a);
  ctx.fillStyle = PALETTE.green;
  for (const d of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(d * 12, -12, d * 26, -2);
    ctx.quadraticCurveTo(d * 12, 8, 0, 0);
    ctx.fill();
  }
  ctx.fillStyle = PALETTE.bulbRed;
  for (const [bx, by] of [[-3, -3], [4, -4], [0, 3]]) {
    ctx.beginPath(); ctx.arc(bx, by, 4, 0, TAU); ctx.fill();
  }
  ctx.restore();
}
`;

/** The Code sub-tab's Example select. The first one is the starter draft. */
export const CODE_EXAMPLES: CodeExample[] = [
  { id: 'bauble', name: 'Bouncing bauble', code: CODE_STARTER, ...CODE_DEFAULT_SIZE },
  { id: 'snowball', name: 'Snowball', code: CODE_SNOWBALL, ...CODE_DEFAULT_SIZE },
  { id: 'snowstorm', name: 'Snowstorm', code: CODE_SNOWSTORM, ...CODE_DEFAULT_SIZE },
  { id: 'fireplace', name: 'Fireplace', code: CODE_FIREPLACE, w: 400, h: 340 },
  { id: 'candle', name: 'Candle', code: CODE_CANDLE, w: 200, h: 300 },
  ...CODE_EXAMPLES_A,
  ...CODE_EXAMPLES_B,
];

export interface TixyExample {
  id: string;
  name: string;
  expr: string;
  cols: number;
  rows: number;
  shape: TixyShape;
  colors: [string, string];
}

export const TIXY_EXAMPLES: TixyExample[] = [
  {
    id: 'snow',
    name: 'Falling snow',
    expr: '(t*(2+x%3) - y + 16 + x*x*7) % 16 < 1 ? .7 : 0',
    cols: 16,
    rows: 16,
    shape: 'flake',
    colors: ['#FFFFFF', '#FF5A5A'],
  },
  {
    id: 'tree',
    name: 'Blinking tree',
    expr: 'y<2 ? (abs(x-7.5)<1 ? sin(t*5) : 0) : y<13 ? (abs(x-7.5) < y/2 ? (sin(i*7+t*3)>.8 ? -1 : .5) : 0) : abs(x-7.5)<1 ? .5 : 0',
    cols: 16,
    rows: 16,
    shape: 'bulb',
    colors: ['#5AE08F', '#FF5A5A'],
  },
  {
    id: 'lights',
    name: 'Chasing lights',
    expr: 'abs(y - 5 - 2*sin(x/2.5)) < .6 ? ((x + floor(t*4)) % 3 ? .4 : -1) : 0',
    cols: 16,
    rows: 16,
    shape: 'dot',
    colors: ['#FFE27A', '#FF5A5A'],
  },
  {
    id: 'stars',
    name: 'Twinkling stars',
    expr: 'pow(abs(sin(i*i*.7 + t*2)), 40)',
    cols: 16,
    rows: 16,
    shape: 'star',
    colors: ['#FFE27A', '#FFFFFF'],
  },
  {
    id: 'candy',
    name: 'Candy stripes',
    expr: '(x + y + floor(t*3)) % 4 < 2 ? .95 : -.95',
    cols: 16,
    rows: 16,
    shape: 'square',
    colors: ['#FFFFFF', '#D7322A'],
  },
  {
    id: 'heart',
    name: 'Pulsing heart',
    expr: 'pow(pow((x-7.5)/6,2) + pow((8-y)/6,2) - 1, 3) - pow((x-7.5)/6,2) * pow((8-y)/6,3) < 0 ? .55 + .45*sin(t*5) : 0',
    cols: 16,
    rows: 16,
    shape: 'dot',
    colors: ['#FF5A5A', '#FFFFFF'],
  },
  {
    id: 'ring',
    name: 'Snowflake ring',
    expr: 'abs(hypot(x-7.5, y-7.5) - 5.5) < .8 ? (sin(t*3 - atan2(y-7.5, x-7.5)*3) > 0 ? 1 : .35) : 0',
    cols: 16,
    rows: 16,
    shape: 'flake',
    colors: ['#FFFFFF', '#6CB8F5'],
  },
  {
    id: 'snowstorm',
    name: 'Snowstorm',
    // Three depths of flakes blown right and down in gusts (g), on wavy wind lines; each flake drags a small
    // light-blue trail (negative values) up-wind of it.
    expr: 'let g=t*2+1.5*sin(t*.7),m=0;for(let s=1;s<4;s++)for(let o=0;o<3;o++){let u=x+o-g*s*1.4,v=y+o*.5-g*s*.7+sin(u*.3+t)*.6,a=floor(u/4),b=floor(v/3),h=abs(sin(a*12.9+b*78.2+s*7)*437.5)%1;if(h<.55&&abs(u-a*4-1-h*3.6)<.5&&abs(v-b*3-.8-h*2.5)<.5)m=o?m||-(.6-o*.15):.35+s*.22}return m',
    cols: 24,
    rows: 14,
    shape: 'flake',
    colors: ['#FFFFFF', '#B9DFFF'],
  },
  {
    id: 'bulbs',
    name: 'Colour bulbs',
    expr: "{size: .6 + .4*sin(t*3 + x + y), color: ['#FF5A5A','#FFE27A','#5AE08F'][(x + y) % 3], shape: 'bulb'}",
    cols: 12,
    rows: 8,
    shape: 'bulb',
    colors: ['#FFFFFF', '#FF5A5A'],
  },
  {
    id: 'aurora',
    name: 'Northern lights',
    expr: "let h=6.8+2.2*sin(x*.3+t*.9)+1.5*sin(x*.11-t*.6),d=h-y,k=d/6+.5*sin(x*.25-t*.6)-.1;if(d<-.5||d>6)return 0;return{size:max(0,1-max(d,0)/6.5)*(.7+.3*sin(x*1.7+t*2)),color:'hsl('+(140+round(pow(min(1,max(0,k)),2)*35)*5)+',85%,60%)'}",
    cols: 24,
    rows: 12,
    shape: 'dot',
    colors: ['#5AE08F', '#FF8FD0'],
  },
  {
    id: 'starfield',
    name: 'Starfield sparkle',
    expr: "let h=abs(sin(i*127.1+311.7)*43758.5453)%1;if(h<.7)return 0;let p=.5+.5*sin(t*(1+h*3)+h*60);return{size:.2+.8*p*p,shape:h>.88?'star':'dot',color:h>.94?'#FFE27A':h>.82?'#BFE3FF':'#FFFFFF'}",
    cols: 20,
    rows: 14,
    shape: 'star',
    colors: ['#FFFFFF', '#FFE27A'],
  },
  {
    id: 'dottree',
    name: 'Dot Christmas tree',
    expr: "let dx=abs(x-7),h=abs(sin(i*127.1+311.7)*43758.5453)%1;if(y==0)return dx<1?{size:.8+.2*sin(t*4),shape:'star',color:'#FFE27A'}:0;if(y>12)return y<15&&dx<1.2?{size:.9,shape:'square',color:'#A9692F'}:0;let r=(y-1)%4,half=.6+floor((y-1)/4)*1.4+r;if(dx>half)return 0;if(h>.8)return{size:sin(t*3+h*50)>0?1:.4,shape:'bulb',color:['#FF5A5A','#FFE27A','#6CB8F5','#FF8FD0'][floor(h*40)%4]};return{size:.7,color:r?'#22A45D':'#5AE08F'}",
    cols: 15,
    rows: 15,
    shape: 'dot',
    colors: ['#22A45D', '#FF5A5A'],
  },
  {
    id: 'heartbeat',
    name: 'Heartbeat rings',
    expr: 'let r=hypot(x-8,y-8),p=t%1.6,a=0,b=0,u=p*10,w=(p-.4)*10;if(u<9.5)a=max(0,1-abs(r-u)/1.2)*(1-u/10);if(w>0&&w<8)b=max(0,1-abs(r-w)/1.2)*(1-w/9)*.8;let c=p<.25?1-p*3:p>.4&&p<.6?.7-(p-.4)*3:0;if(r<1.5)return max(c,0)||.25;return a>=b?a:-b',
    cols: 17,
    rows: 17,
    shape: 'dot',
    colors: ['#FF5A5A', '#FFB3C7'],
  },
  {
    id: 'snowrain',
    name: 'Falling snow columns',
    expr: 'let a=abs(sin(x*127.1+311.7)*43758.5453)%1,s=2+a*4,n=4+floor(a*100%5),p=(t*s+a*40)%(16+n),d=p-y;return d<0||d>=n?0:d<1?1:-(1-d/n)*.9',
    cols: 20,
    rows: 16,
    shape: 'flake',
    colors: ['#FFFFFF', '#6CB8F5'],
  },
  {
    id: 'galaxy',
    name: 'Spiral galaxy',
    expr: "let dx=x-10,dy=y-10,r=hypot(dx,dy);if(r>10.3)return 0;let a=pow(.5+.5*cos(2*(atan2(dy,dx)+t*.6)-r*.75),2.5)*(1.1-r/10)+(r<2?.9-r*.3:0);return a<.12?0:{size:a,color:r<3?'#FFE27A':r<6.5?'#FFFFFF':'#8FC6FF'}",
    cols: 21,
    rows: 21,
    shape: 'dot',
    colors: ['#FFFFFF', '#6CB8F5'],
  },
  {
    id: 'plasma',
    name: 'Plasma',
    expr: "let v=sin(x*.7+t)*cos(y*.7-t)+.5*sin(hypot(x-8,y-8)*.5-t*1.5);return{size:.45+.55*min(1,abs(v)),color:'hsl('+(round((t*40+v*110+200)/15)%24+24)%24*15+',90%,60%)'}",
    cols: 16,
    rows: 16,
    shape: 'square',
    colors: ['#FF5A5A', '#3A86E8'],
  },
];

/** Swatches for the two tixy colours (style A palette). */
export const SWATCHES = [
  '#FFFFFF',
  '#FFE27A',
  '#FF5A5A',
  '#D7322A',
  '#5AE08F',
  '#22A45D',
  '#6CB8F5',
  '#3A86E8',
  '#17325C',
] as const;

/** Item box (stage px) for a tixy grid: square cells, long side 240..400 (16 x 16 gives 320 x 320). */
export function tixyBox(cols: number, rows: number): { w: number; h: number } {
  const long = Math.max(cols, rows);
  const side = Math.min(400, Math.max(240, long * 20));
  const cell = side / long;
  return { w: Math.round(cols * cell), h: Math.round(rows * cell) };
}

/** Item box for a pasted svg of aspect w:h: 360 wide, at most 600 tall. */
export function svgBox(w: number, h: number): { w: number; h: number } {
  const ratio = h / w;
  let bw = 360;
  let bh = bw * ratio;
  if (bh > 600) {
    bh = 600;
    bw = bh / ratio;
  }
  if (bw < 40) bw = 40;
  if (bh < 40) bh = 40;
  return { w: Math.round(bw), h: Math.round(bh) };
}
