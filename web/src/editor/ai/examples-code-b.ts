// More Code presets (canvas animations) for the Gizmos > Code "Example" select.
import type { CodeExample } from './examples';

const CODE_CONVEYOR = `// The elf workshop: gifts ride a conveyor belt into the packing crate, an elf peeks out over the edge.
// Helpers: lerp, ease, spring, loop, noise, rand, TAU, PALETTE
const PERIOD = 6, SLOT = 100, N = 6, L = SLOT * N; // belt loop length = 600 design px
const SPEED = L / PERIOD;
const ROLLER_R = L / (TAU * 8); // one belt loop = exactly 8 roller turns, so the roller spin loops too
const GIFTS = [ // width, height, box colour, ribbon colour
  [58, 44, '#D7322A', '#FFE27A'],
  [44, 58, '#22A45D', '#FFFFFF'],
  [66, 36, '#FFC531', '#D7322A'],
  [48, 48, '#8F6BE8', '#FF9EC4'],
  [38, 38, '#FF8FB8', '#FFFFFF'],
  [54, 62, '#2D8CE0', '#FFE27A'],
];
const R = rand(5);
const JIT = GIFTS.map(() => (R() - 0.5) * 26);

function gift(ctx, g, x, y) {
  const [gw, gh, box, rib] = g;
  const x0 = x - gw / 2, y0 = y - gh;
  ctx.fillStyle = box;
  ctx.fillRect(x0, y0, gw, gh);
  ctx.fillStyle = 'rgba(255,255,255,.22)'; // lid highlight
  ctx.fillRect(x0, y0, gw, gh * 0.22);
  ctx.fillStyle = 'rgba(0,0,0,.14)'; // shaded side
  ctx.fillRect(x0 + gw * 0.82, y0, gw * 0.18, gh);
  ctx.fillStyle = rib; // ribbon cross
  ctx.fillRect(x - 4, y0, 8, gh);
  ctx.fillRect(x0, y0 + gh * 0.4, gw, 7);
  ctx.strokeStyle = rib; ctx.lineWidth = 4.5; ctx.lineCap = 'round'; // bow
  ctx.beginPath();
  ctx.ellipse(x - 8, y0 - 5, 8, 5.5, -0.5, 0, TAU);
  ctx.ellipse(x + 8, y0 - 5, 8, 5.5, 0.5, 0, TAU);
  ctx.stroke();
  ctx.fillStyle = rib;
  ctx.beginPath(); ctx.arc(x, y0 - 2, 3.5, 0, TAU); ctx.fill();
}

function roller(ctx, x, y, r, a) {
  ctx.fillStyle = '#7C8A99';
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#4C5967'; ctx.lineWidth = 2.5;
  for (let k = 0; k < 4; k++) {
    const q = a + k * TAU / 4;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(q) * (r - 2), y + Math.sin(q) * (r - 2)); ctx.stroke();
  }
  ctx.fillStyle = PALETTE.yellow;
  ctx.beginPath(); ctx.arc(x, y, r * 0.32, 0, TAU); ctx.fill();
}

function draw(ctx, t, w, h) {
  const s = Math.min(w / 480, h / 270);
  ctx.translate((w - 480 * s) / 2, h - 270 * s);
  ctx.scale(s, s);
  const sh = (t * SPEED) % L; // belt shift in px
  const spin = (t * SPEED) / ROLLER_R; // roller angle: rolls without slipping
  const BY = 190; // belt top

  // legs and cross bar
  ctx.fillStyle = '#6E4A22';
  ctx.fillRect(34, BY + 18, 14, 56);
  ctx.fillRect(410, BY + 18, 14, 56);
  ctx.fillStyle = '#8A5A2B';
  ctx.fillRect(30, BY + 46, 400, 9);
  ctx.fillRect(26, BY + 70, 26, 6);
  ctx.fillRect(406, BY + 70, 26, 6);

  // belt frame and the belt itself
  ctx.fillStyle = '#4C5967';
  ctx.beginPath(); ctx.roundRect(12, BY + 6, 436, 24, 12); ctx.fill();
  ctx.fillStyle = '#2F3A47';
  ctx.beginPath(); ctx.roundRect(8, BY, 444, 17, 8.5); ctx.fill();
  ctx.fillStyle = '#46576A'; // tread marks slide along with the belt
  for (let k = -1; k < 24; k++) {
    const x = k * 20 + (sh % 20) + 6;
    if (x > 12 && x < 440) ctx.fillRect(x, BY + 3, 5, 11);
  }
  ctx.fillStyle = 'rgba(255,255,255,.14)';
  ctx.fillRect(14, BY + 1.5, 424, 2);
  // spinning rollers under the belt
  roller(ctx, 28, BY + 18, ROLLER_R, spin);
  roller(ctx, 432, BY + 18, ROLLER_R, spin);
  for (let k = 0; k < 3; k++) roller(ctx, 130 + k * 100, BY + 22, ROLLER_R / 2, spin * 2);

  // gifts: each one slides with the belt and wraps around once per loop
  for (let i = 0; i < N; i++) {
    const x = ((i * SLOT + sh) % L) - 120 + JIT[i];
    const bump = Math.abs(Math.sin(x * TAU / 20)) * 0.9; // shivers over the treads
    gift(ctx, GIFTS[i], x, BY + 1 - bump);
  }

  // elf behind the crate: bobs up and down, glances sideways, hat bell jingles
  const peek = ease(0.5 + 0.5 * Math.sin(t * TAU / PERIOD * 2 - 1.2));
  const ex = 436, ey = 130 - peek * 20;
  const look = Math.sin(t * TAU / PERIOD * 3) * 2.5;
  ctx.fillStyle = '#FFD2AE';
  ctx.beginPath(); ctx.ellipse(ex, ey, 17, 15, 0, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.ellipse(ex - 18, ey - 3, 4, 7, -0.2, 0, TAU); ctx.fill(); // ears
  ctx.beginPath(); ctx.ellipse(ex + 18, ey - 3, 4, 7, 0.2, 0, TAU); ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath(); ctx.arc(ex - 7, ey - 1, 5, 0, TAU); ctx.arc(ex + 7, ey - 1, 5, 0, TAU); ctx.fill();
  ctx.fillStyle = '#17325C';
  ctx.beginPath(); ctx.arc(ex - 7 + look, ey - 1, 2.4, 0, TAU); ctx.arc(ex + 7 + look, ey - 1, 2.4, 0, TAU); ctx.fill();
  // hat: green cone with red-and-white brim, tip flops to the side
  const flop = Math.sin(t * TAU / PERIOD * 2 - 1.2) * 5;
  ctx.fillStyle = PALETTE.greenLight;
  ctx.beginPath();
  ctx.moveTo(ex - 19, ey - 9);
  ctx.quadraticCurveTo(ex - 8, ey - 40, ex + 6 + flop, ey - 44);
  ctx.quadraticCurveTo(ex + 14 + flop, ey - 36, ex + 19, ey - 9);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = PALETTE.red;
  ctx.beginPath(); ctx.roundRect(ex - 21, ey - 14, 42, 8, 4); ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath(); ctx.arc(ex + 7 + flop, ey - 45, 5, 0, TAU); ctx.fill();
  ctx.fillStyle = PALETTE.gold; // jingle bell
  ctx.beginPath(); ctx.arc(ex + 13 + flop * 1.4, ey - 40 + Math.abs(flop) * 0.5, 3, 0, TAU); ctx.fill();

  // packing crate at the right end, gifts vanish into it
  ctx.fillStyle = '#A5703A';
  ctx.fillRect(396, 120, 76, 98);
  ctx.fillStyle = '#B98046';
  for (let k = 0; k < 4; k++) ctx.fillRect(396, 124 + k * 24, 76, 20);
  ctx.fillStyle = '#6E4A22';
  ctx.fillRect(396, 120, 76, 6);
  ctx.fillRect(396, 120, 6, 98);
  ctx.fillRect(466, 120, 6, 98);
  ctx.fillRect(396, 211, 76, 7);
  ctx.fillStyle = '#2F3A47'; // dark slot the gifts disappear into
  ctx.beginPath(); ctx.roundRect(396, 168, 14, 24, [0, 8, 8, 0]); ctx.fill();
  // little label
  ctx.fillStyle = '#FFF3D6';
  ctx.fillRect(420, 160, 36, 22);
  ctx.fillStyle = PALETTE.red;
  ctx.beginPath(); ctx.arc(438, 171, 6, 0, TAU); ctx.fill();
}
`;

