import './logo.css';

/**
 * "Christmas Screensaver" logo (feedback round 3): the words, a string of glowing lights woven through the letters,
 * a pine garland with baubles on top and a happy reindeer in a Santa hat in the corner. Pure inline SVG, scales with
 * its width. Palette from TECH-PLAN §14. Twinkle is CSS (off for prefers-reduced-motion).
 */

const W = 400;
const H = 196;

const BULBS = [
  { id: 'red', core: '#FF5A5A' },
  { id: 'yel', core: '#FFE27A' },
  { id: 'grn', core: '#5AE08F' },
  { id: 'blu', core: '#6CB8F5' },
];

/** Deterministic pseudo random 0..1 (no Math.random: SSR/StrictMode stable). */
function rnd(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/** A wavy wire from x0 to x1 around yc. Returns the path and bulb spots (hanging a little below the wire). */
function lightString(x0: number, x1: number, yc: number, amp: number, period: number, gap: number) {
  const y = (x: number) => yc + amp * Math.sin(((x - x0) / period) * Math.PI * 2);
  const pts: string[] = [];
  for (let x = x0; x <= x1; x += 3) pts.push(`${x === x0 ? 'M' : 'L'}${x.toFixed(1)} ${y(x).toFixed(1)}`);
  const bulbs: { x: number; y: number }[] = [];
  for (let x = x0 + gap / 2; x <= x1 - 4; x += gap) bulbs.push({ x, y: y(x) });
  return { d: pts.join(''), bulbs };
}

const S1 = lightString(8, 292, 84, 11, 95, 31);
const S2 = lightString(14, 386, 152, 12, 124, 31);

/** Garland: a drooping pine rope with needles. Quadratic swags between anchors. */
const SWAGS: [number, number, number, number, number, number][] = [
  // x0,y0, cx,cy, x1,y1
  [8, 16, 58, 46, 108, 18],
  [108, 18, 158, 48, 208, 20],
  [208, 20, 252, 44, 296, 14],
];

function quad(t: number, a: number, b: number, c: number) {
  return (1 - t) * (1 - t) * a + 2 * (1 - t) * t * b + t * t * c;
}

const GARLAND_D = SWAGS.map(([x0, y0, cx, cy, x1, y1], i) => `${i === 0 ? `M${x0} ${y0}` : ''}Q${cx} ${cy} ${x1} ${y1}`).join('');

const NEEDLES: { x: number; y: number; r: number; light: boolean }[] = [];
SWAGS.forEach(([x0, y0, cx, cy, x1, y1], s) => {
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    const k = s * 40 + i;
    NEEDLES.push({
      x: quad(t, x0, cx, x1),
      y: quad(t, y0, cy, y1),
      r: -70 + rnd(k) * 140 + (rnd(k + 9) > 0.5 ? 180 : 0),
      light: rnd(k + 3) > 0.5,
    });
  }
});

const BAUBLES: { x: number; y: number; fill: string; hi: string }[] = [
  { x: 33, y: 33, fill: '#D7322A', hi: '#FF8A80' },
  { x: 108, y: 29, fill: '#FFC531', hi: '#FFF0B3' },
  { x: 160, y: 40, fill: '#D7322A', hi: '#FF8A80' },
  { x: 232, y: 36, fill: '#FFC531', hi: '#FFF0B3' },
  { x: 275, y: 30, fill: '#6CB8F5', hi: '#D4ECFF' },
];

function Bulb({ x, y, i }: { x: number; y: number; i: number }) {
  const c = BULBS[i % BULBS.length];
  const delay = `${(-(i * 0.73) % 2.6).toFixed(2)}s`;
  return (
    <g className="logo-bulb" style={{ animationDelay: delay }}>
      <circle cx={x} cy={y + 7} r="12" fill={`url(#lg-${c.id})`} className="logo-halo" />
      <rect x={x - 2.4} y={y - 0.5} width="4.8" height="4.6" rx="1" fill="#0F5A30" />
      <ellipse cx={x} cy={y + 7.6} rx="4.4" ry="5.6" fill={c.core} stroke="#fff" strokeWidth="1.2" />
      <ellipse cx={x - 1.4} cy={y + 5.8} rx="1.2" ry="1.9" fill="#fff" opacity="0.85" />
    </g>
  );
}

