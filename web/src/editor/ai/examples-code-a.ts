// More Code presets for the Gizmos tab (batch A). Each code string defines draw(ctx, t, w, h) for the sandbox worker.
import type { CodeExample } from './examples';

const CODE_FIREWORKS = `// A fireworks show: rockets climb with sparkly trails and burst into coloured sparks that fall and fade.
// Helpers: lerp, ease, spring, loop, noise, rand, TAU, PALETTE
const ROCKETS = 5, SPARKS = 34, RISE = 0.9, LIFE = 2.0;
const COLORS = [PALETTE.bulbRed, PALETTE.yellow, PALETTE.bulbGreen, '#C7A6FF', '#FF8AD8', '#FFB347'];
const R = rand(8);
const SH = []; // spark: angle, speed, shell group
for (let k = 0; k < SPARKS; k++) SH.push([(k / SPARKS) * TAU + R() * 0.15, k % 3 ? 0.8 + R() * 0.2 : 0.3 + R() * 0.35, k % 5 === 0]);
const PERIODS = [3.1, 3.7, 4.3, 3.4, 4.9];
const PHASES = [0.0, 0.45, 0.2, 0.7, 0.9];

function hash(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function draw(ctx, t, w, h) {
  const s = Math.min(w / 520, h / 340);
  ctx.scale(s, s);
  w /= s; h /= s;
  ctx.lineCap = 'round';
  for (let i = 0; i < ROCKETS; i++) {
    const per = PERIODS[i];
    const u = t / per + PHASES[i];
    const cyc = Math.floor(u);
    const c = (u - cyc) * per; // seconds into this rocket's cycle
    const hx = hash(cyc * 3.1 + i);
    const x0 = w * (0.12 + 0.76 * ((i + hx * 0.8) / (ROCKETS + 0.3) % 1));
    const by = h * (0.14 + 0.3 * hash(cyc * 1.7 + i * 5.3)); // burst height
    const col = COLORS[Math.floor(hash(cyc * 7.7 + i * 2.1) * COLORS.length)];
    const col2 = COLORS[Math.floor(hash(cyc * 4.3 + i * 9.9) * COLORS.length)];
    const sway = (hx - 0.5) * 36;
    const px = (k) => x0 + sway * k * k;
    const py = (k) => h - 6 - (h - 6 - by) * (1 - Math.pow(1 - k, 2.2));
    if (c < RISE) {
      // rocket and its fading trail of sparks
      const k = c / RISE;
      const x = px(k), y = py(k);
      for (let j = 0; j < 12; j++) {
        const kk = Math.max(0, k - j * 0.03);
        ctx.fillStyle = (j % 2 ? 'rgba(255,170,60,' : 'rgba(255,240,170,') + 0.85 * (1 - j / 12) + ')';
        ctx.beginPath();
        ctx.arc(px(kk) + Math.sin(t * 40 + j * 3 + i) * 2, py(kk) + j * 0.6, 4.2 * (1 - j / 14), 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(x, y, 4.5, 0, TAU);
      ctx.fill();
    } else if (c < RISE + LIFE) {
      const p = (c - RISE) / LIFE;
      const bx = px(1);
      // flash at the moment of the burst
      if (p < 0.12) {
        const g = ctx.createRadialGradient(bx, by, 0, bx, by, 80);
        g.addColorStop(0, 'rgba(255,255,255,' + 0.95 * (1 - p / 0.12) + ')');
        g.addColorStop(1, 'rgba(255,230,150,0)');
        ctx.fillStyle = g;
        ctx.fillRect(bx - 80, by - 80, 160, 160);
      }
      const reach = 92 + 22 * hash(cyc + i);
      for (let k = 0; k < SPARKS; k++) {
        const [a, sp, alt] = SH[k];
        const color = alt ? col2 : col;
        const fade = Math.max(0, 1 - Math.pow(p, 1.6));
        // position at progress q: fast out, slow down, then gravity pulls the sparks down
        const at = (q) => {
          const e = 1 - Math.pow(1 - q, 3);
          return [bx + Math.cos(a) * sp * reach * e, by + Math.sin(a) * sp * reach * e + q * q * 70];
        };
        const [x, y] = at(p);
        const [x2, y2] = at(Math.max(0, p - 0.07));
        ctx.strokeStyle = color;
        ctx.globalAlpha = fade * 0.75;
        ctx.lineWidth = 3.4 * (1 - p * 0.6);
        ctx.beginPath();
        ctx.moveTo(x2, y2);
        ctx.lineTo(x, y);
        ctx.stroke();
        ctx.globalAlpha = fade * (0.75 + 0.25 * Math.sin(t * 30 + k * 5));
        ctx.fillStyle = alt ? '#FFFFFF' : color;
        ctx.beginPath();
        ctx.arc(x, y, 3.8 * (1 - p * 0.5), 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  }
}
`;