const CODE_GINGERBREAD = `// A gingerbread man with icing dances to a two-beat groove: bouncing, waving arms, kicking legs.
// Helpers: lerp, ease, spring, loop, noise, rand, TAU, PALETTE
const PERIOD = 2; // two beats
const DOUGH = '#C98A4B', EDGE = '#8A4A1E', ICING = '#FFFFFF';

// limb = shoulder/hip point, then two segments (angle from straight down, length)
function limb(x, y, a1, l1, a2, l2) {
  const ex = x + Math.sin(a1) * l1, ey = y + Math.cos(a1) * l1;
  return [x, y, ex, ey, ex + Math.sin(a2) * l2, ey + Math.cos(a2) * l2];
}

function body(ctx, arms, extra, headY, col, grow) {
  ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const p of arms) { // arms, thick round-capped strokes
    ctx.lineWidth = 24 + grow;
    ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(p[2], p[3]); ctx.lineTo(p[4], p[5]); ctx.stroke();
  }
  ctx.lineWidth = 58 + grow; // torso
  ctx.beginPath(); ctx.moveTo(0, -20); ctx.lineTo(0, 30); ctx.stroke();
  ctx.beginPath(); ctx.arc(0, headY, 38 + grow / 2, 0, TAU); ctx.fill(); // head
}

function cuff(ctx, p) { // icing cuff on the end of a limb
  const dx = p[4] - p[2], dy = p[5] - p[3], d = Math.hypot(dx, dy) || 1;
  const nx = -dy / d, ny = dx / d, cx = p[4] - dx / d * 8, cy = p[5] - dy / d * 8;
  ctx.strokeStyle = ICING; ctx.lineWidth = 4.5; ctx.lineCap = 'round';
  ctx.beginPath();
  for (let k = -2; k <= 2; k++) {
    const q = k * 4.2, z = (k & 1) * 3;
    ctx.lineTo(cx + nx * q + dx / d * z, cy + ny * q + dy / d * z);
  }
  ctx.stroke();
}

function draw(ctx, t, w, h) {
  const s = Math.min(w / 280, h / 340);
  ctx.translate(w / 2, h - 14 * s);
  ctx.scale(s * 1.0, s * 1.0);
  const ph = TAU * t / PERIOD; // one full groove
  const beat = Math.abs(Math.sin(ph)); // bounce 0..1, twice per period
  const sway = Math.sin(ph) * 0.1;
  const kickL = Math.max(0, Math.sin(ph)), kickR = Math.max(0, -Math.sin(ph));

  // ground shadow shrinks when he's up
  ctx.fillStyle = 'rgba(23,50,92,.22)';
  ctx.beginPath(); ctx.ellipse(0, 0, 70 - beat * 14, 10 - beat * 2, 0, 0, TAU); ctx.fill();

  // legs: hips stay put, kicks swing out sideways
  const hipY = -92 - beat * 14;
  const legL = limb(-20, hipY, -0.12 - kickL * 0.9, 46, -0.12 - kickL * 0.1, 46);
  const legR = limb(20, hipY, 0.12 + kickR * 0.9, 46, 0.12 + kickR * 0.1, 46);
  const legs = [legL, legR];

  // arms wave up and down, alternating (twice as fast as the bounce)
  const wave = Math.sin(ph * 2);
  const armL = limb(-32, -20, -2.15 + wave * 0.4, 38, -2.5 + wave * 0.9, 34);
  const armR = limb(32, -20, 2.15 + wave * 0.4, 38, 2.5 + wave * 0.9, 34);
  const arms = [armL, armR];

  for (const pass of [0, 1]) { // pass 0: darker outline, pass 1: dough
    const col = pass ? DOUGH : EDGE, grow = pass ? 0 : 7;
    for (const p of legs) {
      ctx.strokeStyle = col; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = 26 + grow;
      ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(p[2], p[3]); ctx.lineTo(p[4], p[5]); ctx.stroke();
    }
    ctx.save();
    ctx.translate(0, hipY - 18);
    ctx.rotate(sway);
    body(ctx, arms, 0, -78, col, grow);
    if (pass) {
      // soft highlight on head and tummy
      ctx.fillStyle = 'rgba(255,225,170,.35)';
      ctx.beginPath(); ctx.ellipse(-14, -92, 14, 9, -0.6, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.ellipse(-12, -6, 9, 18, 0.2, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  // icing details
  for (const p of legs) cuff(ctx, p);
  ctx.save();
  ctx.translate(0, hipY - 18);
  ctx.rotate(sway);
  for (const p of arms) cuff(ctx, p);
  // eyes and smile (icing)
  ctx.fillStyle = ICING;
  ctx.beginPath(); ctx.arc(-13, -84, 6, 0, TAU); ctx.arc(13, -84, 6, 0, TAU); ctx.fill();
  ctx.fillStyle = '#4A2A12';
  ctx.beginPath(); ctx.arc(-13, -83, 2.6, 0, TAU); ctx.arc(13, -83, 2.6, 0, TAU); ctx.fill();
  ctx.strokeStyle = ICING; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(0, -78, 15, 0.25, Math.PI - 0.25); ctx.stroke();
  ctx.fillStyle = 'rgba(255,120,120,.5)'; // cheeks
  ctx.beginPath(); ctx.arc(-24, -72, 5, 0, TAU); ctx.arc(24, -72, 5, 0, TAU); ctx.fill();
  // icing zig-zag collar
  ctx.strokeStyle = ICING; ctx.lineWidth = 3.5; ctx.lineJoin = 'round';
  ctx.beginPath();
  for (let k = 0; k <= 6; k++) ctx.lineTo(-24 + k * 8, -36 + (k & 1) * 6);
  ctx.stroke();
  // gumdrop buttons
  const BUT = [PALETTE.bulbRed, PALETTE.bulbGreen, PALETTE.bulbYellow];
  for (let k = 0; k < 3; k++) {
    ctx.fillStyle = BUT[k];
    ctx.beginPath(); ctx.arc(0, -16 + k * 17, 6.2, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.6)';
    ctx.beginPath(); ctx.arc(-1.8, -18 + k * 17, 2, 0, TAU); ctx.fill();
  }
  ctx.restore();
}
`;