function Reindeer() {
  return (
    <g transform="translate(351 90) rotate(6)">
      {/* antlers */}
      <g fill="none" stroke="#8A5A2B" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M-22 -14 Q-34 -30 -31 -50 M-31 -33 Q-42 -36 -45 -46 M-32 -43 Q-36 -50 -35 -58" />
        <path d="M22 -14 Q34 -30 31 -50 M31 -33 Q42 -36 45 -46 M32 -43 Q36 -50 35 -58" />
      </g>
      {/* ears */}
      <ellipse cx="-30" cy="-6" rx="11" ry="6" transform="rotate(-28 -30 -6)" fill="#B9783A" stroke="#7A4A1F" strokeWidth="2.2" />
      <ellipse cx="-30" cy="-6" rx="6" ry="3" transform="rotate(-28 -30 -6)" fill="#F3B8A8" />
      <ellipse cx="30" cy="-6" rx="11" ry="6" transform="rotate(28 30 -6)" fill="#B9783A" stroke="#7A4A1F" strokeWidth="2.2" />
      <ellipse cx="30" cy="-6" rx="6" ry="3" transform="rotate(28 30 -6)" fill="#F3B8A8" />
      {/* head */}
      <path d="M-27 -12 Q-30 18 -11 30 Q0 35 11 30 Q30 18 27 -12 Q0 -24 -27 -12Z" fill="#B9783A" stroke="#7A4A1F" strokeWidth="2.6" strokeLinejoin="round" />
      <ellipse cx="0" cy="21" rx="15" ry="10" fill="#EBC08F" />
      {/* happy squint eyes ^ ^ */}
      <g fill="none" stroke="#0B1D3A" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M-18 4 L-12 -3 L-6 4" />
        <path d="M6 4 L12 -3 L18 4" />
      </g>
      <circle cx="-20" cy="12" r="4" fill="#FF8C94" opacity="0.7" />
      <circle cx="20" cy="12" r="4" fill="#FF8C94" opacity="0.7" />
      {/* red nose + smile */}
      <circle cx="0" cy="17" r="6.4" fill="#D7322A" stroke="#9E1F19" strokeWidth="1.6" />
      <circle cx="-2" cy="15" r="1.8" fill="#FF8A80" />
      <path d="M-6 27 Q0 32 6 27" fill="none" stroke="#7A4A1F" strokeWidth="2.2" strokeLinecap="round" />
      {/* Santa hat */}
      <path d="M-27 -13 C-27 -40 -8 -56 14 -52 C26 -50 36 -42 40 -28 C30 -36 22 -32 24 -14 Z" fill="#D7322A" stroke="#9E1F19" strokeWidth="2.4" strokeLinejoin="round" />
      <rect x="-31" y="-20" width="60" height="12" rx="6" fill="#fff" stroke="#C5DDEE" strokeWidth="1.6" />
      <circle cx="40" cy="-26" r="7.5" fill="#fff" stroke="#C5DDEE" strokeWidth="1.6" />
    </g>
  );
}

export function Logo({ className }: { className?: string }) {
  const wireClip = [];
  for (let x = 0; x < W; x += 30) if ((x / 30) % 2 === 0) wireClip.push(x);
  const text = (y: number, size: number, x: number, len: number, word: string, extra: object) => (
    <text x={x} y={y} fontSize={size} textLength={len} lengthAdjust="spacing" fontFamily="var(--font-head), 'Lilita One', system-ui, sans-serif" strokeLinejoin="round" {...extra}>
      {word}
    </text>
  );
  const word = (y: number, size: number, x: number, len: number, t: string) => (
    <>
      {text(y + 5, size, x, len, t, { fill: '#9E1F19', stroke: '#9E1F19', strokeWidth: 7 })}
      {text(y, size, x, len, t, { fill: '#D7322A', stroke: '#fff', strokeWidth: 6, paintOrder: 'stroke' })}
    </>
  );
  return (
    <svg className={['join-logo', className].filter(Boolean).join(' ')} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Christmas Screensaver">
      <defs>
        {BULBS.map((c) => (
          <radialGradient key={c.id} id={`lg-${c.id}`}>
            <stop offset="0" stopColor={c.core} stopOpacity="0.95" />
            <stop offset="0.35" stopColor={c.core} stopOpacity="0.5" />
            <stop offset="1" stopColor={c.core} stopOpacity="0" />
          </radialGradient>
        ))}
        <clipPath id="lg-front">
          {wireClip.map((x) => (
            <rect key={x} x={x} y="0" width="30" height={H} />
          ))}
        </clipPath>
      </defs>

      {/* wires behind the letters */}
      <g fill="none" stroke="#0F5A30" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
        <path d={S1.d} />
        <path d={S2.d} />
      </g>

      {word(106, 66, 8, 296, 'Christmas')}
      {word(176, 62, 24, 348, 'Screensaver')}

      {/* the same wires in front on every other stretch: they weave through the words */}
      <g fill="none" stroke="#187A43" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" clipPath="url(#lg-front)">
        <path d={S1.d} />
        <path d={S2.d} />
      </g>

      {/* garland */}
      <g>
        <path d={GARLAND_D} fill="none" stroke="#0F5A30" strokeWidth="13" strokeLinecap="round" />
        <path d={GARLAND_D} fill="none" stroke="#187A43" strokeWidth="10" strokeLinecap="round" />
        {NEEDLES.map((n, i) => (
          <path key={i} d="M0 -9 L0 9" transform={`translate(${n.x.toFixed(1)} ${n.y.toFixed(1)}) rotate(${n.r.toFixed(0)})`} stroke={n.light ? '#2FA36B' : '#0F5A30'} strokeWidth="3.2" strokeLinecap="round" />
        ))}
        {BAUBLES.map((b, i) => (
          <g key={i}>
            <path d={`M${b.x} ${b.y - 11} V${b.y - 6}`} stroke="#C98F00" strokeWidth="2" strokeLinecap="round" />
            <circle cx={b.x} cy={b.y} r="7" fill={b.fill} stroke="#fff" strokeWidth="1.4" />
            <circle cx={b.x - 2.4} cy={b.y - 2.6} r="2" fill={b.hi} />
          </g>
        ))}
      </g>

      {/* lights on top */}
      {S1.bulbs.map((b, i) => (
        <Bulb key={`a${i}`} x={b.x} y={b.y} i={i} />
      ))}
      {S2.bulbs.map((b, i) => (
        <Bulb key={`b${i}`} x={b.x} y={b.y} i={i + 2} />
      ))}

      <Reindeer />
    </svg>
  );
}