const CODE_AURORA = `// Aurora borealis: three soft curtains of green, teal and pink light that wave slowly across the sky.
// Helpers: lerp, ease, spring, loop, noise, rand, TAU, PALETTE
// Speed: a curtain is a row of tall rays, and hundreds of tall gradients are slow to paint. So one ray per curtain is
// painted once, kept as a fill pattern, and then stamped side by side on whole canvas pixels.
const STEP = 6, CELL = STEP * 2; // width of a ray, and the room it gets in the pattern
// per curtain: colour, base height (0..1), ray length (0..1), speed, brightness
const CURTAINS = [
  ['90,224,143', 0.62, 0.5, 0.22, 1],
  ['54,209,196', 0.5, 0.42, 0.3, 0.9],
  ['255,122,200', 0.7, 0.34, 0.18, 0.75],
];
let rays = null; // the pattern: one ray per curtain, side by side
let kx = 0, ky = 0; // canvas pixels per unit when it was painted

function draw(ctx, t, w, h) {
  if (kx !== ctx.canvas.width / w || ky !== ctx.canvas.height / h) paintRays(ctx, w, h);
  ctx.fillStyle = rays;
  for (let n = 0; n < CURTAINS.length; n++) {
    const [, base, len, sp, bright] = CURTAINS[n];
    const from = Math.ceil(n * CELL * kx), tall = Math.floor(h * len * 1.14 * ky); // where this ray is in the pattern
    for (let x = 0; x < w; x += STEP) {
      const wave = Math.sin(x * 0.011 + t * sp * 2 + n * 2.1) * h * 0.09 + Math.sin(x * 0.026 - t * sp * 3 + n) * h * 0.03;
      const a = noise(x * 0.011 + n * 5, t * sp, n * 3.3); // slow shimmer along the curtain
      const streaks = 0.55 + 0.45 * noise(x * 0.09, t * 0.5, n); // fine vertical streaks
      const k = Math.max(0, a * 2 - 0.4) * bright * streaks;
      if (k < 0.02) continue;
      ctx.globalAlpha = Math.min(1, k);
      // from here in canvas pixels; the rays overlap a little, which gives thin bright lines
      const left = Math.round(x * kx), right = Math.round((x + STEP) * kx) + Math.round(0.6 * kx);
      ctx.setTransform(1, 0, 0, 1, left - from, Math.round((h * (base - len) + wave) * ky));
      ctx.fillRect(from, 0, right - left, tall);
    }
  }
}

// Paints the rays in the top left corner, keeps them as a pattern and wipes the canvas.
function paintRays(ctx, w, h) {
  kx = ctx.canvas.width / w;
  ky = ctx.canvas.height / h;
  for (let n = 0; n < CURTAINS.length; n++) {
    const [rgb, , len] = CURTAINS[n];
    const L = h * len * 1.14;
    // bright lower edge, fading upwards
    const g = ctx.createLinearGradient(0, L, 0, 0);
    g.addColorStop(0, 'rgba(' + rgb + ',0)');
    g.addColorStop(0.12, 'rgba(' + rgb + ',1)');
    g.addColorStop(0.35, 'rgba(' + rgb + ',0.45)');
    g.addColorStop(1, 'rgba(' + rgb + ',0)');
    ctx.fillStyle = g;
    ctx.fillRect(n * CELL, 0, CELL, L);
  }
  rays = ctx.createPattern(ctx.canvas, 'no-repeat');
  ctx.clearRect(0, 0, w, h);
}
`;