const CODE_ADVENT = `// An advent wreath: four candles (3 purple, 1 pink) light up one by one, all flicker, then go out. Repeats.
// Helpers: lerp, ease, spring, loop, noise, rand, TAU, PALETTE
const PERIOD = 14;
const LIGHT = [1.0, 2.5, 4.0, 5.5]; // when each candle lights
const OUT = [10.4, 10.8, 11.2, 11.6]; // when each one is snuffed out
const COLS = ['#8F6BE8', '#8F6BE8', '#FF8FB8', '#8F6BE8']; // the third Sunday is pink
const DARK = ['#6B47C4', '#6B47C4', '#E0628F', '#6B47C4'];
const CX = [-118, -42, 42, 118];
const RX = 160, RY = 50, CY = 112; // wreath ellipse and its centre (relative to the bottom)
const R = rand(11);
const TUFTS = []; // fir tufts around the ring: angle, thickness offset, tilt, shade
for (let k = 0; k < 300; k++) TUFTS.push([k / 300 * TAU + R() * 0.04, (R() - 0.5) * 30, (R() - 0.5) * 1.4, R() < 0.45 ? 0 : 1]);
const BERRIES = [];
for (let k = 0; k < 16; k++) BERRIES.push([R() * TAU, (R() - 0.5) * 22]);

function ring(ctx, front) { // half of the fir ring: the back goes behind the candles, the front covers their feet
  ctx.lineCap = 'round'; ctx.lineWidth = 10;
  for (const [a, off, tilt, shade] of TUFTS) {
    if ((Math.sin(a) > 0) !== front) continue;
    const x = Math.cos(a) * (RX + off), y = Math.sin(a) * (RY + off * 0.4);
    const d = Math.atan2(Math.cos(a) * RY, -Math.sin(a) * RX) + tilt; // along the ring, tilted a bit
    ctx.strokeStyle = shade ? PALETTE.pineLight : PALETTE.pine;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(d) * 17, y + Math.sin(d) * 17);
    ctx.stroke();
  }
  for (const [a, off] of BERRIES) {
    if ((Math.sin(a) > 0) !== front) continue;
    const x = Math.cos(a) * (RX + off), y = Math.sin(a) * (RY + off * 0.4);
    ctx.fillStyle = PALETTE.bulbRed;
    ctx.beginPath(); ctx.arc(x, y, 5, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.65)';
    ctx.beginPath(); ctx.arc(x - 1.5, y - 1.5, 1.5, 0, TAU); ctx.fill();
  }
}

// flame size 0..1 for candle i at time c (spring in, quick shrink out)
function flameK(c, i) {
  if (c < LIGHT[i]) return 0;
  if (c < OUT[i]) return Math.min(1.25, spring((c - LIGHT[i]) / 0.7));
  return Math.max(0, 1 - (c - OUT[i]) / 0.22);
}

function draw(ctx, t, w, h) {
  const s = Math.min(w / 420, h / 320);
  ctx.translate(w / 2, h - 18 * s);
  ctx.scale(s, s);
  const c = loop(t, PERIOD) * PERIOD;
  const chorus = ease((c - 5.5) / 1) * (1 - ease((c - 10.2) / 0.2)); // all four lit: flicker harder
  let lit = 0;
  for (let i = 0; i < 4; i++) lit += flameK(c, i);

  // warm glow on the wreath grows with every flame
  ctx.save();
  ctx.translate(0, -CY - 40);
  ctx.scale(1.5, 1);
  const g = ctx.createRadialGradient(0, 0, 10, 0, 0, 135);
  g.addColorStop(0, 'rgba(255,190,90,' + Math.min(0.5, lit * 0.13) + ')');
  g.addColorStop(1, 'rgba(255,170,70,0)');
  ctx.fillStyle = g;
  ctx.fillRect(-140, -140, 280, 280);
  ctx.restore();

  ctx.save();
  ctx.translate(0, -CY + 40);
  ring(ctx, false);
  ctx.restore();

  // candles, standing on the back half of the ring
  const bases = [];
  for (let i = 0; i < 4; i++) {
    const x = CX[i], by = -CY + 40 - Math.sqrt(1 - Math.pow(x / RX, 2)) * RY * 0.9 + 4;
    const ch = 104, cw = 24;
    // gold holder
    ctx.fillStyle = '#C98A12';
    ctx.beginPath(); ctx.ellipse(x, by, cw * 0.9, 6, 0, 0, TAU); ctx.fill();
    // wax
    const gr = ctx.createLinearGradient(x - cw / 2, 0, x + cw / 2, 0);
    gr.addColorStop(0, DARK[i]); gr.addColorStop(0.4, COLS[i]); gr.addColorStop(1, DARK[i]);
    ctx.fillStyle = gr;
    ctx.fillRect(x - cw / 2, by - ch, cw, ch);
    ctx.beginPath(); ctx.ellipse(x, by - ch, cw / 2, 4.5, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.28)';
    ctx.beginPath(); ctx.ellipse(x, by - ch, cw / 2 - 2, 3, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.3)'; // shine stripe
    ctx.fillRect(x - cw / 2 + 4, by - ch + 6, 3, ch - 20);
    // a wax drip on one side
    ctx.fillStyle = COLS[i];
    ctx.beginPath(); ctx.roundRect(x + 4, by - ch + 1, 6, 16 + i * 3, 3); ctx.fill();
    // wick
    ctx.strokeStyle = '#3A2A20'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x, by - ch - 1); ctx.lineTo(x, by - ch - 9); ctx.stroke();
    bases.push([x, by - ch - 9]);
  }

  // flames and smoke
  for (let i = 0; i < 4; i++) {
    const [x, wy] = bases[i];
    const k = flameK(c, i);
    if (k > 0) {
      const fl = noise(t * 3 + i * 7, i) - 0.5;
      const sh = (noise(t * 9 + i * 3, 5.5) - 0.5) * (0.35 + chorus * 0.9);
      const size = k * (1 + fl * (0.35 + chorus * 0.6));
      const fh = 34 * size, fw = 10 * (0.9 + k * 0.1) * (1 - fl * 0.3);
      const lean = sh * 9 + (noise(t * 1.3, i + 9) - 0.5) * 8 * (chorus + 0.3);
      const hg = ctx.createRadialGradient(x, wy - fh * 0.4, 2, x, wy - fh * 0.4, 44);
      hg.addColorStop(0, 'rgba(255,215,120,' + 0.5 * Math.min(1, k) + ')');
      hg.addColorStop(1, 'rgba(255,160,60,0)');
      ctx.fillStyle = hg;
      ctx.fillRect(x - 46, wy - 90, 92, 140);
      ctx.fillStyle = '#FF9A2E';
      ctx.beginPath();
      ctx.moveTo(x, wy + 2);
      ctx.bezierCurveTo(x - fw * 1.6, wy - fh * 0.15, x - fw * 0.7 + lean * 0.3, wy - fh * 0.7, x + lean, wy - fh);
      ctx.bezierCurveTo(x + fw * 0.7 + lean * 0.3, wy - fh * 0.7, x + fw * 1.6, wy - fh * 0.15, x, wy + 2);
      ctx.fill();
      ctx.fillStyle = '#FFE27A';
      ctx.beginPath();
      ctx.moveTo(x, wy);
      ctx.bezierCurveTo(x - fw, wy - fh * 0.15, x - fw * 0.35 + lean * 0.2, wy - fh * 0.5, x + lean * 0.7, wy - fh * 0.72);
      ctx.bezierCurveTo(x + fw * 0.35 + lean * 0.2, wy - fh * 0.5, x + fw, wy - fh * 0.15, x, wy);
      ctx.fill();
    }
    // a curl of smoke after it goes out
    const age = c - OUT[i];
    if (age > 0 && age < 1.8) {
      const a = age / 1.8;
      ctx.strokeStyle = 'rgba(235,240,250,' + 0.55 * (1 - a) + ')';
      ctx.lineWidth = 3 + a * 4; ctx.lineCap = 'round';
      ctx.beginPath();
      for (let q = 0; q <= 8; q++) {
        const u = q / 8;
        ctx.lineTo(x + Math.sin(u * 5 + age * 2 + i) * (4 + u * 8) * (0.5 + a), wy - 4 - u * (14 + a * 54));
      }
      ctx.stroke();
    }
  }

  ctx.save();
  ctx.translate(0, -CY + 40);
  ring(ctx, true);
  ctx.restore();

  // red bow at the front
  const bx = 0, by = -CY + 40 + RY + 3;
  ctx.fillStyle = PALETTE.red;
  ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx - 14, by + 30); ctx.lineTo(bx - 4, by + 26); ctx.lineTo(bx, by + 34); ctx.fill();
  ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx + 14, by + 30); ctx.lineTo(bx + 4, by + 26); ctx.lineTo(bx, by + 34); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(bx, by); ctx.bezierCurveTo(bx - 40, by - 24, bx - 44, by + 14, bx, by);
  ctx.moveTo(bx, by); ctx.bezierCurveTo(bx + 40, by - 24, bx + 44, by + 14, bx, by);
  ctx.fill();
  ctx.fillStyle = '#A81F1A';
  ctx.beginPath(); ctx.ellipse(bx, by, 7, 6, 0, 0, TAU); ctx.fill();
}
`;

