// Fly-in + 3 s highlight for a freshly added item (fed by addFxStore.ts).
//  - Flight (~650 ms): a ghost copy of the picture flies from the tapped tile to the item's spot, with an arc, a
//    little spin and a bounce at landing. The real item is hidden (a tiny <style> rule) until the ghost lands.
//  - Highlight (3 s): a golden dashed ring with twinkling sparkles in a small box over the item (it follows pan and
//    zoom), and the item's picture bounces a few times. It ends early when the item is selected, moved or deleted.
//  - Tapping the flying ghost selects the item at once, but only where the tap would land on the scene: over the sheet or
//    the tapped tile the ghost lets taps through (people tap a tile several times to add several things).
//  - prefers-reduced-motion: no flight, no bounce, just a static ring that fades.
// Only transform/opacity are animated, in small elements sized to the item (no full-screen layers: iOS crash).
import { useEffect, useMemo, useRef, useState } from 'react';
import { stillSrc } from '../stage/svgInfo';
import { tiltPerspective } from '../stage/tilt';
import { stickerUrl, svgUrl, type Item } from '@shared';
import { useSceneStore } from '../sync';
import { sceneHostOrigin, useEditor } from './editorStore';
import { useAddFx, type FxRect } from './addFxStore';
import { pickItem } from './actions';
import { bounceStageItem, hideStageItem } from '../stage/gl/itemFx';

const FLIGHT_MS = 650;
export const HIGHLIGHT_MS = 3000;

export function AddFx() {
  const cur = useAddFx((s) => s.current);
  return cur ? <Run key={cur.token} id={cur.id} from={cur.from} token={cur.token} /> : null;
}

interface Box {
  cx: number;
  cy: number;
  w: number;
  h: number;
  rot: number;
  /** The item's 3D tilt (degrees); the ghost leans into it as it lands. */
  tiltX: number;
  tiltY: number;
}

function ghostSrc(item: Item, preview: string | undefined): string | null {
  switch (item.kind) {
    case 'sticker':
      return stillSrc(stickerUrl(item.data.sticker));
    case 'svg':
      return preview ?? (item.data.svgRev > 0 ? stillSrc(svgUrl(item.id, item.data.svgRev)) : null);
    case 'image':
      return item.data.src;
    default:
      return null; // code / tixy: a plain card
  }
}

function Run({ id, from, token }: { id: string; from: FxRect | null; token: number }) {
  const item = useSceneStore((s) => s.items[id]);
  const preview = useSceneStore((s) => s.localSvgPreview[id]);
  const view = useEditor((s) => s.view);
  const viewport = useEditor((s) => s.viewport);
  const selected = useEditor((s) => s.selectedId === id);
  const view3d = useEditor((s) => s.view3d);
  const clear = useAddFx((s) => s.clear);
  const reduced = useMemo(() => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches, []);

  // The item as it was added: any change of box means the user moved it.
  const first = useRef(item);
  const moved =
    !!item &&
    !!first.current &&
    (item.x !== first.current.x || item.y !== first.current.y || item.w !== first.current.w || item.h !== first.current.h || item.rot !== first.current.rot);

  const box: Box | null = item && view.scale ? toBox(item, view.scale, view.tx, view.ty) : null;

  // Can it fly? Only if its spot is in the visible part of the scene (else just the highlight).
  const canFly = useRef<boolean | null>(null);
  if (canFly.current == null) {
    const hostPt = box ? { x: box.cx - sceneHostOrigin().left, y: box.cy - sceneHostOrigin().top } : null;
    canFly.current =
      !reduced && !view3d && !!hostPt && hostPt.x >= viewport.x0 && hostPt.x <= viewport.x1 && hostPt.y >= viewport.y0 && hostPt.y <= viewport.y1;
  }
  const [phase, setPhase] = useState<'flight' | 'glow'>(canFly.current ? 'flight' : 'glow');

  const gone = !item || selected || moved || view3d;
  useEffect(() => {
    if (gone) clear(token);
  }, [gone, clear, token]);

  // Glow timer starts when the ghost has landed.
  useEffect(() => {
    if (phase !== 'glow') return;
    const t = setTimeout(() => clear(token), HIGHLIGHT_MS);
    return () => clearTimeout(t);
  }, [phase, clear, token]);

  // The GL renderer draws items itself: the same hide / bounce through its item fx registry (the <style> rules below
  // only reach the DOM renderer's item elements).
  const showing = !!item && !!box && !gone;
  useEffect(() => {
    if (!showing) return;
    if (phase === 'flight') return hideStageItem(id);
    return reduced ? undefined : bounceStageItem(id);
  }, [showing, phase, id, reduced]);

  if (!item || !box || gone) return null;
  const sel = `.stage-item[data-item-id="${CSS.escape(id)}"]`;
  return (
    <>
      {phase === 'flight' ? (
        <>
          <style>{`${sel}{opacity:0}`}</style>
          <Ghost item={item} src={ghostSrc(item, preview)} box={box} from={from} viewport={viewport} onLanded={() => setPhase('glow')} />
        </>
      ) : (
        <>
          {reduced ? null : <style>{`${sel}>*{animation:addfx-bounce 0.8s ease-in-out 3 both}`}</style>}
          <Glow box={box} reduced={reduced} />
        </>
      )}
    </>
  );
}

