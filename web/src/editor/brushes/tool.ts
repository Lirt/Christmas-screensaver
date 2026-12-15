// The one-finger drawing tool for the Brushes tab (see ../editorStore.ts, SceneTool). Collects stage-coordinate
// points, shows them through the live overlay, and on release turns them into a brush / lights / sketch item.
import { MAX_POINTS_PER_STROKE, MAX_STROKES_PER_SKETCH, type BrushName, type Point } from '@shared';
import { useSceneStore } from '../../sync';
import { addItem, updateItem, canEdit, type ItemDraft } from '../actions';
import type { SceneTool, StagePoint } from '../editorStore';
import { clampToStage, layoutStrokes, pathLength, simplifyStroke, type Pad } from './geometry';
import { LiveStroke } from './LiveStroke';
import { lightStyle, paintBrush, resolvePrefs, useBrushPrefs, useLiveStroke, type BrushId } from './brushStore';

/** A new point is taken when the finger moved at least this far (stage px). */
const MIN_STEP = 4;
/** Strokes shorter than this are taps and are ignored. */
const MIN_STROKE = 6;
/** RDP tolerance, stage px. */
const EPSILON = 2.5;
/** Raw points kept per stroke while drawing. */
const MAX_RAW = 6000;

/** Strokes of the magic pen close in time and place join the same sketch. */
const SKETCH_JOIN_MS = 2000;
const SKETCH_JOIN_DIST = 50;
const SKETCH_MIN_W = 380;
const SKETCH_MIN_H = 280;
/** Extra room under the strokes for the "Ask your AI to make it nice" label. */
const SKETCH_PAD = { l: 30, t: 30, r: 30, b: 70 };
/** Points over all strokes of a sketch. The server limit (4000) also counts the first stroke again in `points`. */
const SKETCH_MAX_POINTS = 2000;

interface LastSketch {
  id: string;
  /** Strokes in stage coordinates. */
  strokes: Point[][];
  x: number;
  y: number;
  w: number;
  h: number;
  /** When the last stroke ended. */
  at: number;
}
let lastSketch: LastSketch | null = null;

const near = (a: number, b: number) => Math.abs(a - b) < 0.6;

function finishSketch(stroke: Point[], startedAt: number) {
  const now = Date.now();
  const items = useSceneStore.getState().items;
  const last = lastSketch;
  const cur = last ? items[last.id] : undefined;
  const totalPoints = (last?.strokes.reduce((n, s) => n + s.length, 0) ?? 0) + stroke.length;
  const joinable =
    last &&
    cur &&
    cur.kind === 'sketch' &&
    startedAt - last.at < SKETCH_JOIN_MS &&
    last.strokes.length < MAX_STROKES_PER_SKETCH &&
    totalPoints <= SKETCH_MAX_POINTS &&
    near(cur.x, last.x) &&
    near(cur.y, last.y) &&
    near(cur.w, last.w) &&
    near(cur.h, last.h) &&
    nearRect(stroke, last, SKETCH_JOIN_DIST);

  if (joinable && last && cur && cur.kind === 'sketch') {
    if (!canEdit()) return;
    const strokes = [...last.strokes, stroke];
    const lay = layoutStrokes(strokes, SKETCH_PAD, SKETCH_MIN_W, SKETCH_MIN_H);
    updateItem(last.id, {
      x: lay.x,
      y: lay.y,
      w: lay.w,
      h: lay.h,
      data: { ...cur.data, points: lay.strokes[0], strokes: lay.strokes, box: [lay.w, lay.h] },
    });
    lastSketch = { id: last.id, strokes, x: lay.x, y: lay.y, w: lay.w, h: lay.h, at: now };
    return;
  }

  const lay = layoutStrokes([stroke], SKETCH_PAD, SKETCH_MIN_W, SKETCH_MIN_H);
  const id = addItem(
    {
      kind: 'sketch',
      x: lay.x,
      y: lay.y,
      w: lay.w,
      h: lay.h,
      data: { points: lay.strokes[0], strokes: lay.strokes, box: [lay.w, lay.h] },
    } as ItemDraft,
    { select: false, avoidStacking: false },
  );
  if (!id) return;
  lastSketch = { id, strokes: [stroke], x: lay.x, y: lay.y, w: lay.w, h: lay.h, at: now };
  useBrushPrefs.getState().setHintFor(id);
}

/** Does the stroke touch the sketch's box (grown by `dist`)? */
function nearRect(stroke: Point[], r: { x: number; y: number; w: number; h: number }, dist: number): boolean {
  const l = r.x - r.w / 2 - dist;
  const t = r.y - r.h / 2 - dist;
  const rr = r.x + r.w / 2 + dist;
  const b = r.y + r.h / 2 + dist;
  return stroke.some(([x, y]) => x >= l && x <= rr && y >= t && y <= b);
}

function finishBrush(brush: BrushId, stroke: Point[]) {
  const { def, swatch, size } = resolvePrefs(brush);
  const p = def.pad(size);
  const pad: Pad = { l: p, t: p, r: p, b: p };
  const lay = layoutStrokes([stroke], pad);
  const box: [number, number] = [lay.w, lay.h];
  const frame = { x: lay.x, y: lay.y, w: lay.w, h: lay.h };
  let draft: ItemDraft;
  const style = lightStyle(brush);
  if (style) {
    // The classic string stores no style (as before); fairy and LED lights name theirs.
    const data = { points: lay.strokes[0], colors: swatch.bulbs ?? [swatch.color], twinkle: true, ...(style === 'string' ? {} : { style }), box };
    draft = { kind: 'lights', ...frame, data } as ItemDraft;
  } else {
    draft = {
      kind: 'brush',
      ...frame,
      data: { brush: brush as BrushName, color: swatch.color, size, points: lay.strokes[0], box },
    } as ItemDraft;
  }
  // Not selected: the next stroke can follow straight away. New things land in Front, above the base art.
  addItem(draft, { select: false, avoidStacking: false });
}

/** `forced` = a fixed brush (the Magic pen tab); otherwise the brush picked in the Brushes tab. */
export function createBrushTool(forced?: BrushId): SceneTool {
  let pts: Point[] = [];
  let brush: BrushId = 'snow';
  let startedAt = 0;
  let down = false;

  const push = (p: StagePoint, force = false) => {
    const [x, y] = clampToStage(p.x, p.y);
    const last = pts[pts.length - 1];
    if (last && !force && Math.hypot(x - last[0], y - last[1]) < MIN_STEP) return;
    if (last && last[0] === x && last[1] === y) return;
    if (pts.length >= MAX_RAW) return;
    pts.push([x, y]);
    useLiveStroke.setState({ stroke: { brush, points: pts.slice() } });
  };

  const clear = () => {
    down = false;
    pts = [];
    useLiveStroke.setState({ stroke: null });
  };

  return {
    id: forced ?? 'brushes',
    cursor: 'crosshair',
    onStart(p) {
      brush = forced ?? paintBrush(useBrushPrefs.getState().brush);
      pts = [];
      down = true;
      startedAt = Date.now();
      push(p, true);
    },
    onMove(p) {
      if (down) push(p);
    },
    onEnd(p) {
      if (!down) return;
      push(p);
      const raw = pts;
      const b = brush;
      clear();
      if (raw.length < 2 || pathLength(raw) < MIN_STROKE) return;
      const stroke = simplifyStroke(raw, EPSILON, MAX_POINTS_PER_STROKE);
      if (b === 'pen') finishSketch(stroke, startedAt);
      else finishBrush(b, stroke);
    },
    onCancel: clear,
    Overlay: LiveStroke,
  };
}