const CODE_CLOCK = `// A wooden wall clock: swinging pendulum, ticking hands moving toward midnight, a burst of stars at 12:00.
// Helpers: lerp, ease, spring, loop, noise, rand, TAU, PALETTE
const PERIOD = 30;   // pendulum swings every 2 s, the second hand ticks every second
const TICKS = 22;    // minute hand steps from 11:00 to 12:00
const BURST = 22.2, REWIND = 26.5;
const R = rand(8);
const STARS = []; // angle, speed, size, spin, colour
const SCOL = [PALETTE.gold, '#FFFFFF', '#FF9EC4', '#8CE0FF', PALETTE.bulbYellow];
for (let k = 0; k < 18; k++) STARS.push([k / 18 * TAU + R() * 0.3, 220 + R() * 110, 7 + R() * 7, (R() - 0.5) * 8, SCOL[k % 5]]);

function star(ctx, x, y, r, rot) {
  ctx.beginPath();
  for (let k = 0; k < 10; k++) {
    const a = rot + k * Math.PI / 5 - Math.PI / 2, d = k & 1 ? r * 0.45 : r;
    ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
  }
  ctx.closePath(); ctx.fill();
}

function hand(ctx, a, len, tail, wd, col) {
  ctx.save(); ctx.rotate(a);
  ctx.strokeStyle = col; ctx.lineWidth = wd; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(0, tail); ctx.lineTo(0, -len); ctx.stroke();
  ctx.restore();
}

function draw(ctx, t, w, h) {
  const s = Math.min(w / 300, h / 440);
  ctx.translate(w / 2, h);
  ctx.scale(s, s);
  ctx.translate(-150, -440);
  const c = loop(t, PERIOD) * PERIOD;
  const since = c - BURST; // seconds since the stroke of midnight

  // the whole clock shivers a little when midnight strikes
  ctx.translate(150, 424);
  if (since > 0 && since < 1) ctx.rotate(Math.sin(since * 50) * 0.008 * (1 - since));
  ctx.translate(-150, -424);

  // roof, finial and holly
  ctx.fillStyle = '#5E3A18';
  ctx.beginPath(); ctx.moveTo(50, 100); ctx.lineTo(150, 30); ctx.lineTo(250, 100); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#7A4C22';
  ctx.beginPath(); ctx.moveTo(66, 98); ctx.lineTo(150, 42); ctx.lineTo(234, 98); ctx.closePath(); ctx.fill();
  ctx.fillStyle = PALETTE.gold;
  ctx.beginPath(); ctx.arc(150, 28, 8, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.5)';
  ctx.beginPath(); ctx.arc(147, 25, 2.5, 0, TAU); ctx.fill();
  ctx.fillStyle = PALETTE.pineLight;
  for (const d of [-1, 1]) {
    ctx.beginPath(); ctx.ellipse(150 + d * 13, 74, 14, 6, d * -0.35, 0, TAU); ctx.fill();
  }
  ctx.fillStyle = PALETTE.bulbRed;
  ctx.beginPath(); ctx.arc(146, 75, 4, 0, TAU); ctx.arc(154, 75, 4, 0, TAU); ctx.arc(150, 69, 4, 0, TAU); ctx.fill();

  // case
  ctx.fillStyle = '#8A5A2B';
  ctx.beginPath(); ctx.roundRect(66, 92, 168, 312, 8); ctx.fill();
  ctx.fillStyle = '#6E4A22'; // shaded right edge
  ctx.fillRect(220, 100, 14, 296);
  ctx.fillStyle = '#A9743A'; // lit left edge
  ctx.fillRect(66, 100, 8, 296);
  ctx.fillStyle = '#5E3A18'; // plinth and feet
  ctx.beginPath(); ctx.roundRect(54, 398, 192, 26, 6); ctx.fill();
  ctx.fillStyle = '#7A4C22';
  ctx.fillRect(54, 398, 192, 6);

  // face with gold bezel
  ctx.fillStyle = '#5E3A18';
  ctx.beginPath(); ctx.arc(150, 152, 68, 0, TAU); ctx.fill();
  ctx.fillStyle = PALETTE.gold;
  ctx.beginPath(); ctx.arc(150, 152, 62, 0, TAU); ctx.fill();
  ctx.fillStyle = '#FFF3D6';
  ctx.beginPath(); ctx.arc(150, 152, 55, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.5)';
  ctx.beginPath(); ctx.arc(138, 136, 36, Math.PI * 1.05, Math.PI * 1.5); ctx.lineTo(150, 152); ctx.fill();
  ctx.save();
  ctx.translate(150, 152);
  for (let k = 0; k < 12; k++) {
    ctx.save(); ctx.rotate(k * TAU / 12);
    ctx.fillStyle = k === 0 ? PALETTE.red : '#5E3A18';
    if (k % 3 === 0) { ctx.beginPath(); ctx.roundRect(-3, -53, 6, 13, 2); ctx.fill(); }
    else { ctx.beginPath(); ctx.arc(0, -46, 2.8, 0, TAU); ctx.fill(); }
    ctx.restore();
  }
  // hands: minute hand clicks once a second, hour hand creeps, second hand ticks 12 degrees at a time
  const fr = c % 1;
  const n = c < TICKS ? Math.floor(c) + spring(Math.min(1, fr / 0.4)) : TICKS;
  const rw = ease((c - REWIND) / 1.8); // after midnight the hands whirl back to 11:00
  const minute = n / TICKS * TAU * (1 - rw);
  const hour = (-1 + Math.min(c, TICKS) / TICKS * (1 - rw) - rw * 0) * (TAU / 12);
  hand(ctx, hour, 28, -6, 6, '#3A2A20');
  hand(ctx, minute, 42, -8, 4, '#3A2A20');
  hand(ctx, (Math.floor(c) + spring(Math.min(1, fr / 0.3))) * TAU / 30, 46, -14, 2, PALETTE.red);
  ctx.fillStyle = PALETTE.gold;
  ctx.beginPath(); ctx.arc(0, 0, 5, 0, TAU); ctx.fill();
  ctx.restore();

  // pendulum window with glass
  ctx.fillStyle = '#5E3A18';
  ctx.beginPath(); ctx.roundRect(86, 228, 128, 142, 10); ctx.fill();
  const gl = ctx.createLinearGradient(0, 234, 0, 364);
  gl.addColorStop(0, '#26407A'); gl.addColorStop(1, '#17325C');
  ctx.fillStyle = gl;
  ctx.beginPath(); ctx.roundRect(92, 234, 116, 130, 6); ctx.fill();
  ctx.save();
  ctx.beginPath(); ctx.roundRect(92, 234, 116, 130, 6); ctx.clip();
  const sw = Math.sin(TAU * t / 2) * 0.38; // one full swing every 2 s
  ctx.translate(150, 238); ctx.rotate(sw);
  ctx.strokeStyle = '#E0A422'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 92); ctx.stroke();
  ctx.fillStyle = '#C98A12';
  ctx.beginPath(); ctx.arc(0, 100, 19, 0, TAU); ctx.fill();
  ctx.fillStyle = PALETTE.gold;
  ctx.beginPath(); ctx.arc(0, 100, 16, 0, TAU); ctx.fill();
  ctx.fillStyle = '#FFE08A';
  ctx.beginPath(); ctx.arc(-5, 94, 6, 0, TAU); ctx.fill();
  ctx.fillStyle = PALETTE.red; // little star on the bob
  star(ctx, 0, 102, 8, 0);
  ctx.restore();
  ctx.fillStyle = 'rgba(255,255,255,.12)'; // glass shine
  ctx.beginPath(); ctx.moveTo(92, 300); ctx.lineTo(150, 234); ctx.lineTo(176, 234); ctx.lineTo(92, 330); ctx.fill();
  ctx.fillStyle = PALETTE.gold; ctx.beginPath(); ctx.arc(150, 238, 4, 0, TAU); ctx.fill();

  // midnight: flash on the face and a burst of stars
  if (since > 0 && since < 2.6) {
    const fl = Math.max(0, 1 - since / 0.5);
    if (fl > 0) {
      const g = ctx.createRadialGradient(150, 152, 10, 150, 152, 100);
      g.addColorStop(0, 'rgba(255,240,170,' + 0.7 * fl + ')');
      g.addColorStop(1, 'rgba(255,240,170,0)');
      ctx.fillStyle = g; ctx.fillRect(40, 40, 220, 220);
    }
    for (const [a, v, r, sp, col] of STARS) {
      const d = v * (1 - Math.exp(-2.5 * since)) / 2.5;
      const k = Math.max(0, 1 - Math.max(0, since - 1.2) / 1.4);
      if (k <= 0) continue;
      ctx.fillStyle = col;
      star(ctx, 150 + Math.cos(a) * d, 152 + Math.sin(a) * d + 14 * since * since, r * (0.4 + 0.6 * k), sp * since);
    }
  }
}
`;