const CODE_SLEIGH = `// Santa's sleigh: three reindeer pull the sleigh across a big moon, leaving a sparkle trail. Loops every 10 s.
// Helpers: lerp, ease, spring, loop, noise, rand, TAU, PALETTE
const PERIOD = 10, DEER = '#24356B', DEER_HI = '#4A63A8';
const R = rand(21);
const GLINTS = []; // sparkle trail: lateral offset, size, twinkle phase
for (let k = 0; k < 46; k++) GLINTS.push([(R() - 0.5) * 34, 2 + R() * 3.4, R() * TAU]);

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
}
function star(ctx, x, y, r) {
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.quadraticCurveTo(x, y, x, y + r);
  ctx.quadraticCurveTo(x, y, x - r, y);
  ctx.quadraticCurveTo(x, y, x, y - r);
  ctx.fill();
}

// where the sleigh is at time c (seconds into the loop): x, y, tilt
function path(c) {
  const k = c / PERIOD;
  const x = lerp(-430, 600, k);
  return [x, 128 - Math.sin(k * Math.PI) * 26 + Math.sin(k * TAU * 3) * 7, Math.cos(k * TAU * 3) * 0.05 - 0.04];
}

function deer(ctx, x, y, ph, nose) {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = DEER;
  ctx.fillStyle = DEER;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 4.5;
  // four galloping legs: thigh swings, shin follows
  for (let j = 0; j < 4; j++) {
    const a = Math.sin(ph + (j < 2 ? 0 : 1.6) + (j % 2) * 0.7);
    const hx = j < 2 ? -17 : 15;
    ctx.beginPath();
    ctx.moveTo(hx, 4);
    const kx = hx + 5 + a * 11, ky = 17 + Math.abs(a) * 2;
    ctx.lineTo(kx, ky);
    ctx.lineTo(kx - 6 - a * 5, ky + 14 - Math.max(0, a) * 4);
    ctx.stroke();
  }
  // body, neck, head
  ctx.beginPath();
  ctx.ellipse(0, 0, 25, 11, -0.05, 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(14, -6);
  ctx.lineTo(24, -26);
  ctx.lineTo(33, -22);
  ctx.lineTo(24, 4);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(34, -25, 10, 6, 0.45, 0, TAU);
  ctx.fill();
  ctx.beginPath(); // ear and tail
  ctx.ellipse(25, -32, 3, 7, -0.6, 0, TAU);
  ctx.ellipse(-26, -4, 4, 8, 0.9, 0, TAU);
  ctx.fill();
  // antlers
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(29, -30);
  ctx.lineTo(25, -46);
  ctx.lineTo(18, -54);
  ctx.moveTo(25, -46);
  ctx.lineTo(29, -57);
  ctx.moveTo(31, -30);
  ctx.lineTo(38, -44);
  ctx.lineTo(37, -54);
  ctx.stroke();
  // soft highlight along the back
  ctx.strokeStyle = DEER_HI;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(0, 0, 22, 9, -0.05, Math.PI * 1.15, Math.PI * 1.75);
  ctx.stroke();
  // harness
  ctx.fillStyle = PALETTE.gold;
  ctx.fillRect(10, -9, 4, 19);
  if (nose) {
    ctx.fillStyle = PALETTE.bulbRed;
    ctx.beginPath();
    ctx.arc(43, -24, 3.6, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

function sleigh(ctx, t) {
  // runners
  ctx.strokeStyle = PALETTE.gold;
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-50, 38);
  ctx.lineTo(48, 38);
  ctx.quadraticCurveTo(66, 38, 66, 22);
  ctx.moveTo(-34, 38);
  ctx.lineTo(-34, 22);
  ctx.moveTo(30, 38);
  ctx.lineTo(30, 22);
  ctx.stroke();
  // hull
  ctx.fillStyle = PALETTE.red;
  ctx.beginPath();
  ctx.moveTo(-52, -6);
  ctx.lineTo(60, -6);
  ctx.quadraticCurveTo(62, 24, 34, 28);
  ctx.lineTo(-40, 28);
  ctx.quadraticCurveTo(-52, 20, -52, -6);
  ctx.fill();
  ctx.fillStyle = PALETTE.gold;
  ctx.fillRect(-52, 2, 112, 4);
  // presents sack, Santa
  ctx.fillStyle = PALETTE.wood;
  ctx.beginPath();
  ctx.ellipse(-36, -12, 18, 16, -0.2, 0, TAU);
  ctx.fill();
  ctx.fillStyle = PALETTE.red; // body and hat
  ctx.beginPath();
  ctx.ellipse(8, -8, 17, 15, 0, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = '#FFD9B8';
  ctx.beginPath();
  ctx.arc(10, -29, 8, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF'; // beard
  ctx.beginPath();
  ctx.ellipse(13, -22, 8, 7, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = PALETTE.red; // hat with swinging bobble
  ctx.beginPath();
  ctx.moveTo(1, -34);
  ctx.quadraticCurveTo(10, -52, 24, -38 + Math.sin(t * 6) * 2);
  ctx.lineTo(19, -33);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  rr(ctx, 0, -36, 20, 5, 2.5);
  ctx.beginPath();
  ctx.arc(24, -37 + Math.sin(t * 6) * 2, 4, 0, TAU);
  ctx.fill();
  ctx.fillStyle = PALETTE.red; // front rail
  rr(ctx, 40, -14, 16, 8, 4);
}

function draw(ctx, t, w, h) {
  const s = Math.min(w / 560, h / 300);
  ctx.translate(w / 2 - 280 * s, h / 2 - 150 * s);
  ctx.scale(s, s);

  // the big moon, with a soft glow
  const mx = 330, my = 150, mr = 112;
  let g = ctx.createRadialGradient(mx, my, mr * 0.9, mx, my, mr * 1.6);
  g.addColorStop(0, 'rgba(255,240,170,.5)');
  g.addColorStop(1, 'rgba(255,240,170,0)');
  ctx.fillStyle = g;
  ctx.fillRect(mx - mr * 1.6, my - mr * 1.6, mr * 3.2, mr * 3.2);
  g = ctx.createRadialGradient(mx - 30, my - 34, 10, mx, my, mr);
  g.addColorStop(0, '#FFF6C9');
  g.addColorStop(1, PALETTE.moon);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(mx, my, mr, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(214,176,80,.35)';
  for (const [dx, dy, r] of [[-40, -30, 22], [30, 40, 28], [48, -48, 13], [-52, 42, 11], [-4, 8, 8]]) {
    ctx.beginPath();
    ctx.arc(mx + dx, my + dy, r, 0, TAU);
    ctx.fill();
  }

  const c = loop(t, PERIOD) * PERIOD;
  // sparkle trail: glints left behind where the sleigh has been
  for (let k = 0; k < GLINTS.length; k++) {
    const age = 0.05 + k * 0.045;
    if (c - age < 0) continue;
    const [x, y] = path(c - age);
    const [dy, sz, ph] = GLINTS[k];
    const fade = 1 - age / (GLINTS.length * 0.045 + 0.05);
    const tw = 0.6 + 0.4 * Math.sin(t * 9 + ph);
    ctx.fillStyle = k % 3 ? 'rgba(255,255,255,' + fade * tw + ')' : 'rgba(255,214,90,' + fade * tw + ')';
    star(ctx, x - 78 - k * 2.5, y + 20 + dy * (0.4 + k / 20), sz * (0.5 + fade));
  }

  // sleigh and reindeer fly together; they gallop in turn
  const [x, y, tilt] = path(c);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  ctx.scale(1.2, 1.2);
  const run = t * 11;
  ctx.strokeStyle = '#E6C26E'; // reins
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(56, -8);
  ctx.lineTo(136, -8);
  ctx.lineTo(190, -8);
  ctx.lineTo(250, -8);
  ctx.stroke();
  sleigh(ctx, t);
  deer(ctx, 120, 2 + Math.sin(run) * 3, run, false);
  deer(ctx, 184, -2 + Math.sin(run + 1) * 3, run + 1.2, false);
  deer(ctx, 248, -6 + Math.sin(run + 2) * 3, run + 2.4, true);
  ctx.restore();
}
`;