function toBox(item: Item, scale: number, tx: number, ty: number): Box {
  const o = sceneHostOrigin();
  return { cx: o.left + tx + item.x * scale, cy: o.top + ty + item.y * scale, w: item.w * scale, h: item.h * scale, rot: item.rot || 0, tiltX: item.tiltX || 0, tiltY: item.tiltY || 0 };
}

function Ghost({
  item,
  src,
  box,
  from,
  viewport,
  onLanded,
}: {
  item: Item;
  src: string | null;
  box: Box;
  from: FxRect | null;
  viewport: { x0: number; y0: number; x1: number; y1: number };
  onLanded: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const landed = useRef(onLanded);
  landed.current = onLanded;
  const target = useRef(box); // the spot when the flight started (a pan during 650 ms is not followed)

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const t = target.current;
    const o = sceneHostOrigin();
    // Start: the tapped tile, or the bottom-centre of the free scene area (just above the panel).
    const f = from ?? { left: o.left + (viewport.x0 + viewport.x1) / 2 - 20, top: o.top + viewport.y1 - 40, width: 40, height: 40 };
    const sx = f.left + f.width / 2;
    const sy = f.top + f.height / 2;
    const s0 = Math.min(1.5, Math.max(0.05, Math.max(f.width, f.height) / Math.max(24, t.w, t.h)));
    const dist = Math.hypot(t.cx - sx, t.cy - sy);
    const lift = Math.min(130, Math.max(36, dist * 0.3));
    // Quadratic bezier from the tile to the spot, the control point lifted above the middle: a little arc.
    const qx = (sx + t.cx) / 2;
    const qy = (sy + t.cy) / 2 - lift;
    const at = (u: number) => {
      const a = (1 - u) * (1 - u);
      const b = 2 * (1 - u) * u;
      const c = u * u;
      return { x: a * sx + b * qx + c * t.cx, y: a * sy + b * qy + c * t.cy };
    };
    // A tilted item: the same tilt as tilt.ts (perspective from the on-screen size), growing in with the flight `k`.
    // Every frame lists the same functions, so the browser interpolates them one by one.
    const tilt = (k: number) =>
      t.tiltX || t.tiltY ? ` perspective(${tiltPerspective(t.w, t.h).toFixed(1)}px) rotateX(${(t.tiltX * k).toFixed(1)}deg) rotateY(${(t.tiltY * k).toFixed(1)}deg)` : '';
    const tf = (x: number, y: number, scale: number, rot: number, k = 1) =>
      `translate(${(x - t.w / 2).toFixed(1)}px, ${(y - t.h / 2).toFixed(1)}px) scale(${scale.toFixed(3)}) rotate(${rot.toFixed(1)}deg)${tilt(k)}`;
    const spin = -200; // turns clockwise into the final rotation
    const FLY = 0.74; // share of the time spent travelling; the rest is the landing bounce
    const frames: Keyframe[] = [];
    const N = 8;
    for (let i = 0; i <= N; i++) {
      const p = i / N; // 0..1 of the travel
      const u = 1 - Math.pow(1 - p, 2.2); // ease-out: fast start, soft arrival
      const pt = at(u);
      const scale = s0 + (1.22 - s0) * u;
      frames.push({ offset: p * FLY, transform: tf(pt.x, pt.y, scale, t.rot + spin * (1 - u), u) });
    }
    frames.push({ offset: 0.87, transform: tf(t.cx, t.cy, 0.93, t.rot) });
    frames.push({ offset: 1, transform: tf(t.cx, t.cy, 1, t.rot) });
    const anim = el.animate(frames, { duration: FLIGHT_MS, easing: 'linear', fill: 'forwards' });
    let done = false;
    const land = () => {
      if (done) return;
      done = true;
      landed.current();
    };
    anim.onfinish = land;
    const fallback = setTimeout(land, FLIGHT_MS + 300);
    return () => {
      clearTimeout(fallback);
      anim.onfinish = null;
      anim.cancel();
    };
  }, [from, viewport]);

  // The ghost itself is pointer-events:none (taps on the tile / sheet / buttons under it must work). The item is hidden
  // during the flight, so a tap on the flying picture that would land on the scene selects the item instead. (A tap on
  // its final spot already works: the hit box is there from the start.)
  useEffect(() => {
    const down = (e: PointerEvent) => {
      const el = ref.current;
      if (!el || (e.pointerType === 'mouse' && e.button !== 0)) return;
      const r = el.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return;
      if (!document.elementFromPoint(e.clientX, e.clientY)?.closest('.ed-scene')) return;
      e.stopPropagation(); // the scene must not also see this press (on empty space it would deselect again)
      pickItem(item.id);
    };
    window.addEventListener('pointerdown', down, true);
    return () => window.removeEventListener('pointerdown', down, true);
  }, [item.id]);

  const t = target.current;
  return (
    <div
      ref={ref}
      className="ed-addfx-ghost"
      style={{ width: t.w, height: t.h, transform: 'translate(-9999px, -9999px)' }}
      aria-hidden="true"
    >
      {src ? <img src={src} alt="" draggable={false} /> : <div className="ed-addfx-card">{item.kind === 'tixy' ? 'tixy' : '{ }'}</div>}
    </div>
  );
}