const CODE_SNOWMAN = `// A snowman builds itself: three snowballs drop in and bounce, then hat, nose, eyes, scarf and arms pop on.
// He waves, then melts into a puddle and the whole thing starts again.
// Helpers: lerp, ease, spring, loop, noise, rand, TAU, PALETTE
const PERIOD = 14;
const DROP = [0.3, 1.5, 2.7]; // when each ball starts to fall
const MELT = 10.8, MELT_LEN = 2.4;
// resting spots of the balls: x, centre y, radius (ground is y = 0)
const BALLS = [[0, -62, 62], [0, -158, 46], [0, -227, 33]];

const pop = (c, t0) => spring((c - t0) / 0.5); // 0 before t0, bouncy 0..1 after

// k = 0..1 while a ball falls: returns [height above its spot, squash]
function drop(k) {
  if (k <= 0) return [-9999, 1];
  if (k >= 1) return [0, 1];
  if (k < 0.55) { const f = k / 0.55; return [-(1 - f * f) * 300, 1]; }
  const q = (k - 0.55) / 0.45;
  return [-Math.sin(q * Math.PI) * 16 * (1 - q), 1 - 0.2 * Math.exp(-q * 5)];
}

function ball(ctx, i, c) {
  const [x, cy, r] = BALLS[i];
  const [dy, sq] = drop((c - DROP[i]) / 1.0);
  if (dy < -5000) return;
  ctx.save();
  ctx.translate(x, cy + r + dy); // squash around the bottom of the ball
  ctx.scale(1 / sq, sq);
  const g = ctx.createRadialGradient(-r * 0.35, -r * 1.35, r * 0.1, 0, -r, r * 1.1);
  g.addColorStop(0, '#FFFFFF'); g.addColorStop(0.65, '#F2F9FF'); g.addColorStop(1, '#C9E0F5');
  ctx.fillStyle = g; ctx.strokeStyle = '#9CC4EA'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(0, -r, r - 1, 0, TAU); ctx.fill(); ctx.stroke();
  ctx.restore();
  // little snow puffs when it lands
  const q = (c - DROP[i]) / 1.0 - 0.55;
  if (q > 0 && q < 0.3) {
    const a = q / 0.3, by = cy + r;
    ctx.fillStyle = 'rgba(255,255,255,' + (0.9 * (1 - a)) + ')';
    for (let k = 0; k < 8; k++) {
      const ang = k / 8 * Math.PI * 2, d = r * (0.8 + a * 0.6);
      ctx.beginPath(); ctx.arc(Math.cos(ang) * d * 1.1, by + Math.sin(ang) * d * 0.12 - a * 8, 5 * (1 - a * 0.5), 0, TAU); ctx.fill();
    }
  }
}

function twig(ctx, x, y, ang, len) {
  const ex = x + Math.cos(ang) * len, ey = y + Math.sin(ang) * len;
  ctx.strokeStyle = '#6E4A22'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(ex, ey); ctx.stroke();
  ctx.lineWidth = 3.2;
  for (const [f, d, l] of [[0.55, 0.7, 0.28], [0.8, -0.7, 0.24]]) {
    const bx = x + Math.cos(ang) * len * f, by = y + Math.sin(ang) * len * f;
    ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx + Math.cos(ang + d) * len * l, by + Math.sin(ang + d) * len * l); ctx.stroke();
  }
}

function coal(ctx, x, y, r, k) {
  if (k <= 0.01) return;
  ctx.fillStyle = '#2B2F3A';
  ctx.beginPath(); ctx.arc(x, y, r * k, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.55)';
  ctx.beginPath(); ctx.arc(x - r * 0.3, y - r * 0.3, r * 0.28 * k, 0, TAU); ctx.fill();
}

function draw(ctx, t, w, h) {
  const s = Math.min(w / 300, h / 360);
  ctx.translate(w / 2, h - 22 * s);
  ctx.scale(s, s);
  const c = loop(t, PERIOD) * PERIOD;
  const m = Math.min(1, Math.max(0, (c - MELT) / MELT_LEN)); // melting 0..1
  const me = ease(m);
  const fade = 1 - ease((m - 0.55) / 0.45);

  // puddle grows while he melts, dries up at the end
  if (m > 0) {
    ctx.fillStyle = 'rgba(160,210,245,' + 0.85 * fade * Math.min(1, m * 4) + ')';
    ctx.beginPath(); ctx.ellipse(0, -4, 40 + me * 80, 8 + me * 16, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,' + 0.6 * fade + ')';
    ctx.beginPath(); ctx.ellipse(-me * 28, -7, 10 + me * 22, 2 + me * 3, 0, 0, TAU); ctx.fill();
  }
  if (m >= 1) return;

  ctx.save();
  ctx.globalAlpha = fade;
  ctx.scale(1 + me * 0.25, 1 - me * 0.88); // sinks and spreads around the ground line

  // waving right arm, eased in and out
  const wv = ease((c - 7.6) / 0.5) * (1 - ease((c - 10.2) / 0.5));
  const wave = Math.sin(c * 9) * 0.38 * wv;
  const armP = pop(c, 6.8);

  ball(ctx, 0, c);
  twig(ctx, -34, -160, Math.PI + 0.55 - wv * 0.15, 66 * armP);
  twig(ctx, 34, -160, -0.55 - wv * 0.7 + wave, 66 * armP);
  ball(ctx, 1, c);
  ball(ctx, 2, c);
  if (c < DROP[2] + 0.95) { ctx.restore(); return; }

  // the head may bob while waving
  ctx.save();
  ctx.translate(0, -227 + 33);
  ctx.rotate(wave * 0.12);
  ctx.translate(0, 227 - 33);

  // scarf: striped band around the neck and a tail that sways
  const sc = pop(c, 6.2);
  if (sc > 0.01) {
    ctx.save();
    ctx.translate(0, -197); ctx.scale(sc, sc);
    ctx.fillStyle = PALETTE.red;
    ctx.beginPath(); ctx.ellipse(0, 0, 33, 9, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 4; ctx.lineCap = 'butt';
    for (let k = -2; k <= 2; k++) { ctx.beginPath(); ctx.ellipse(0, 0, 33, 9, 0, 0.5 + k * 0.62, 0.5 + k * 0.62 + 0.3); ctx.stroke(); }
    const sw = Math.sin(c * 2.2) * 3;
    ctx.fillStyle = PALETTE.red;
    ctx.beginPath(); ctx.moveTo(12, 3); ctx.lineTo(28 + sw, 42); ctx.lineTo(13 + sw, 47); ctx.lineTo(3, 8); ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath(); ctx.moveTo(10, 18); ctx.lineTo(25 + sw, 27); ctx.lineTo(23 + sw, 33); ctx.lineTo(8, 24); ctx.fill();
    ctx.restore();
  }
  // buttons on the middle ball
  for (let k = 0; k < 3; k++) coal(ctx, 0, -176 + k * 19, 5, pop(c, 5.8 + k * 0.1));
  // eyes and smile
  coal(ctx, -11, -236, 4.2, pop(c, 5.2));
  coal(ctx, 11, -236, 4.2, pop(c, 5.35));
  for (let k = 0; k < 5; k++) {
    const a = 0.45 + k * 0.56;
    coal(ctx, Math.cos(a) * 15 - 0, -222 + Math.sin(a) * 10, 2.4, pop(c, 5.5 + k * 0.04));
  }
  // carrot nose
  const np = pop(c, 4.8);
  if (np > 0.01) {
    ctx.save();
    ctx.translate(0, -229); ctx.rotate(0.12); ctx.scale(np, np);
    ctx.fillStyle = '#FF8A2A';
    ctx.beginPath(); ctx.moveTo(-5, -5); ctx.lineTo(30, 3); ctx.lineTo(-5, 7); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#D9651A'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(6, -1.5); ctx.lineTo(6, 4); ctx.moveTo(16, 0); ctx.lineTo(16, 4.5); ctx.stroke();
    ctx.restore();
  }
  // top hat drops on with a bounce
  const hp = spring((c - 4.2) / 0.7);
  if (hp > 0.01) {
    ctx.save();
    ctx.translate(0, -256 - (1 - hp) * 90); ctx.rotate(-0.1 + wave * 0.1);
    ctx.fillStyle = '#26324A';
    ctx.beginPath(); ctx.ellipse(0, 0, 38, 8, 0, 0, TAU); ctx.fill();
    ctx.fillRect(-23, -38, 46, 38);
    ctx.beginPath(); ctx.ellipse(0, -38, 23, 6, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#3A4A6A';
    ctx.beginPath(); ctx.ellipse(0, -38, 18, 3.6, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = PALETTE.red;
    ctx.fillRect(-23, -14, 46, 9);
    ctx.fillStyle = PALETTE.pineLight; // holly on the band
    ctx.beginPath(); ctx.ellipse(10, -11, 8, 3.6, -0.4, 0, TAU); ctx.ellipse(18, -9, 7, 3.4, 0.5, 0, TAU); ctx.fill();
    ctx.fillStyle = PALETTE.bulbRed;
    ctx.beginPath(); ctx.arc(13, -9, 2.6, 0, TAU); ctx.fill();
    ctx.restore();
  }
  ctx.restore();
  ctx.restore();
}
`;