const CODE_SNOWGLOBE = `// A snow globe: every 8 s it gets shaken (wobbles), the snow swirls up and then settles slowly.
// Helpers: lerp, ease, spring, loop, noise, rand, TAU, PALETTE
const PERIOD = 8, SHAKE = 1.2, LIFT = 0.35;
const GX = 170, GY = 150, GR = 128; // globe centre and radius
const R = rand(5);
const FLAKES = []; // rest x, orbit radius, orbit speed, orbit phase, fall time, size
for (let k = 0; k < 90; k++) {
  const x = GX + (R() * 2 - 1) * 100;
  FLAKES.push([x, 0.15 + Math.sqrt(R()) * 0.8, (0.6 + R() * 1.4) * (R() < 0.5 ? -1 : 1), R() * TAU, 1.5 + R() * 4.2, 1.6 + R() * 2.4]);
}

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
}
function tri(ctx, x, y, w, h) {
  ctx.beginPath();
  ctx.moveTo(x, y - h);
  ctx.lineTo(x + w / 2, y);
  ctx.lineTo(x - w / 2, y);
  ctx.fill();
}
// ground height of the snow at x (a gentle mound)
function ground(x) {
  return 254 + (x - GX) * (x - GX) * 0.0016;
}

// the snow that is in the air while the globe is shaken (cycle time c)
function swirl(f, c) {
  const [, rad, sp, ph] = f;
  const a = ph + c * sp * 3;
  const r = rad * (GR - 18);
  return [GX + Math.cos(a) * r, GY - 10 + Math.sin(a * 0.8 + ph) * r * 0.85 + Math.sin(c * 7 + ph) * 6];
}

function house(ctx, t) {
  const glow = 0.8 + 0.2 * noise(t * 3, 2);
  ctx.fillStyle = '#8A5A2B'; // chimney
  ctx.fillRect(166, 206, 11, 22);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(165, 202, 13, 6);
  ctx.fillStyle = PALETTE.red; // walls
  rr(ctx, 106, 226, 76, 40, 3);
  ctx.fillStyle = '#8A5A2B'; // roof, with a snow cap
  ctx.beginPath();
  ctx.moveTo(98, 230);
  ctx.lineTo(144, 192);
  ctx.lineTo(190, 230);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.moveTo(120, 211);
  ctx.lineTo(144, 192);
  ctx.lineTo(168, 211);
  ctx.quadraticCurveTo(144, 202, 120, 211);
  ctx.fill();
  ctx.fillStyle = PALETTE.yellow; // lit window and door
  ctx.globalAlpha = glow;
  ctx.fillRect(152, 238, 20, 16);
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#6B3A1A';
  rr(ctx, 120, 238, 18, 28, 3);
  ctx.fillStyle = '#8A5A2B';
  ctx.fillRect(161, 238, 2, 16);
  ctx.fillRect(152, 245, 20, 2);
}
function tree(ctx, x, y) {
  ctx.fillStyle = '#6B3A1A';
  ctx.fillRect(x - 4, y - 8, 8, 12);
  ctx.fillStyle = PALETTE.pine;
  tri(ctx, x, y - 6, 52, 30);
  tri(ctx, x, y - 26, 42, 28);
  tri(ctx, x, y - 44, 30, 26);
  ctx.fillStyle = '#FFFFFF'; // snow on the branches
  tri(ctx, x, y - 70, 12, 0.01);
  ctx.beginPath();
  ctx.moveTo(x - 15, y - 40);
  ctx.lineTo(x, y - 69);
  ctx.lineTo(x + 15, y - 40);
  ctx.quadraticCurveTo(x, y - 52, x - 15, y - 40);
  ctx.moveTo(x - 4, y - 28);
  ctx.quadraticCurveTo(x + 6, y - 40, x + 14, y - 26);
  ctx.fill();
  ctx.fillStyle = PALETTE.gold; // little star
  ctx.beginPath();
  ctx.arc(x, y - 71, 4, 0, TAU);
  ctx.fill();
}

function draw(ctx, t, w, h) {
  const s = Math.min(w / 340, h / 400);
  ctx.translate(w / 2 - 170 * s, h - 400 * s);
  ctx.scale(s, s);

  const c = loop(t, PERIOD) * PERIOD;
  // the whole globe wobbles around the middle of its base while it is shaken
  const sh = c < SHAKE ? Math.sin(c * 30) * 0.07 * Math.sin((c / SHAKE) * Math.PI) : 0;
  ctx.translate(170, 380);
  ctx.rotate(sh);
  ctx.translate(-170, -380);

  // wooden base: a trapezoid with a bevel, a gold plaque and a gold collar
  ctx.fillStyle = 'rgba(0,0,0,.18)';
  ctx.beginPath();
  ctx.ellipse(170, 388, 118, 9, 0, 0, TAU);
  ctx.fill();
  let g = ctx.createLinearGradient(0, 276, 0, 386);
  g.addColorStop(0, '#A8703A');
  g.addColorStop(1, '#6E4420');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(86, 276);
  ctx.lineTo(254, 276);
  ctx.lineTo(292, 378);
  ctx.quadraticCurveTo(292, 386, 284, 386);
  ctx.lineTo(56, 386);
  ctx.quadraticCurveTo(48, 386, 48, 378);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255,220,160,.28)';
  ctx.beginPath();
  ctx.moveTo(86, 276);
  ctx.lineTo(254, 276);
  ctx.lineTo(262, 298);
  ctx.lineTo(78, 298);
  ctx.fill();
  ctx.fillStyle = PALETTE.gold;
  rr(ctx, 124, 326, 92, 30, 6);
  ctx.fillStyle = PALETTE.red; // holly berries on the plaque
  for (let k = 0; k < 3; k++) {
    ctx.beginPath();
    ctx.arc(150 + k * 20, 345, 4.5, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = PALETTE.green;
  ctx.beginPath();
  ctx.ellipse(160, 336, 12, 5, -0.4, 0, TAU);
  ctx.ellipse(180, 336, 12, 5, 0.4, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#E8A81A'; // collar
  ctx.beginPath();
  ctx.ellipse(170, 276, 86, 14, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = PALETTE.gold;
  ctx.beginPath();
  ctx.ellipse(170, 272, 86, 12, 0, 0, TAU);
  ctx.fill();

  // inside the globe
  ctx.save();
  ctx.beginPath();
  ctx.arc(GX, GY, GR, 0, TAU);
  ctx.clip();
  g = ctx.createLinearGradient(0, GY - GR, 0, GY + GR);
  g.addColorStop(0, '#3F7DD8');
  g.addColorStop(1, '#9CD6FF');
  ctx.fillStyle = g;
  ctx.fillRect(GX - GR, GY - GR, GR * 2, GR * 2);
  ctx.save();
  ctx.translate(0, -14);
  house(ctx, t);
  tree(ctx, 228, 258);
  tree(ctx, 70, 266);
  ctx.restore();
  ctx.fillStyle = '#FFFFFF'; // snowy hill in front of the house and trees
  ctx.beginPath();
  ctx.moveTo(GX - GR, 300);
  for (let x = GX - GR; x <= GX + GR; x += 20) ctx.lineTo(x, ground(x));
  ctx.lineTo(GX + GR, 300);
  ctx.fill();
  ctx.fillStyle = '#D7EBFA';
  ctx.beginPath();
  ctx.ellipse(GX, 300, 130, 26, 0, 0, TAU);
  ctx.fill();

  // the snow: resting on the hill, lifted by the shake, swirling, then falling back one by one
  ctx.fillStyle = '#FFFFFF';
  const ease2 = ease(Math.min(1, c / LIFT));
  for (const f of FLAKES) {
    const rx = f[0], fall = f[4], sz = f[5];
    const ry = ground(rx) + 1 - (f[3] % 1) * 5;
    let x = rx, y = ry;
    if (c < SHAKE) {
      const [sx, sy] = swirl(f, c);
      x = lerp(rx, sx, ease2);
      y = lerp(ry, sy, ease2);
    } else if (c < SHAKE + fall) {
      const [sx, sy] = swirl(f, SHAKE);
      const k = (c - SHAKE) / fall; // 0..1 while it falls
      x = sx + Math.sin((c - SHAKE) * 2 + f[3]) * 9 * (1 - k) + (rx - sx) * k * k;
      y = lerp(sy, ry, k * (0.35 + 0.65 * k));
    }
    ctx.beginPath();
    ctx.arc(x, y, sz, 0, TAU);
    ctx.fill();
  }
  ctx.restore();

  // glass: rim light, shine and a faint edge
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(255,255,255,.55)';
  ctx.beginPath();
  ctx.arc(GX, GY, GR, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,.7)';
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(GX, GY, GR - 14, Math.PI * 1.08, Math.PI * 1.38);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,.7)';
  ctx.beginPath();
  ctx.arc(GX - GR * 0.62, GY - GR * 0.28, 5, 0, TAU);
  ctx.fill();
  g = ctx.createRadialGradient(GX + 40, GY + 60, GR * 0.5, GX, GY, GR);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(1, 'rgba(255,255,255,.22)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(GX, GY, GR, 0, TAU);
  ctx.fill();
}
`;