const SPARKLES: { l: number; t: number; s: number; d: number }[] = [
  { l: 0, t: 4, s: 18, d: 0 },
  { l: 100, t: 18, s: 14, d: 0.35 },
  { l: 28, t: -4, s: 12, d: 0.7 },
  { l: 82, t: 100, s: 18, d: 0.15 },
  { l: 8, t: 88, s: 13, d: 0.55 },
  { l: 62, t: -2, s: 15, d: 0.9 },
];

function Glow({ box, reduced }: { box: Box; reduced: boolean }) {
  // A small box over the item (at least a finger wide), turned with it.
  const w = Math.max(44, box.w);
  const h = Math.max(44, box.h);
  return (
    <div
      className={`ed-addfx${reduced ? ' is-still' : ''}`}
      style={{ width: w, height: h, transform: `translate(${(box.cx - w / 2).toFixed(1)}px, ${(box.cy - h / 2).toFixed(1)}px) rotate(${box.rot}deg)` }}
      aria-hidden="true"
    >
      <div className="ed-addfx-ring" />
      {reduced
        ? null
        : SPARKLES.map((s, i) => (
            <svg
              key={i}
              className="ed-addfx-spark"
              viewBox="0 0 24 24"
              width={s.s}
              height={s.s}
              style={{ left: `${s.l}%`, top: `${s.t}%`, marginLeft: -s.s / 2, marginTop: -s.s / 2, animationDelay: `${s.d}s` }}
            >
              <path d="M12 0l3 9 9 3-9 3-3 9-3-9-9-3 9-3z" fill={i % 2 ? '#FFFFFF' : '#FFC531'} stroke="#D98A00" strokeWidth="1.2" strokeLinejoin="round" />
            </svg>
          ))}
    </div>
  );
}