const CODE_AURORLAKE = `// Northern lights over a frozen lake: aurora curtains dance in a starry sky and mirror, rippling, in the ice.
// A framed scene, so it has its own opaque night sky.
// Helpers: lerp, ease, spring, loop, noise, rand, TAU, PALETTE
const PERIOD = 20; // every wave is a whole number of cycles per period, so the loop is seamless
const R = rand(21);
const STARS = []; // x, y (0..1 of the sky), size, twinkle phase
for (let k = 0; k < 70; k++) STARS.push([R(), R() * 0.85, 0.6 + R() * 1.3, R() * TAU]);
const TREES = []; // tree line: x (0..1), height, width
for (let x = -0.02; x < 1.03; x += 0.012 + R() * 0.012) TREES.push([x, 0.5 + R() * 1.0, 0.7 + R() * 0.6]);
const SPARKS = []; // glints on the ice
for (let k = 0; k < 16; k++) SPARKS.push([R(), R(), R() * TAU]);
// curtains: colour, base height (0..1 of the horizon), sway, strength
const LAYERS = [
  ['70,255,160', 0.62, 1, 0.9],
  ['60,205,255', 0.5, 2, 0.6],
  ['190,110,255', 0.4, 3, 0.55],
];

function sky(ctx, t, w, hz, mirror) { // stars + curtains, drawn once for the sky and once flipped for the ice
  const ph = TAU * t / PERIOD;
  ctx.fillStyle = '#FFFFFF';
  for (const [x, y, r, p] of STARS) {
    ctx.globalAlpha = (0.35 + 0.65 * (0.5 + 0.5 * Math.sin(ph * 6 + p))) * (mirror ? 0.5 : 1);
    ctx.fillRect(x * w, y * hz, r, r);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'lighter';
  const step = Math.max(3, Math.round(w / 120));
  for (let li = 0; li < LAYERS.length; li++) {
    const [col, base, kk, str] = LAYERS[li];
    const g = ctx.createLinearGradient(0, -hz * 0.55, 0, hz * 0.4);
    g.addColorStop(0, 'rgba(' + col + ',0)');
    g.addColorStop(0.55, 'rgba(' + col + ',0.34)');
    g.addColorStop(0.92, 'rgba(' + col + ',0.95)');
    g.addColorStop(1, 'rgba(' + col + ',0.3)');
    ctx.fillStyle = g;
    for (let x = 0; x < w; x += step) {
      const u = x / w;
      // wavy hem of the curtain and a brightness that ripples along it
      const hem = Math.sin(u * 7 + ph * kk + li * 2) * 0.09 + Math.sin(u * 17 - ph * (kk + 1)) * 0.04 + Math.sin(u * 3 + ph) * 0.06;
      const ray = 0.5 + 0.5 * Math.sin(u * (26 + li * 7) + ph * 3 * kk + li) * Math.sin(u * 9 - ph * 2);
      const body = Math.max(0, Math.sin(u * (1.3 + li * 0.35) * TAU + li * 1.7 - ph * kk) * 0.5 + 0.55); // curtain fades in and out sideways
      const a = body * (0.3 + 0.7 * ray) * str * 1.15;
      if (a < 0.03) continue;
      const taller = 0.8 + 0.4 * Math.sin(u * 5 + ph * 2 + li);
      ctx.globalAlpha = Math.min(1, a);
      ctx.save();
      ctx.translate(0, hz * (base + hem));
      ctx.scale(1, taller);
      // ripple on the ice: shift the edges of each strip, so strips stay joined
      const dx = mirror ? Math.sin(x * 0.07 + ph * 4) * 2.5 : 0;
      const dx2 = mirror ? Math.sin((x + step) * 0.07 + ph * 4) * 2.5 : 0;
      ctx.fillRect(x + dx, -hz * 0.55, step + dx2 - dx, hz * 0.95);
      ctx.restore();
    }
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

function trees(ctx, w, hz, th) {
  ctx.beginPath();
  ctx.moveTo(-5, hz + 3);
  for (const [x, hgt, wd] of TREES) {
    const tx = x * w, ty = hz - hgt * th;
    ctx.lineTo(tx - 5 * wd * th / 14, hz - hgt * th * 0.35);
    ctx.lineTo(tx - 2.5 * wd * th / 14, hz - hgt * th * 0.45);
    ctx.lineTo(tx, ty);
    ctx.lineTo(tx + 2.5 * wd * th / 14, hz - hgt * th * 0.45);
    ctx.lineTo(tx + 5 * wd * th / 14, hz - hgt * th * 0.35);
  }
  ctx.lineTo(w + 5, hz + 3);
  ctx.closePath();
  ctx.fill();
}

function draw(ctx, t, w, h) {
  const hz = Math.round(h * 0.64); // horizon
  const th = h * 0.1; // tree height unit
  const ph = TAU * t / PERIOD;

  // night sky
  let g = ctx.createLinearGradient(0, 0, 0, hz);
  g.addColorStop(0, '#07122E'); g.addColorStop(0.6, '#0F2A55'); g.addColorStop(1, '#1D4A78');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, hz + 1);
  sky(ctx, t, w, hz, false);
  // moon
  ctx.fillStyle = 'rgba(255,240,190,.16)';
  ctx.beginPath(); ctx.arc(w * 0.86, hz * 0.2, 17, 0, TAU); ctx.fill();
  ctx.fillStyle = PALETTE.moon;
  ctx.beginPath(); ctx.arc(w * 0.86, hz * 0.2, 9, 0, TAU); ctx.fill();
  ctx.fillStyle = '#0F2A55';
  ctx.beginPath(); ctx.arc(w * 0.86 + 4, hz * 0.2 - 2, 8, 0, TAU); ctx.fill();

  // frozen lake: dark ice that mirrors the sky
  g = ctx.createLinearGradient(0, hz, 0, h);
  g.addColorStop(0, '#16385F'); g.addColorStop(1, '#0A1B38');
  ctx.fillStyle = g; ctx.fillRect(0, hz, w, h - hz);
  ctx.save();
  ctx.beginPath(); ctx.rect(0, hz, w, h - hz); ctx.clip();
  ctx.translate(0, 2 * hz); ctx.scale(1, -1);
  ctx.globalAlpha = 0.55;
  sky(ctx, t, w, hz, true);
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#04101F';
  trees(ctx, w, hz, th);
  ctx.restore();

  // ripples: dark streaks cut across the reflection, drifting sideways
  ctx.fillStyle = 'rgba(8,22,48,.38)';
  for (let y = hz + 3, k = 0; y < h; y += 3 + k * 0.5, k++) {
    const len = 30 + 40 * (0.5 + 0.5 * Math.sin(k * 2.3));
    const x = ((k * 53 + Math.sin(ph * 2 + k) * 14 + w * 4) % (w + len)) - len;
    ctx.fillRect(x, y, len, 1.2 + k * 0.05);
    ctx.fillRect((x + w * 0.55) % (w + len) - len, y + 1, len * 0.7, 1);
  }
  // cracks and sparkles in the ice
  ctx.strokeStyle = 'rgba(190,230,255,.22)'; ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(w * 0.1, h); ctx.lineTo(w * 0.17, hz + (h - hz) * 0.62); ctx.lineTo(w * 0.24, hz + (h - hz) * 0.45);
  ctx.moveTo(w * 0.17, hz + (h - hz) * 0.62); ctx.lineTo(w * 0.27, hz + (h - hz) * 0.75);
  ctx.moveTo(w * 0.78, h); ctx.lineTo(w * 0.72, hz + (h - hz) * 0.55); ctx.lineTo(w * 0.8, hz + (h - hz) * 0.32);
  ctx.stroke();
  ctx.fillStyle = '#FFFFFF';
  for (const [x, y, p] of SPARKS) {
    const a = Math.max(0, Math.sin(ph * 5 + p));
    if (a < 0.4) continue;
    const sx = x * w, sy = hz + 6 + y * (h - hz - 8), r = 1 + a * 2;
    ctx.globalAlpha = a;
    ctx.fillRect(sx - r, sy - 0.4, r * 2, 0.8);
    ctx.fillRect(sx - 0.4, sy - r, 0.8, r * 2);
  }
  ctx.globalAlpha = 1;

  // dark tree-line on the horizon, with a snowy bank
  ctx.fillStyle = '#050E1E';
  trees(ctx, w, hz, th);
  ctx.fillStyle = '#C9E3F7';
  ctx.fillRect(0, hz, w, 2);
}
`;