const CODE_COCOA = `// A red mug of cocoa: marshmallows bob, little bubbles pop and curly steam rises.
// Helpers: lerp, ease, spring, loop, noise, rand, TAU, PALETTE
const CX = 140, TOP = 132, RX = 84, RY = 20; // cocoa surface
const R = rand(14);
const BUBBLES = []; // x offset, y offset (in the ellipse), period, phase, size
for (let k = 0; k < 9; k++) BUBBLES.push([(R() * 2 - 1) * 0.8, (R() * 2 - 1) * 0.6, 1.1 + R() * 1.2, R() * 3, 4 + R() * 4]);
const MALLOWS = [[-48, 0, 0], [6, -5, 2.1], [50, 4, 4.2]]; // x, y offset, bob phase
const WISPS = [[-34, 0, 1.0], [6, 2.2, 1.3], [44, 4.4, 0.9]]; // x, phase, amplitude

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
}

function draw(ctx, t, w, h) {
  const s = Math.min(w / 300, h / 320);
  ctx.translate(w / 2 - 150 * s, h - 320 * s);
  ctx.scale(s, s);

  // shadow on the table and the handle (behind the mug)
  ctx.fillStyle = 'rgba(0,0,0,.18)';
  ctx.beginPath();
  ctx.ellipse(CX, 296, 104, 12, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = '#B8231C';
  ctx.lineWidth = 17;
  ctx.beginPath();
  ctx.ellipse(232, 192, 38, 40, 0, -Math.PI / 2, Math.PI / 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,.28)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(232, 192, 38, 44, 0, -1.2, 0.2);
  ctx.stroke();

  // mug body
  let g = ctx.createLinearGradient(CX - 84, 0, CX + 84, 0);
  g.addColorStop(0, '#E8453C');
  g.addColorStop(0.7, PALETTE.red);
  g.addColorStop(1, '#A81F19');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(CX - RX, TOP);
  ctx.lineTo(CX - RX + 2, 262);
  ctx.quadraticCurveTo(CX - RX + 4, 292, CX - 50, 292);
  ctx.lineTo(CX + 50, 292);
  ctx.quadraticCurveTo(CX + RX - 4, 292, CX + RX - 2, 262);
  ctx.lineTo(CX + RX, TOP);
  ctx.fill();
  // white band with little hearts-and-dots pattern
  ctx.save();
  ctx.clip();
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(CX - RX, 200, RX * 2, 34);
  ctx.fillStyle = PALETTE.red;
  for (let k = 0; k < 8; k++) {
    ctx.beginPath();
    ctx.arc(CX - 70 + k * 20, 217, 5, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = PALETTE.green;
  for (let k = 0; k < 7; k++) {
    ctx.beginPath();
    ctx.moveTo(CX - 60 + k * 20, 217 - 5);
    ctx.lineTo(CX - 55 + k * 20, 217);
    ctx.lineTo(CX - 60 + k * 20, 217 + 5);
    ctx.lineTo(CX - 65 + k * 20, 217);
    ctx.fill();
  }
  ctx.restore();
  ctx.fillStyle = 'rgba(255,255,255,.3)'; // glossy highlight
  rr(ctx, CX - 70, 150, 8, 100, 4);

  // rim and the cocoa inside
  ctx.fillStyle = '#B8231C';
  ctx.beginPath();
  ctx.ellipse(CX, TOP, RX, RY, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#7A4526';
  ctx.beginPath();
  ctx.ellipse(CX, TOP + 1, RX - 7, RY - 4, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#9A5B33'; // creamy swirl
  ctx.beginPath();
  ctx.ellipse(CX - 10, TOP + 3, RX - 40, RY - 9, 0, 0, TAU);
  ctx.fill();

  // bubbles grow, then pop with a quick ring
  for (const [bx, by, per, ph, sz] of BUBBLES) {
    const k = loop(t / per + ph, 1);
    const x = CX + bx * (RX - 14), y = TOP + 2 + by * (RY - 8);
    if (k < 0.8) {
      const r = sz * (0.3 + 0.7 * ease(k / 0.8));
      ctx.fillStyle = 'rgba(255,225,190,.35)';
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * 0.8, 0, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,240,220,.8)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(x - r * 0.45, y - r * 0.45, r * 0.4, r * 0.3);
    } else {
      const p = (k - 0.8) / 0.2; // pop
      ctx.strokeStyle = 'rgba(255,240,220,' + (1 - p) + ')';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(x, y, sz * (1 + p * 0.9), sz * 0.8 * (1 + p * 0.9), 0, 0, TAU);
      ctx.stroke();
    }
  }

  // marshmallows bobbing, each a little tilted
  for (const [mx, my, ph] of MALLOWS) {
    const bob = Math.sin(t * 2.2 + ph) * 3.5;
    ctx.save();
    ctx.translate(CX + mx, TOP + my + bob);
    ctx.rotate(Math.sin(t * 1.5 + ph * 2) * 0.12);
    ctx.scale(0.85, 0.85);
    ctx.fillStyle = 'rgba(70,30,10,.35)'; // sits in the cocoa
    ctx.beginPath();
    ctx.ellipse(0, 9, 19, 6, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#FFF6EA';
    rr(ctx, -16, -16, 32, 26, 8);
    ctx.fillStyle = '#F3DFC8';
    rr(ctx, -16, 2, 32, 8, 5);
    ctx.fillStyle = '#FFFFFF';
    rr(ctx, -11, -12, 9, 5, 2.5);
    ctx.restore();
  }

  // curly steam: wavy ribbons that rise and fade (one gradient for all)
  g = ctx.createLinearGradient(0, TOP - 14, 0, TOP - 112);
  g.addColorStop(0, 'rgba(255,255,255,.65)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.strokeStyle = g;
  ctx.lineCap = 'round';
  ctx.lineWidth = 7;
  for (const [wx, ph, amp] of WISPS) {
    ctx.beginPath();
    for (let j = 0; j <= 22; j++) {
      const k = j / 22;
      const x = CX + wx + Math.sin(k * 7 - t * 2.2 + ph) * (6 + k * 16) * amp + Math.sin(k * 3 + t * 0.9 + ph * 2) * 6;
      const y = TOP - 14 - k * 98;
      j ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.stroke();
  }
}
`;

const CODE_STRINGLIGHTS = `// Twinkling string lights: a drooping wire with coloured bulbs and a chasing glow that runs along it.
// Helpers: lerp, ease, spring, loop, noise, rand, TAU, PALETTE
const SWAGS = 3, PER = 6; // sagging arcs, bulbs per arc
const COLORS = [PALETTE.bulbRed, PALETTE.bulbYellow, PALETTE.bulbGreen, '#6CC4FF', '#FF8AD8'];
const SPEED = 0.7; // chase speed, cycles per second

function wire(x, w) {
  const u = (x / w) * SWAGS;
  const f = u - Math.floor(u);
  const k = Math.min(SWAGS - 1, Math.floor(u));
  return 26 + 4 * f * (1 - f) * 40 + (k === 1 ? 6 : 0);
}

function draw(ctx, t, w, h) {
  const s = Math.min(w / 560, h / 200);
  ctx.translate(w / 2 - 280 * s, 0);
  ctx.scale(s, s);
  const W = 560;

  // the wire
  ctx.strokeStyle = '#0F5A33';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let x = 0; x <= W; x += 8) {
    const y = wire(x, W);
    x ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  }
  ctx.stroke();

  const N = SWAGS * PER;
  // glows first, so every bulb sits on top of all of them
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < N; i++) {
    const x = (i + 0.5) * (W / N);
    const lv = Math.pow(0.5 + 0.5 * Math.cos(TAU * (i / 6 - t * SPEED)), 3);
    if (lv < 0.05) continue;
    const sw = Math.sin(t * 1.6 + i * 0.9) * 0.07;
    const bx = x + Math.sin(sw) * 22, by = wire(x, W) + 26;
    const g = ctx.createRadialGradient(bx, by, 2, bx, by, 38);
    g.addColorStop(0, 'rgba(255,255,255,' + 0.55 * lv + ')');
    g.addColorStop(0.25, COLORS[i % COLORS.length] + 'AA');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.globalAlpha = 0.9 * lv;
    ctx.fillStyle = g;
    ctx.fillRect(bx - 38, by - 38, 76, 76);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';

  for (let i = 0; i < N; i++) {
    const x = (i + 0.5) * (W / N);
    const lv = Math.pow(0.5 + 0.5 * Math.cos(TAU * (i / 6 - t * SPEED)), 3);
    const y = wire(x, W);
    const col = COLORS[i % COLORS.length];
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.sin(t * 1.6 + i * 0.9) * 0.07);
    // socket
    ctx.fillStyle = '#C99A1E';
    ctx.beginPath();
    ctx.roundRect(-4.5, 0, 9, 9, 2);
    ctx.fill();
    // bulb: a teardrop that is dim when "off" and bright when the light passes
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(-5, 8);
    ctx.quadraticCurveTo(-15, 22, -9, 32);
    ctx.quadraticCurveTo(0, 42, 9, 32);
    ctx.quadraticCurveTo(15, 22, 5, 8);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(20,40,90,' + (0.42 * (1 - lv)) + ')';
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,' + (0.35 + 0.55 * lv) + ')';
    ctx.beginPath();
    ctx.ellipse(-4, 21, 2.6, 5.5, 0.25, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
}
`;