const CODE_PENGUIN = `// A penguin belly-slides across the ice in a spray of sparkles, then waddles back for another go.
// Helpers: lerp, ease, spring, loop, noise, rand, TAU, PALETTE
const SLIDE = 3.6, PERIOD = 9; // slide left to right, waddle right to left
const RATE = 34, LIFE = 0.8;   // ice spray: particles per second and how long they live
const hs = (k, m) => { const v = Math.sin(k * 127.1 + m * 311.7) * 43758.5453; return v - Math.floor(v); };
const ORANGE = '#FF9A2E', BLACK = '#1F2A44';

function slideX(c, w) { const k = Math.min(1, c / SLIDE); return lerp(-90, w + 90, 1 - Math.pow(1 - k, 1.4)); }

function hat(ctx, x, y, rot, flop) { // little red Santa hat
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
  ctx.fillStyle = PALETTE.red;
  ctx.beginPath();
  ctx.moveTo(-13, 0); ctx.quadraticCurveTo(-8, -22, 8 + flop, -24 - Math.abs(flop) * 0.3); ctx.quadraticCurveTo(14, -10, 14, 0);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath(); ctx.roundRect(-15, -4, 30, 7, 3.5); ctx.fill();
  ctx.beginPath(); ctx.arc(8 + flop, -25 - Math.abs(flop) * 0.3, 4.5, 0, TAU); ctx.fill();
  ctx.restore();
}

function eye(ctx, x, y) {
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath(); ctx.arc(x, y, 5, 0, TAU); ctx.fill();
  ctx.fillStyle = '#17325C';
  ctx.beginPath(); ctx.arc(x + 1.2, y, 2.8, 0, TAU); ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath(); ctx.arc(x + 2, y - 1, 1, 0, TAU); ctx.fill();
}

function sliding(ctx, c) { // lying on its tummy, facing right, origin = belly on the ice
  const buzz = Math.abs(Math.sin(c * 17)) * 0.8;
  ctx.translate(0, -buzz);
  ctx.rotate(-0.04 + Math.sin(c * 6) * 0.025);
  // feet stick up behind
  ctx.fillStyle = ORANGE;
  ctx.beginPath(); ctx.ellipse(-46, -33, 8, 4, -0.7, 0, TAU); ctx.ellipse(-40, -39, 8, 4, -0.5, 0, TAU); ctx.fill();
  // tail
  ctx.fillStyle = BLACK;
  ctx.beginPath(); ctx.moveTo(-34, -24); ctx.lineTo(-52, -12); ctx.lineTo(-30, -14); ctx.fill();
  // body
  ctx.beginPath(); ctx.ellipse(0, -21, 41, 21, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#FFFFFF'; // white tummy against the ice
  ctx.beginPath(); ctx.ellipse(2, -10, 35, 9, 0, 0, TAU); ctx.fill();
  // flipper out for balance
  ctx.fillStyle = '#2C3A5C';
  const fl = Math.sin(c * 7) * 0.12;
  ctx.beginPath(); ctx.ellipse(-4, -26, 22, 6.5, -0.45 + fl, 0, TAU); ctx.fill();
  // scarf streaming behind
  ctx.fillStyle = PALETTE.red;
  ctx.beginPath(); ctx.moveTo(22, -36);
  ctx.quadraticCurveTo(0, -38 + Math.sin(c * 14) * 2, -22, -33 + Math.sin(c * 14 + 1) * 3);
  ctx.lineTo(-22, -28 + Math.sin(c * 14 + 1) * 3); ctx.quadraticCurveTo(0, -31, 22, -26); ctx.fill();
  // head, raised
  ctx.fillStyle = BLACK;
  ctx.beginPath(); ctx.arc(34, -31, 18, 0, TAU); ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath(); ctx.ellipse(41, -27, 11, 12, 0, 0, TAU); ctx.fill();
  eye(ctx, 41, -33);
  ctx.fillStyle = ORANGE; // beak
  ctx.beginPath(); ctx.moveTo(46, -29); ctx.lineTo(63, -24); ctx.lineTo(47, -20); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,130,150,.55)';
  ctx.beginPath(); ctx.arc(37, -22, 3.5, 0, TAU); ctx.fill();
  hat(ctx, 30, -46, -0.35, -7 + Math.sin(c * 12) * 2);
}

function walking(ctx, c) { // standing and waddling, facing right, origin = feet on the ice
  const ph = c * 2.6 * TAU;
  const rock = Math.sin(ph) * 0.1;
  ctx.translate(0, -Math.abs(Math.sin(ph)) * 3);
  // feet swap places
  ctx.fillStyle = ORANGE;
  for (const d of [0, 1]) {
    const lift = Math.max(0, Math.sin(ph + d * Math.PI)) * 7;
    ctx.beginPath(); ctx.ellipse(d ? 11 : -3, -3 - lift, 11, 4.5, 0, 0, TAU); ctx.fill();
  }
  ctx.translate(0, -2);
  ctx.rotate(rock);
  // body + head
  ctx.fillStyle = BLACK;
  ctx.beginPath(); ctx.ellipse(0, -36, 26, 36, 0, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.arc(4, -67, 20, 0, TAU); ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath(); ctx.ellipse(6, -30, 18, 28, 0, 0, TAU); ctx.fill(); // belly
  ctx.beginPath(); ctx.ellipse(10, -65, 12, 13, 0, 0, TAU); ctx.fill(); // face
  eye(ctx, 13, -70);
  ctx.fillStyle = ORANGE;
  ctx.beginPath(); ctx.moveTo(16, -65); ctx.lineTo(33, -60); ctx.lineTo(17, -55); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,130,150,.55)';
  ctx.beginPath(); ctx.arc(10, -57, 3.5, 0, TAU); ctx.fill();
  // flipper swings opposite to the rocking
  ctx.save();
  ctx.translate(-14, -50); ctx.rotate(0.35 - Math.sin(ph) * 0.45);
  ctx.fillStyle = '#2C3A5C';
  ctx.beginPath(); ctx.ellipse(0, 14, 7, 18, 0, 0, TAU); ctx.fill();
  ctx.restore();
  // scarf
  ctx.fillStyle = PALETTE.red;
  ctx.beginPath(); ctx.roundRect(-16, -52, 38, 8, 4); ctx.fill();
  ctx.beginPath(); ctx.moveTo(-12, -46); ctx.lineTo(-20 - Math.sin(ph) * 3, -30); ctx.lineTo(-10 - Math.sin(ph) * 3, -29); ctx.lineTo(-4, -46); ctx.fill();
  hat(ctx, 1, -83, -0.1, Math.sin(ph) * 3 - 4);
}

function draw(ctx, t, w, h) {
  const c = loop(t, PERIOD) * PERIOD;
  const gy = h - 34; // top of the ice
  const s = h / 240 * 1.5; // penguin scale

  // ice sheet
  const g = ctx.createLinearGradient(0, gy, 0, h);
  g.addColorStop(0, '#F4FBFF'); g.addColorStop(0.25, '#CBE9FB'); g.addColorStop(1, '#8FC7EE');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.roundRect(-10, gy, w + 20, h - gy + 10, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 2; ctx.lineCap = 'round';
  for (const [a, b, l] of [[0.08, 22, 50], [0.41, 26, 70], [0.74, 21, 40], [0.93, 27, 30]]) {
    ctx.beginPath(); ctx.moveTo(a * w, gy + b - 12); ctx.lineTo(a * w + l, gy + b - 12); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(70,130,190,.25)'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(w * 0.28, h); ctx.lineTo(w * 0.31, gy + 20); ctx.lineTo(w * 0.36, gy + 14);
  ctx.moveTo(w * 0.62, h); ctx.lineTo(w * 0.6, gy + 18); ctx.lineTo(w * 0.66, gy + 11); ctx.stroke();

  if (c < SLIDE) {
    const x = slideX(c, w);
    // scratch mark in the ice behind the penguin
    const tl = Math.min(x + 90, 260);
    const tg = ctx.createLinearGradient(x - tl, 0, x - 30, 0);
    tg.addColorStop(0, 'rgba(255,255,255,0)'); tg.addColorStop(1, 'rgba(255,255,255,.9)');
    ctx.strokeStyle = tg; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(x - tl, gy + 8); ctx.lineTo(x - 30, gy + 8); ctx.stroke();
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(x - tl * 0.7, gy + 13); ctx.lineTo(x - 30, gy + 13); ctx.stroke();
    ctx.save();
    ctx.translate(x, gy + 6); ctx.scale(s, s);
    sliding(ctx, c);
    ctx.restore();
  } else {
    const k = (c - SLIDE) / (PERIOD - SLIDE);
    const x = lerp(w + 70, -70, k);
    ctx.save();
    ctx.translate(x, gy + 8); ctx.scale(-s, s);
    walking(ctx, c - SLIDE);
    ctx.restore();
  }

  // sparkly ice spray kicked up under the belly, flying back behind the penguin
  for (let j = 0, k0 = Math.floor(c * RATE); j < LIFE * RATE; j++) {
    const kk = k0 - j, te = kk / RATE, age = c - te;
    if (te < 0 || te > SLIDE) continue;
    const a = age / LIFE;
    const ex = slideX(te, w) - 16 * s, ey = gy + 4;
    const vx = -(50 + hs(kk, 1) * 150) * s, vy = (40 + hs(kk, 2) * 110) * s;
    const px = ex + vx * age, py = Math.min(gy + 4, ey - vy * age + 230 * age * age);
    const sz = (1.6 + hs(kk, 3) * 2.6) * (1 - a * 0.5) * s;
    ctx.fillStyle = hs(kk, 4) < 0.4 ? '#FFFFFF' : '#BDEBFF';
    ctx.globalAlpha = 1 - a * a;
    ctx.beginPath();
    if (hs(kk, 6) < 0.5) { // 4-point sparkle
      ctx.moveTo(px - sz * 1.8, py); ctx.lineTo(px, py - sz * 0.6); ctx.lineTo(px + sz * 1.8, py); ctx.lineTo(px, py + sz * 0.6);
      ctx.moveTo(px, py - sz * 1.8); ctx.lineTo(px + sz * 0.6, py); ctx.lineTo(px, py + sz * 1.8); ctx.lineTo(px - sz * 0.6, py);
    } else ctx.arc(px, py, sz * 0.8, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}
`;