const CODE_SHOOTINGSTARS = `// Shooting stars: now and then one streaks across with a fading tail, between a few twinkling little stars.
// Helpers: lerp, ease, spring, loop, noise, rand, TAU, PALETTE
const STREAKS = 3, DUR = 1.1;
const PERIODS = [4.3, 5.9, 7.1], PHASES = [0.15, 0.55, 0.8];
const R = rand(31);
const STARS = []; // x, y (0..1), size, twinkle speed, phase, colour
for (let k = 0; k < 26; k++) STARS.push([R(), R(), 2.2 + R() * 3.2, 1.2 + R() * 2.2, R() * TAU, ['#FFFFFF', PALETTE.yellow, '#FFF4C2', PALETTE.snowBlue][k % 4]]);

function hash(n) {
  const s = Math.sin(n * 91.7 + 17.3) * 43758.5453;
  return s - Math.floor(s);
}
function star4(ctx, x, y, r, thin) {
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x + r * thin, y - r * thin, x + r, y);
  ctx.quadraticCurveTo(x + r * thin, y + r * thin, x, y + r);
  ctx.quadraticCurveTo(x - r * thin, y + r * thin, x - r, y);
  ctx.quadraticCurveTo(x - r * thin, y - r * thin, x, y - r);
  ctx.fill();
}

function draw(ctx, t, w, h) {
  // twinkling stars: four-pointed, they grow and shrink
  for (const [sx, sy, sz, sp, ph, col] of STARS) {
    const k = 0.5 + 0.5 * Math.sin(t * sp + ph);
    ctx.fillStyle = col;
    ctx.globalAlpha = 0.45 + 0.55 * k;
    star4(ctx, sx * w, sy * h, sz * (0.5 + k * 0.9) * 1.6, 0.22);
  }
  ctx.globalAlpha = 1;

  for (let i = 0; i < STREAKS; i++) {
    const u = t / PERIODS[i] + PHASES[i];
    const cyc = Math.floor(u);
    const c = (u - cyc) * PERIODS[i];
    if (c > DUR) continue; // resting
    const k = c / DUR;
    // each flight has its own start, direction (left or right), slope and length
    const dir = hash(cyc * 2.3 + i) < 0.5 ? 1 : -1;
    const ang = 0.3 + hash(cyc * 5.1 + i * 3) * 0.35; // slope below horizontal
    const len = w * (0.4 + 0.25 * hash(cyc * 1.9 + i));
    const sx0 = 0.04 + 0.4 * hash(cyc * 7.7 + i * 4);
    const x0 = w * (dir > 0 ? sx0 : 1 - sx0);
    const y0 = h * (0.04 + 0.35 * hash(cyc * 3.3 + i * 8));
    const dx = Math.cos(ang) * dir, dy = Math.sin(ang);
    const head = (1 - Math.pow(1 - k, 1.6)) * len; // quick start, eases out
    const x = x0 + dx * head, y = y0 + dy * head;
    const tail = Math.min(head, 150);
    const life = Math.min(1, k * 6) * Math.min(1, (1 - k) * 3);
    // tail: a gradient streak, wide at the star and fading to nothing
    const g = ctx.createLinearGradient(x, y, x - dx * tail, y - dy * tail);
    g.addColorStop(0, 'rgba(255,255,255,' + 0.95 * life + ')');
    g.addColorStop(0.35, 'rgba(255,226,122,' + 0.55 * life + ')');
    g.addColorStop(1, 'rgba(255,226,122,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x - dy * 5, y + dx * 5);
    ctx.lineTo(x - dx * tail, y - dy * tail);
    ctx.lineTo(x + dy * 5, y - dx * 5);
    ctx.fill();
    // glints dropped along the tail
    for (let j = 1; j < 6; j++) {
      const d = tail * (j / 6) * (0.6 + 0.8 * hash(j * 3.1 + i));
      const tw = 0.5 + 0.5 * Math.sin(t * 30 + j * 2);
      const side = j % 2 ? 6 : -6;
      ctx.fillStyle = 'rgba(255,240,190,' + life * tw * (1 - j / 6) + ')';
      ctx.beginPath();
      ctx.arc(x - dx * d + dy * side, y - dy * d - dx * side, 2.4, 0, TAU);
      ctx.fill();
    }
    // the star itself: a glow and a bright four-pointed head
    ctx.fillStyle = 'rgba(255,226,122,' + 0.35 * life + ')';
    ctx.beginPath();
    ctx.arc(x, y, 14, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,' + life + ')';
    star4(ctx, x, y, 14, 0.3);
  }
}
`;

const CODE_GIFTBOX = `// A wrapped gift that wiggles, pops its lid and bursts confetti and stars, then closes again. Loops every 6 s.
// Helpers: lerp, ease, spring, loop, noise, rand, TAU, PALETTE
const PERIOD = 6, WIGGLE = 1.0, POP = 2.2, LIFE = 2.6;
const COLS = [PALETTE.bulbRed, PALETTE.yellow, PALETTE.bulbGreen, '#6CC4FF', '#FF8AD8', '#FFFFFF'];
const R = rand(17);
const BITS = []; // confetti: angle, speed, spin, size, colour, is a star
for (let k = 0; k < 64; k++) BITS.push([-Math.PI / 2 + (R() - 0.5) * 2.3, 150 + R() * 230, (R() - 0.5) * 16, 4 + R() * 5, COLS[k % COLS.length], k % 6 === 0]);

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
}
function star5(ctx, r) {
  ctx.beginPath();
  for (let j = 0; j < 10; j++) {
    const a = -Math.PI / 2 + (j * Math.PI) / 5, d = j % 2 ? r * 0.45 : r;
    j ? ctx.lineTo(Math.cos(a) * d, Math.sin(a) * d) : ctx.moveTo(Math.cos(a) * d, Math.sin(a) * d);
  }
  ctx.fill();
}
function bow(ctx, y) {
  ctx.translate(150, 0);
  ctx.fillStyle = '#E8A81A';
  for (const sd of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(sd * 22, y - 12, 22, 13, sd * -0.5, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = PALETTE.yellow;
  for (const sd of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(sd * 21, y - 13, 18, 9, sd * -0.5, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = '#E8A81A';
  rr(ctx, -8, y - 18, 16, 16, 5);
}

function draw(ctx, t, w, h) {
  const s = Math.min(w / 300, h / 340);
  ctx.translate(w / 2 - 150 * s, h - 340 * s);
  ctx.scale(s, s);
  const c = loop(t, PERIOD) * PERIOD;

  // timeline of the lid: waits, pops up, hangs and tilts, drops back with a bounce
  let lift = 0, tilt = 0;
  if (c >= POP && c < POP + 0.45) lift = 1 - Math.pow(1 - (c - POP) / 0.45, 3);
  else if (c >= POP + 0.45 && c < POP + 1.5) lift = 1;
  else if (c >= POP + 1.5 && c < POP + 2.0) lift = 1 - ease((c - POP - 1.5) / 0.5);
  if (lift > 0 && c < POP + 1.5) tilt = Math.sin((c - POP) * 5) * 0.18 * lift;
  const bounce = c >= POP + 2.0 && c < POP + 2.5 ? Math.sin((c - POP - 2.0) * 14) * 0.06 * (1 - (c - POP - 2.0) / 0.5) : 0;

  // body motion: wiggle before the pop (growing), a squash when the lid lands
  let rot = 0, sq = 0;
  if (c > WIGGLE && c < POP) {
    const k = (c - WIGGLE) / (POP - WIGGLE);
    rot = Math.sin(c * 26) * 0.09 * Math.sin(k * Math.PI * 0.5 + 0.3);
    sq = -0.04 * k;
  } else if (c >= POP && c < POP + 0.35) sq = 0.1 * Math.sin(((c - POP) / 0.35) * Math.PI);
  sq += bounce;
  const idle = c < WIGGLE ? Math.sin(c * 5) * 0.012 : 0;

  // shadow
  ctx.fillStyle = 'rgba(0,0,0,.18)';
  ctx.beginPath();
  ctx.ellipse(150, 316, 96 + lift * 4, 11, 0, 0, TAU);
  ctx.fill();

  ctx.save();
  ctx.translate(150, 312);
  ctx.rotate(rot + idle);
  ctx.scale(1 + sq * 0.6, 1 - sq);
  ctx.translate(-150, -312);

  // inside glow while the box is open
  if (lift > 0) {
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(150, 190, 4, 150, 190, 130);
    g.addColorStop(0, 'rgba(255,230,140,' + 0.75 * Math.min(1, lift * 1.4) + ')');
    g.addColorStop(1, 'rgba(255,230,140,0)');
    ctx.fillStyle = g;
    ctx.fillRect(10, 60, 280, 260);
    ctx.globalCompositeOperation = 'source-over';
  }

  // box: body, ribbon and shadowed side, open mouth
  ctx.fillStyle = PALETTE.red;
  rr(ctx, 64, 186, 172, 126, 8);
  ctx.fillStyle = 'rgba(0,0,0,.14)';
  ctx.fillRect(196, 186, 40, 126);
  ctx.fillStyle = 'rgba(255,255,255,.2)';
  ctx.fillRect(72, 196, 8, 108);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(135, 186, 30, 126);
  ctx.fillStyle = '#DCEBF7';
  ctx.fillRect(135, 186, 6, 126);
  if (lift > 0) {
    ctx.fillStyle = '#7A1D18';
    rr(ctx, 64, 180, 172, 14, 5);
    ctx.fillStyle = '#FFE9A0';
    ctx.globalAlpha = 0.5 * lift;
    rr(ctx, 72, 184, 156, 7, 3);
    ctx.globalAlpha = 1;
  }

  // the lid with the bow, lifted up
  ctx.save();
  ctx.translate(150, 186 - lift * 96);
  ctx.rotate(tilt);
  ctx.translate(-150, -186);
  ctx.fillStyle = '#B8231C';
  rr(ctx, 54, 160, 192, 34, 8);
  ctx.fillStyle = 'rgba(255,255,255,.2)';
  ctx.fillRect(62, 166, 176, 5);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(135, 160, 30, 34);
  ctx.fillStyle = '#DCEBF7';
  ctx.fillRect(135, 160, 6, 34);
  ctx.save();
  bow(ctx, 160);
  ctx.restore();
  ctx.restore();
  ctx.restore();

  // confetti and stars burst out of the opening, spin and flutter down, then fade
  const e = c - POP;
  if (e > 0 && e < LIFE) {
    const fade = Math.min(1, (LIFE - e) / 0.6);
    for (const [a, sp, spin, sz, col, isStar] of BITS) {
      const drag = 1 - Math.exp(-e * 2.6);
      const x = 150 + Math.cos(a) * sp * drag * 0.85 + Math.sin(e * 3 + sp) * 8 * e;
      const y = 180 + Math.sin(a) * sp * drag + e * e * 38 - e * 6;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(e * spin);
      ctx.globalAlpha = fade;
      ctx.fillStyle = isStar ? PALETTE.gold : col;
      if (isStar) {
        ctx.scale(0.8 + 0.3 * Math.sin(e * 12 + sp), 0.8 + 0.3 * Math.sin(e * 12 + sp));
        star5(ctx, sz * 1.9);
      } else ctx.fillRect(-sz / 2, -sz / 4, sz, sz / 2 + 1);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }
}
`;

export const CODE_EXAMPLES_A: CodeExample[] = [
  { id: 'fireworks', name: 'Fireworks show', code: CODE_FIREWORKS, w: 520, h: 340 },
  { id: 'aurora', name: 'Aurora borealis', code: CODE_AURORA, w: 560, h: 300 },
  { id: 'sleigh', name: "Santa's sleigh", code: CODE_SLEIGH, w: 560, h: 300 },
  { id: 'snowglobe', name: 'Snow globe', code: CODE_SNOWGLOBE, w: 340, h: 400 },
  { id: 'cocoa', name: 'Bubbling cocoa mug', code: CODE_COCOA, w: 300, h: 320 },
  { id: 'stringlights', name: 'Twinkling string lights', code: CODE_STRINGLIGHTS, w: 560, h: 200 },
  { id: 'shootingstars', name: 'Shooting stars', code: CODE_SHOOTINGSTARS, w: 560, h: 300 },
  { id: 'giftbox', name: 'Spinning gift box', code: CODE_GIFTBOX, w: 300, h: 340 },
];