const CODE_CAMPFIRE = `// A crackling campfire: a pile of logs with flames in it and above it, and sparks that fly up.
// Helpers: lerp, ease, spring, loop, noise, rand, TAU, PALETTE
const R = rand(5);
const SPARKS = []; // sideways -1..1, start, seconds to rise, size
for (let k = 0; k < 18; k++) SPARKS.push([R() * 2 - 1, R(), 1.6 + R() * 1.8, 1.8 + R() * 2]);

function draw(ctx, t, w, h) {
  const s = Math.min(w / 320, h / 360);
  ctx.translate(w / 2, h - 14 * s); // 0, 0 = the ground under the middle of the fire
  ctx.scale(s, s);
  const flick = noise(t * 3, 1.5) * 0.6 + noise(t * 9, 4.2) * 0.4; // 0..1

  // warm light behind the fire
  const g = ctx.createRadialGradient(0, -100, 20, 0, -100, 100);
  g.addColorStop(0, 'rgba(255,190,80,' + (0.45 + flick * 0.25) + ')');
  g.addColorStop(1, 'rgba(255,170,60,0)');
  ctx.fillStyle = g;
  ctx.fillRect(-100, -200, 200, 200);

  // back logs lean on each other, the big fire burns in front of them
  log(ctx, -104, -30, 34, -100, 28, flick);
  log(ctx, 104, -30, -34, -100, 28, flick);
  flames(ctx, t, 0, -32, 5, 76, 212, '#FF4E1F', 0);
  flames(ctx, t, 0, -32, 4, 58, 164, '#FF8A1F', 5);
  flames(ctx, t, 0, -32, 3, 42, 126, PALETTE.yellow, 10);
  flames(ctx, t, 0, -32, 3, 24, 78, '#FFF4C2', 15);

  // front logs, small flames lick out between them
  log(ctx, 122, -18, -84, -46, 30, flick);
  for (const side of [-1, 1]) {
    flames(ctx, t, side * 56, -34, 3, 24, 84, '#FF8A1F', 20 + side);
    flames(ctx, t, side * 56, -34, 3, 13, 54, PALETTE.yellow, 25 + side);
  }
  log(ctx, -122, -18, 84, -46, 30, flick);
  cutEnd(ctx, 6, -19, 19, 19);

  // sparks
  for (const [side, start, secs, size] of SPARKS) {
    const k = loop(t / secs + start, 1); // 0 = in the fire, 1 = gone
    const x = side * 58 * (1 - k * 0.3) + Math.sin(t * 2.2 + start * 9) * 14 * k;
    ctx.fillStyle = 'rgba(255,' + Math.round(215 - k * 120) + ',70,' + (1 - k) + ')';
    ctx.beginPath();
    ctx.arc(x, -70 - k * 260, size * (1 - k * 0.5), 0, TAU);
    ctx.fill();
  }
}

// n tongues of fire side by side: x, y = middle of the bottom, spread = half the width, tall = height
function flames(ctx, t, x, y, n, spread, tall, col, seed) {
  ctx.fillStyle = col;
  ctx.beginPath();
  for (let k = 0; k < n; k++) {
    const u = (k / (n - 1)) * 2 - 1; // -1 left .. 1 right
    const wd = spread / (n * 0.5 + 0.7); // half the width of one tongue
    const fx = x + u * (spread - wd);
    const high = tall * (1 - Math.abs(u) * 0.5) * (0.45 + 0.8 * noise(t * 2.2 + k * 0.7, seed + k * 1.3));
    const tip = fx - u * wd * 0.5 + (noise(t * 1.6, k + seed * 2.3) - 0.5) * wd * 3; // the tip sways
    const bend = Math.sin(t * 4 + k * 2 + seed) * wd * 0.35;
    ctx.moveTo(fx, y + wd * 0.4);
    ctx.bezierCurveTo(fx - wd * 1.5, y + wd * 0.4, fx - wd * 1.3, y - high * 0.45, fx - wd * 0.3 + bend, y - high * 0.62);
    ctx.quadraticCurveTo(tip - wd * 0.1, y - high * 0.8, tip, y - high);
    ctx.quadraticCurveTo(tip + wd * 0.5, y - high * 0.75, fx + wd * 0.65 + bend, y - high * 0.55);
    ctx.bezierCurveTo(fx + wd * 1.4, y - high * 0.35, fx + wd * 1.5, y + wd * 0.4, fx, y + wd * 0.4);
  }
  ctx.fill();
}

// a log from its cut end (x0, y0) to its far end (x1, y1), d = thickness
function log(ctx, x0, y0, x1, y1, d, glow) {
  const len = Math.hypot(x1 - x0, y1 - y0), r = d / 2;
  const up = x1 > x0 ? -1 : 1; // which side of the log is its top
  ctx.save();
  ctx.translate(x0, y0);
  ctx.rotate(Math.atan2(y1 - y0, x1 - x0));
  ctx.fillStyle = '#7A4A22';
  ctx.beginPath(); ctx.roundRect(0, -r, len, d, [0, r, r, 0]); ctx.fill();
  ctx.fillStyle = '#5A3416'; // shade below
  ctx.beginPath(); ctx.roundRect(0, up < 0 ? r * 0.3 : -r, len, r * 0.7, 5); ctx.fill();
  ctx.fillStyle = 'rgba(255,150,60,' + (0.35 + glow * 0.4) + ')'; // firelight on top
  ctx.beginPath(); ctx.roundRect(len * 0.3, up * r * 0.72 - 2.5, len * 0.6, 5, 2.5); ctx.fill();
  ctx.strokeStyle = '#4E2E14'; // bark
  ctx.lineWidth = 2.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(len * 0.16, -1); ctx.lineTo(len * 0.36, -1);
  ctx.moveTo(len * 0.46, 3); ctx.lineTo(len * 0.58, 3);
  ctx.stroke();
  cutEnd(ctx, 0, 0, r * 0.62, r);
  ctx.restore();
}

// the sawn end of a log with its rings
function cutEnd(ctx, x, y, rx, ry) {
  ctx.fillStyle = '#5A3416';
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#E2B47A';
  ctx.beginPath(); ctx.ellipse(x, y, rx * 0.8, ry * 0.82, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#B07A40';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.ellipse(x, y, rx * 0.48, ry * 0.5, 0, 0, TAU); ctx.stroke();
  ctx.fillStyle = '#B07A40';
  ctx.beginPath(); ctx.arc(x, y, 1.8, 0, TAU); ctx.fill();
}
`;

export const CODE_EXAMPLES_B: CodeExample[] = [
  { id: 'campfire', name: 'Campfire', code: CODE_CAMPFIRE, w: 320, h: 360 },
  { id: 'conveyor', name: 'Elf workshop conveyor belt', code: CODE_CONVEYOR, w: 480, h: 270 },
  { id: 'gingerbread', name: 'Dancing gingerbread man', code: CODE_GINGERBREAD, w: 280, h: 340 },
  { id: 'advent', name: 'Advent candles', code: CODE_ADVENT, w: 420, h: 320 },
  { id: 'clock', name: 'Pendulum clock', code: CODE_CLOCK, w: 300, h: 440 },
  { id: 'snowman', name: 'Snowman', code: CODE_SNOWMAN, w: 300, h: 360 },
  { id: 'aurorlake', name: 'Northern lights reflection', code: CODE_AURORLAKE, w: 480, h: 270 },
  { id: 'penguin', name: 'Penguin sliding', code: CODE_PENGUIN, w: 480, h: 240 },
];
