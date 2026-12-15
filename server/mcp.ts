// MCP server (docs/spec/architecture.md): POST /mcp/:key, stateless Streamable HTTP.
// Also serves GET /api/scenes/:id/prompt (the "Copy AI prompt" text, built in agent-text.ts).
import vm from 'node:vm';
import type { Express, NextFunction, Request, Response } from 'express';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import {
  EFFECTS,
  EffectSchema,
  LAYERS,
  MAX_CODE_BYTES,
  MAX_EFFECTS,
  MAX_ITEMS_PER_SCENE,
  MAX_ITEM_SIZE,
  MAX_NAME_CHARS,
  MAX_TILT,
  MAX_TIXY_EXPR_CHARS,
  STAGE_H,
  STAGE_W,
  TIXY_SHAPES,
  defaultLayerFor,
  findAnchor,
  resolveAt,
} from '@shared';
import type { At, BaseScene, Effect, Item, ItemPatch, Layer, Op, OpResult, Scene } from '@shared';
import {
  GUIDE_TOPICS,
  INSTRUCTIONS,
  PROMPT_TYPES,
  buildPrompt,
  countAtAnchor,
  guide,
  itemName,
  nearestAnchor,
} from './agent-text';
import type { PromptType } from './agent-text';
import { getBase, getSticker, searchStickers, listStickers, stickerAspect, svgAspect } from './content';
import { RateLimitedError, applyOps, getScene, getSceneByKey, getSceneItems, newItemId, nextZ, touchAgent } from './ops';
import { editingOpen, getPickedLayer, getVoteState, requireSceneKey } from './state';
import { sanitizeSvg } from './svg-sanitize';

// ---------- small helpers ----------

type ToolResult = { content: { type: 'text'; text: string }[]; isError?: boolean };

const ok = (summary: string, data?: unknown): ToolResult => ({
  content: [{ type: 'text', text: data === undefined ? summary : `${summary}\n${JSON.stringify(data)}` }],
});
const fail = (message: string): ToolResult => ({ content: [{ type: 'text', text: message }], isError: true });

class ToolError extends Error {}
const bad = (message: string): never => {
  throw new ToolError(message);
};

const r1 = (n: number) => Math.round(n * 10) / 10;

// ---------- schemas ----------

const AtSchema = z
  .union([
    z.string().describe('Anchor name, e.g. "roof_left"'),
    z.object({
      anchor: z.string().describe('Anchor name'),
      dx: z.number().optional().describe('Shift right in stage px (negative = left)'),
      dy: z.number().optional().describe('Shift down in stage px (negative = up)'),
    }),
    z.object({ x: z.number(), y: z.number() }).describe('Absolute stage coordinates of the item CENTRE'),
  ])
  .describe(
    'Where to put the item: an anchor name from get_my_scene (e.g. "roof_left"), {anchor, dx, dy} (anchor plus a pixel shift), or {x, y} (absolute centre on the 1920x1080 stage). A surface anchor (roof, ground) puts the item\'s bottom centre on the anchor point; an area anchor (sky) centres the item in the area.',
  );

const effectsField = z
  .array(EffectSchema)
  .max(MAX_EFFECTS)
  .optional()
  .describe(`Simple whole-item animations: ${EFFECTS.join(', ')}.`);
const layerField = z
  .enum(LAYERS)
  .optional()
  .describe('Layer, back to front: sky, back, middle, front. Default: the layer the user picked in the Layers tab (get_my_scene -> userPickedLayer) if they picked one, else the layer of the anchor, else middle. Pass it to override.');
const nameField = z.string().min(1).max(MAX_NAME_CHARS).describe('Short name of the item, e.g. "Twinkling bauble"');
const tiltXField = z
  .number()
  .min(-180)
  .max(180)
  .optional()
  .describe(`3D lean back/forward in degrees (-${MAX_TILT}..${MAX_TILT}, larger values are clamped; 0 = flat): positive tips the top edge away from the viewer (a sign leaning back, a rug on the floor at ~60), negative tips it forward. Drawn with perspective.`);
const tiltYField = z
  .number()
  .min(-180)
  .max(180)
  .optional()
  .describe(`3D turn left/right in degrees (-${MAX_TILT}..${MAX_TILT}, clamped; 0 = flat): positive swings the right edge away from the viewer (like a door opening), negative the left edge.`);
/** Agent tilt input -> stored value (clamped, rounded, 0 when flat). */
const tiltValue = (v: number) => Math.round(Math.max(-MAX_TILT, Math.min(MAX_TILT, v)) * 10) / 10;
/** Tilt fields for a new item (only the non-zero ones). */
function tiltOf(a: { tiltX?: number; tiltY?: number }): { tiltX?: number; tiltY?: number } {
  const x = a.tiltX === undefined ? 0 : tiltValue(a.tiltX);
  const y = a.tiltY === undefined ? 0 : tiltValue(a.tiltY);
  return { ...(x ? { tiltX: x } : {}), ...(y ? { tiltY: y } : {}) };
}
const sizeField = (what: string) => z.number().min(4).max(MAX_ITEM_SIZE).describe(what);

/** `at` as the agent may have sent it: some clients send objects as JSON strings. */
function normaliseAt(at: unknown): At {
  if (typeof at === 'string') {
    const s = at.trim();
    if (s.startsWith('{')) {
      try {
        return normaliseAt(JSON.parse(s));
      } catch {
        /* fall through: treat as an anchor name */
      }
    }
    return s;
  }
  return at as At;
}

// ---------- compile checks (never run user code) ----------

function syntaxMessage(e: unknown, lineOffset = 0): string {
  const err = e as Error;
  const stack = String(err.stack ?? '');
  const m = /^item\.js:(\d+)\n(.*)\n/m.exec(stack);
  const msg = err.message;
  if (m) return `Syntax error at line ${Math.max(1, Number(m[1]) - lineOffset)}: ${msg} (near: ${m[2].trim().slice(0, 100)})`;
  return `Syntax error: ${msg}`;
}

/** Compile-only check of a `draw` program. Returns an error message or null. */
export function checkCode(code: string): string | null {
  const bytes = Buffer.byteLength(code, 'utf8');
  if (bytes > MAX_CODE_BYTES) return `Code is ${bytes} bytes, the limit is ${MAX_CODE_BYTES}.`;
  if (!code.trim()) return 'Code is empty.';
  try {
    new vm.Script(`${code}\n;typeof draw`, { filename: 'item.js' });
  } catch (e) {
    const hint = /\b(import|export)\b/.test(code) ? ' Do not use import/export: write plain top-level code and function draw(ctx, t, w, h).' : '';
    return syntaxMessage(e) + hint;
  }
  if (!/\bfunction\s+draw\b|\b(?:const|let|var)\s+draw\b|(?:^|[^.\w])draw\s*=[^=]/m.test(code)) {
    return 'The code must define function draw(ctx, t, w, h). See get_guide topic "code".';
  }
  return null;
}

/** Compile-only check of a tixy expression. Returns an error message or null. */
export function checkTixy(expr: string): string | null {
  if (!expr.trim()) return 'Expression is empty.';
  if (expr.length > MAX_TIXY_EXPR_CHARS) return `Expression is ${expr.length} characters, the limit is ${MAX_TIXY_EXPR_CHARS}.`;
  if (/^\s*(\(?\s*t\s*(,\s*\w+\s*)*\)?\s*=>|function\b)/.test(expr)) {
    return 'Give only the expression body (it uses t, i, x, y directly), not a function or arrow function. Example: sin(t + x/3) * cos(y/3 + t).';
  }
  try {
    new vm.Script(`(function (t, i, x, y) { with (Math) { return (\n${expr}\n); } })`, { filename: 'item.js' });
  } catch (e) {
    return `Syntax error in the expression: ${(e as Error).message}. It must be ONE expression using t, i, x, y (Math functions are in scope), e.g. sin(t + x/3). See get_guide topic "tixy".`;
  }
  return null;
}

// ---------- the per-request server ----------

interface Ctx { scene: Scene; base: BaseScene | undefined; items: Item[] }

function ctxFor(sceneId: string): Ctx {
  const scene = getScene(sceneId);
  if (!scene) return bad('This scene no longer exists. Ask the user to rejoin and reconnect the MCP URL.');
  return { scene, base: getBase(scene.baseId), items: getSceneItems(sceneId) };
}

function describeItem(it: Item, base: BaseScene | undefined) {
  const near = base ? nearestAnchor(it, base.anchors)?.name : undefined;
  return {
    id: it.id,
    kind: it.kind,
    name: itemName(it),
    layer: it.layer,
    z: it.z,
    x: r1(it.x),
    y: r1(it.y),
    w: r1(it.w),
    h: r1(it.h),
    rot: it.rot,
    ...(it.tiltX ? { tiltX: it.tiltX } : {}),
    ...(it.tiltY ? { tiltY: it.tiltY } : {}),
    effects: it.effects,
    ...(it.status ? { status: it.status } : {}),
    ...(near ? { near } : {}),
  };
}

/** Where an item of `size` goes, and on which layer. */
function place(
  c: Ctx,
  atIn: unknown,
  size: { w: number; h: number },
  layer?: Layer,
  ignoreId?: string,
): { x: number; y: number; layer: Layer; anchor?: string } {
  // Explicit layer > the layer the user picked in the Layers tab > the anchor's layer > middle.
  const at = normaliseAt(atIn);
  const base = c.base ?? { anchors: [] };
  const anchorName = typeof at === 'string' ? at : 'anchor' in at ? at.anchor : undefined;
  const anchor = anchorName ? findAnchor(base, anchorName) : undefined;
  let count = 0;
  if (anchor && (typeof at === 'string' || ('anchor' in at && at.dx === undefined && at.dy === undefined))) {
    count = countAtAnchor(ignoreId ? c.items.filter((i) => i.id !== ignoreId) : c.items, anchor);
  }
  let pos;
  try {
    pos = resolveAt(at, base, size, count);
  } catch (e) {
    const extra = c.base ? '' : ' (the user has not picked a base scene yet, so there are no anchors: use {x, y})';
    return bad(`${(e as Error).message}${extra}`);
  }
  return { ...pos, layer: layer ?? getPickedLayer(c.scene.id) ?? defaultLayerFor(at, base), ...(anchor ? { anchor: anchor.name } : {}) };
}

function fitSize(w: number, h: number): { w: number; h: number } {
  const k = Math.min(1, MAX_ITEM_SIZE / Math.max(w, h));
  return { w: Math.max(4, w * k), h: Math.max(4, h * k) };
}

function explain(result: OpResult | undefined): string {
  const e = result?.error ?? 'unknown error';
  if (e === 'too_many_items') return `The scene is full (${MAX_ITEMS_PER_SCENE} items). Delete something with delete_item first.`;
  if (e === 'too_much_data') return 'The scene has too much drawing/code data. Delete some brush, lights, sketch or code items first.';
  if (e === 'too_much_svg') return 'The scene has too much SVG data (3 MB limit). Delete or simplify some svg items first.';
  if (e === 'not_found') return 'No item with that id in this scene. Call get_my_scene to see the ids.';
  if (e === 'deleted') return 'That item was deleted (probably by the user). Call get_my_scene to see what is there now.';
  if (e.startsWith('svg:')) return `SVG rejected: ${e.slice(4).trim()}`;
  return `The server rejected the change: ${e}`;
}

/** Applies ops after the "editing paused" check. Returns the results, or throws ToolError. */
function commit(sceneId: string, ops: Op[]): OpResult[] {
  if (!editingOpen()) {
    return bad(`Editing is paused while voting is open (state: ${getVoteState()}). Try again after the admin reopens editing.`);
  }
  try {
    const res = applyOps(sceneId, ops, { source: 'mcp' });
    for (const r of res.results) if (!r.ok) bad(explain(r));
    return res.results;
  } catch (e) {
    if (e instanceof ToolError) throw e;
    if (e instanceof RateLimitedError) {
      return bad(`Slow down: this scene is getting too many changes. Wait about ${Math.max(1, Math.ceil(e.retryAfterMs / 1000))} s and try again, and batch several changes into one call where you can.`);
    }
    if ((e as Error).message === 'scene_not_found') return bad('This scene no longer exists.');
    throw e;
  }
}

const opId = () => `mcp-${newItemId()}`;

function baseItem(
  c: Ctx,
  id: string,
  p: { x: number; y: number; layer: Layer },
  size: { w: number; h: number },
  effects: Effect[] | undefined,
  tilt: { tiltX?: number; tiltY?: number } = {},
) {
  return {
    id,
    layer: p.layer,
    z: nextZ(c.scene.id, p.layer),
    x: r1(p.x),
    y: r1(p.y),
    w: r1(size.w),
    h: r1(size.h),
    rot: 0,
    flip: false,
    ...tiltOf(tilt),
    effects: effects ?? [],
  };
}

function checkSvg(svg: string): { aspect: number; warnings: string[] } {
  const res = sanitizeSvg(svg);
  if (!res.ok) {
    return bad(`SVG rejected: ${res.errors.join('; ')}. Fix it and try again (see get_guide topic "svg").`);
  }
  return { aspect: svgAspect(res.svg) ?? 1, warnings: res.warnings };
}

function addedSummary(kind: string, name: string, id: string, p: { x: number; y: number; layer: Layer; anchor?: string }, s: { w: number; h: number }): string {
  return `Added ${kind} "${name}" (id ${id}) ${p.anchor ? `at ${p.anchor}, ` : ''}centre (${r1(p.x)}, ${r1(p.y)}), ${r1(s.w)} x ${r1(s.h)} px, layer ${p.layer}.`;
}

type SketchItem = Extract<Item, { kind: 'sketch' }>;

/** Every stroke of a sketch (multi-stroke sketches keep them in `strokes`; `points` is the first stroke). */
function strokesOf(d: SketchItem['data']): (readonly (readonly [number, number])[])[] {
  return d.strokes?.length ? d.strokes : d.points.length ? [d.points] : [];
}

/**
 * All strokes as one SVG path `d` (one subpath per stroke) in item-local coordinates: origin = top-left of the item,
 * viewBox "0 0 w h". Points are stored in `data.box`; the renderer stretches that box to the item's w x h (the same
 * mapping is applied here; identical unless the user resized the sketch out of proportion).
 */
function sketchPathD(s: SketchItem): string {
  const bw = s.data.box?.[0] || s.w || 1;
  const bh = s.data.box?.[1] || s.h || 1;
  const kx = s.w / bw;
  const ky = s.h / bh;
  return strokesOf(s.data)
    .map((st) => st.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${r1(x * kx)} ${r1(y * ky)}`).join(' '))
    .join(' ');
}

const UPDATABLE_NOTE =
  'Only the fields you pass change. If you pass only width (or only height), the other follows the aspect ratio.';

export function buildServer(sceneId: string): McpServer {
  const server = new McpServer(
    { name: 'christmas-screensaver', version: '1.0.0' },
    { instructions: INSTRUCTIONS },
  );

  function tool<S extends z.ZodRawShape>(
    name: string,
    description: string,
    shape: S,
    readOnly: boolean,
    handler: (args: z.infer<z.ZodObject<S>>, c: Ctx) => ToolResult,
  ): void {
    server.registerTool(
      name,
      { description, inputSchema: shape, annotations: { readOnlyHint: readOnly, openWorldHint: false, destructiveHint: name === 'delete_item' || name === 'replace_sketch' } },
      (async (args: z.infer<z.ZodObject<S>>) => {
        try {
          touchAgent(sceneId);
          return handler(args, ctxFor(sceneId));
        } catch (e) {
          if (e instanceof ToolError) return fail(e.message);
          console.error(`[mcp] tool ${name} failed:`, e);
          return fail(`Internal error in ${name}: ${(e as Error).message}`);
        }
      }) as never,
    );
  }

  // ---- reading ----

  tool(
    'get_my_scene',
    'CALL THIS FIRST. Returns the user\'s nickname, the base scene (description, palette), the named anchors you can place things at (name, kind surface|area, geometry, layer, note), the layers (and userPickedLayer: the layer the user picked in the editor, used as the default for new items), every item already in the scene (id, kind, name, layer, box, effects, runtime status such as "error: ..." for code/tixy) and whether editing is open (it is paused while voting is open). Stage: 1920x1080 px, origin top-left, item x,y = centre. A snapshot image is not available.',
    { include_snapshot: z.boolean().optional().describe('Not supported (no snapshot image is available); ignored.') },
    true,
    (_a, c) => {
      const open = editingOpen();
      const data = {
        nickname: c.scene.nickname,
        stage: { w: STAGE_W, h: STAGE_H, origin: 'top-left', itemXY: 'centre' },
        layers: [...LAYERS],
        userPickedLayer: getPickedLayer(c.scene.id),
        base: c.base ? { id: c.base.id, name: c.base.name, description: c.base.description, palette: c.base.palette } : null,
        anchors: (c.base?.anchors ?? []).map((a) => ({ name: a.name, kind: a.kind, x: a.x, y: a.y, w: a.w, h: a.h, layer: a.layer, note: a.note })),
        anchorSemantics: 'surface: (x,y) is where the item\'s bottom centre sits, w = usable width, h = suggested max item height. area: (x,y) is the centre of a w x h box.',
        items: c.items.map((it) => describeItem(it, c.base)),
        itemCount: c.items.length,
        itemLimit: MAX_ITEMS_PER_SCENE,
        voteState: getVoteState(),
        editingOpen: open,
        snapshot: 'not available',
      };
      const hint = c.base ? '' : ' The user has not picked a base scene yet: no anchors, use {x, y} placement.';
      return ok(
        `Scene of "${c.scene.nickname}": ${c.base ? `base "${c.base.name}"` : 'no base scene'}, ${c.items.length}/${MAX_ITEMS_PER_SCENE} items, ${(c.base?.anchors ?? []).length} anchors, editing ${open ? 'open' : 'PAUSED (voting)'}.${hint}`,
        data,
      );
    },
  );

  tool(
    'get_guide',
    'Longer how-to with a concrete example. Topics: style (house look and palette), svg (rules and a twinkling bauble example), code (function draw(ctx, t, w, h) canvas animation, falling snow example), tixy (one-expression LED panel, examples), placement (anchors, surface vs area, at, layers, sizes).',
    { topic: z.enum(GUIDE_TOPICS).describe('style | svg | code | tixy | placement') },
    true,
    ({ topic }) => ok(guide(topic)),
  );

  tool(
    'list_stickers',
    'List the ready-made sticker library (id, name, tags, category, default width). Stickers are the quickest way to add something nice; use add_sticker with the id.',
    { query: z.string().optional().describe('Optional search words matched against id, name, tags, category and Slovak words (case and diacritics ignored), e.g. "tree", "animal" or "stromček".') },
    true,
    ({ query }) => {
      const list = searchStickers(query).map((s) => ({ id: s.id, name: s.name, tags: s.tags, category: s.category, defaultWidth: s.defaultWidth }));
      const total = listStickers().length;
      if (!list.length) {
        return ok(total ? `No sticker matches "${query}". Call list_stickers without a query to see all ${total}.` : 'The sticker library is empty right now. Use add_svg to make your own pictures.', []);
      }
      return ok(`${list.length} sticker${list.length === 1 ? '' : 's'}${query ? ` matching "${query}"` : ''}.`, list);
    },
  );

  // ---- adding ----

  tool(
    'add_sticker',
    'Add a library sticker (see list_stickers) to the scene. Place it with `at` (anchor name like "roof_left", {anchor,dx,dy} or {x,y}). Surface anchors put the sticker\'s bottom centre on the point. Repeated stickers at one anchor are spread out automatically. Not available while voting is open.',
    {
      sticker: z.string().describe('Sticker id from list_stickers, e.g. "tree"'),
      at: AtSchema,
      width: sizeField('Width in stage px. Default: the sticker\'s default width. Height follows its aspect ratio.').optional(),
      layer: layerField,
      effects: effectsField,
      tiltX: tiltXField,
      tiltY: tiltYField,
    },
    false,
    (a, c) => {
      const s = getSticker(a.sticker);
      if (!s) {
        const all = listStickers();
        const q = a.sticker.toLowerCase();
        const close = all.filter((x) => x.id.includes(q) || q.includes(x.id) || x.tags.some((t) => t.includes(q))).slice(0, 8);
        if (all.length) {
          return bad(
            `Unknown sticker "${a.sticker}". ${close.length ? `Did you mean: ${close.map((x) => x.id).join(', ')}? ` : ''}Valid ids: ${all.map((x) => x.id).join(', ')}.`,
          );
        }
        return bad('The sticker library is empty right now. Use add_svg to make your own picture.');
      }
      const w = a.width ?? s.defaultWidth;
      const size = fitSize(w, w / stickerAspect(s.id));
      const p = place(c, a.at, size, a.layer);
      const id = newItemId();
      commit(sceneId, [{ opId: opId(), type: 'put', item: { ...baseItem(c, id, p, size, a.effects, a), kind: 'sticker', data: { sticker: s.id } } }]);
      return ok(addedSummary('sticker', s.name, id, p, size), { id, x: r1(p.x), y: r1(p.y), w: r1(size.w), h: r1(size.h), layer: p.layer });
    },
  );

  tool(
    'add_svg',
    `Add your own SVG picture. Height follows the SVG's viewBox aspect ratio. Style: flat, chunky, toy-like, solid fills, house palette (red #D7322A, yellow #FFC531, green #187A43/#2FA36B, white #FFFFFF, blue #3A86E8/#6CB8F5, brown #8A5A2B), no outlines thinner than 4 px, cute, no text unless asked. Rules: <svg> root with viewBox, <= 150 KB, no scripts, no external references; SMIL/CSS animation welcome. See get_guide "svg". Not available while voting is open.`,
    {
      svg: z.string().describe('Complete SVG markup, starting with <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 W H">'),
      name: nameField,
      at: AtSchema,
      width: sizeField('Width in stage px (e.g. 100 for a bauble, 250 for a tree); height follows the viewBox aspect ratio.'),
      layer: layerField,
      effects: effectsField,
      tiltX: tiltXField,
      tiltY: tiltYField,
    },
    false,
    (a, c) => {
      const { aspect, warnings } = checkSvg(a.svg);
      const size = fitSize(a.width, a.width / aspect);
      const p = place(c, a.at, size, a.layer);
      const id = newItemId();
      const results = commit(sceneId, [
        { opId: opId(), type: 'put', item: { ...baseItem(c, id, p, size, a.effects, a), kind: 'svg', data: { name: a.name, svgRev: 0, svg: a.svg } } },
      ]);
      const w = [...warnings, ...(results[0]?.warnings ?? [])];
      return ok(
        addedSummary('svg', a.name, id, p, size) + (w.length ? ` Sanitiser notes: ${[...new Set(w)].join('; ')}.` : ''),
        { id, x: r1(p.x), y: r1(p.y), w: r1(size.w), h: r1(size.h), layer: p.layer, svgRev: results[0]?.svgRev },
      );
    },
  );

  tool(
    'add_code',
    `Add a small animated canvas program. It must define function draw(ctx, t, w, h): ctx = 2D context, t = seconds, w/h = canvas size in px (item box, max 960x540); transparent canvas cleared every frame; top-level code runs once (state lives there). Helpers in scope: lerp, ease, spring, loop, noise, rand(seed), TAU, PALETTE. No network/DOM/import. Max ${MAX_CODE_BYTES} bytes. The code is only syntax-checked when added; runtime errors show up as item status in get_my_scene. See get_guide "code". Not available while voting is open.`,
    {
      code: z.string().describe('JavaScript source defining function draw(ctx, t, w, h)'),
      name: nameField,
      at: AtSchema,
      width: sizeField('Item width in stage px (also the canvas width, at most 960 px are rendered)'),
      height: sizeField('Item height in stage px'),
      layer: layerField,
      tiltX: tiltXField,
      tiltY: tiltYField,
    },
    false,
    (a, c) => {
      const problem = checkCode(a.code);
      if (problem) return bad(`Code rejected: ${problem}`);
      const size = fitSize(a.width, a.height);
      const p = place(c, a.at, size, a.layer);
      const id = newItemId();
      commit(sceneId, [{ opId: opId(), type: 'put', item: { ...baseItem(c, id, p, size, undefined, a), kind: 'code', data: { name: a.name, code: a.code } } }]);
      return ok(addedSummary('code', a.name, id, p, size) + ' It compiles; call get_my_scene later to see its runtime status.', { id, x: r1(p.x), y: r1(p.y), w: r1(size.w), h: r1(size.h), layer: p.layer });
    },
  );

  tool(
    'add_tixy',
    `Add a tixy: an LED-panel animation driven by ONE expression evaluated per cell, with t = seconds, i = index, x = column, y = row and all Math functions in scope (e.g. sin(t + x/3)). Give only the expression, not a function. Return value: a number (size 0..1 and sign picks the colour: positive = colors[0], negative = colors[1]), a colour string, an emoji, or {size, color, shape}. Example (falling snow): (t*(2+x%3) - y + 16 + x*x*7) % 16 < 1 ? .7 : 0. Max ${MAX_TIXY_EXPR_CHARS} chars. Only syntax-checked when added. See get_guide "tixy". Not available while voting is open.`,
    {
      expr: z.string().describe('The expression, e.g. "sin(t + x/3) * cos(y/3 + t)"'),
      name: nameField,
      at: AtSchema,
      width: sizeField('Item width in stage px'),
      height: sizeField('Item height in stage px'),
      cols: z.number().int().min(1).max(64).optional().describe('Grid columns, default 16'),
      rows: z.number().int().min(1).max(64).optional().describe('Grid rows, default 16'),
      shape: z.enum(TIXY_SHAPES).optional().describe('Cell shape, default dot'),
      colors: z.array(z.string().min(1).max(64)).length(2).optional().describe('[positive colour, negative colour], default ["#FFFFFF", "#D7322A"]'),
      layer: layerField,
      tiltX: tiltXField,
      tiltY: tiltYField,
    },
    false,
    (a, c) => {
      const problem = checkTixy(a.expr);
      if (problem) return bad(`Expression rejected: ${problem}`);
      const size = fitSize(a.width, a.height);
      const p = place(c, a.at, size, a.layer);
      const id = newItemId();
      const colors: [string, string] = a.colors ? [a.colors[0], a.colors[1]] : ['#FFFFFF', '#D7322A'];
      commit(sceneId, [
        {
          opId: opId(),
          type: 'put',
          item: { ...baseItem(c, id, p, size, undefined, a), kind: 'tixy', data: { name: a.name, expr: a.expr, cols: a.cols ?? 16, rows: a.rows ?? 16, shape: a.shape ?? 'dot', colors } },
        },
      ]);
      return ok(addedSummary('tixy', a.name, id, p, size), { id, x: r1(p.x), y: r1(p.y), w: r1(size.w), h: r1(size.h), layer: p.layer });
    },
  );

  // ---- changing ----

  tool(
    'update_item',
    `Change an item you (or the user) added: move (at, or x/y of the centre), resize (width/height), rot, 3D tilt (tiltX lean back, tiltY turn; 0 = flat again), layer, effects, order (z, bring_to_front), name, and the content: svg (svg items), code (code items), expr/cols/rows/shape/colors (tixy items). ${UPDATABLE_NOTE} Moving with \`at\` uses the item's current size and, if you also pass layer, the new layer. Not available while voting is open.`,
    {
      id: z.string().describe('Item id from get_my_scene'),
      at: AtSchema.optional(),
      x: z.number().optional().describe('New centre x (stage px)'),
      y: z.number().optional().describe('New centre y (stage px)'),
      width: sizeField('New width. If height is not given it follows the current aspect ratio.').optional(),
      height: sizeField('New height. If width is not given it follows the current aspect ratio.').optional(),
      rot: z.number().min(-3600).max(3600).optional().describe('Rotation in degrees'),
      flip: z.boolean().optional().describe('Mirror horizontally'),
      tiltX: tiltXField,
      tiltY: tiltYField,
      layer: layerField,
      effects: effectsField,
      z: z.number().optional().describe('Order inside the layer (higher = in front)'),
      bring_to_front: z.boolean().optional().describe('Move in front of everything else in its layer'),
      name: nameField.optional(),
      svg: z.string().optional().describe('New SVG markup (svg items only). The box stays; pass width/height to resize.'),
      code: z.string().optional().describe('New source (code items only)'),
      expr: z.string().optional().describe('New expression (tixy items only)'),
      cols: z.number().int().min(1).max(64).optional().describe('tixy columns'),
      rows: z.number().int().min(1).max(64).optional().describe('tixy rows'),
      shape: z.enum(TIXY_SHAPES).optional().describe('tixy cell shape'),
      colors: z.array(z.string().min(1).max(64)).length(2).optional().describe('tixy [positive, negative] colours'),
    },
    false,
    (a, c) => {
      const cur = c.items.find((i) => i.id === a.id);
      if (!cur) return bad(`No item with id "${a.id}" in this scene. Call get_my_scene to see the ids.`);
      const f: ItemPatch = {};

      // size
      let w = cur.w;
      let h = cur.h;
      if (a.width !== undefined || a.height !== undefined) {
        if (a.width !== undefined && a.height !== undefined) {
          w = a.width;
          h = a.height;
        } else if (a.width !== undefined) {
          w = a.width;
          h = cur.w > 0 ? (a.width * cur.h) / cur.w : a.width;
        } else {
          h = a.height!;
          w = cur.h > 0 ? (a.height! * cur.w) / cur.h : a.height!;
        }
        ({ w, h } = fitSize(w, h));
        f.w = r1(w);
        f.h = r1(h);
      }
      if (a.layer !== undefined && a.layer !== cur.layer) f.layer = a.layer;
      const layer = a.layer ?? cur.layer;

      // position
      if (a.at !== undefined) {
        const p = place(c, a.at, { w, h }, layer, cur.id);
        f.x = r1(p.x);
        f.y = r1(p.y);
      }
      if (a.x !== undefined) f.x = a.x;
      if (a.y !== undefined) f.y = a.y;
      if (a.rot !== undefined) f.rot = a.rot;
      if (a.flip !== undefined) f.flip = a.flip;
      if (a.tiltX !== undefined) f.tiltX = tiltValue(a.tiltX);
      if (a.tiltY !== undefined) f.tiltY = tiltValue(a.tiltY);
      if (a.effects !== undefined) f.effects = a.effects as Effect[];
      if (a.z !== undefined) f.z = a.z;
      else if (a.bring_to_front || f.layer) f.z = nextZ(sceneId, layer);

      // content
      const wrongKind = (what: string, kinds: string) =>
        bad(`Item "${a.id}" is a ${cur.kind} item; ${what} only applies to ${kinds} items.`);
      let svgNote = '';
      if (a.svg !== undefined) {
        if (cur.kind !== 'svg') return wrongKind('svg', 'svg');
        checkSvg(a.svg);
        f.data = { name: a.name ?? cur.data.name, svgRev: cur.data.svgRev, svg: a.svg };
        svgNote = ' New picture applied.';
      } else if (a.name !== undefined) {
        if (cur.kind === 'svg' || cur.kind === 'code' || cur.kind === 'tixy') f.data = { ...cur.data, name: a.name } as typeof cur.data;
        else return wrongKind('name', 'svg, code and tixy');
      }
      if (a.code !== undefined) {
        if (cur.kind !== 'code') return wrongKind('code', 'code');
        const problem = checkCode(a.code);
        if (problem) return bad(`Code rejected: ${problem}`);
        f.data = { name: a.name ?? cur.data.name, code: a.code };
        f.status = null;
      }
      if (a.expr !== undefined || a.cols !== undefined || a.rows !== undefined || a.shape !== undefined || a.colors !== undefined) {
        if (cur.kind !== 'tixy') return wrongKind('expr/cols/rows/shape/colors', 'tixy');
        if (a.expr !== undefined) {
          const problem = checkTixy(a.expr);
          if (problem) return bad(`Expression rejected: ${problem}`);
        }
        f.data = {
          ...cur.data,
          name: a.name ?? cur.data.name,
          expr: a.expr ?? cur.data.expr,
          cols: a.cols ?? cur.data.cols,
          rows: a.rows ?? cur.data.rows,
          shape: a.shape ?? cur.data.shape,
          colors: a.colors ? [a.colors[0], a.colors[1]] : cur.data.colors,
        };
        if (a.expr !== undefined) f.status = null;
      }

      if (!Object.keys(f).length) return bad('Nothing to change: pass at least one field besides id.');
      const results = commit(sceneId, [{ opId: opId(), type: 'patch', id: a.id, fields: f }]);
      const changed = Object.keys(f).filter((k) => k !== 'status');
      return ok(`Updated ${cur.kind} "${itemName(cur)}" (id ${cur.id}): ${changed.join(', ')}.${svgNote}`, {
        id: cur.id,
        changed,
        ...(results[0]?.svgRev !== undefined ? { svgRev: results[0].svgRev } : {}),
      });
    },
  );

  tool(
    'delete_item',
    'Delete an item from the scene by id (from get_my_scene). To fix your own work, prefer update_item. Not available while voting is open.',
    { id: z.string().describe('Item id') },
    false,
    ({ id }, c) => {
      const cur = c.items.find((i) => i.id === id);
      if (!cur) return bad(`No item with id "${id}" in this scene (maybe already deleted). Call get_my_scene to see the ids.`);
      commit(sceneId, [{ opId: opId(), type: 'delete', id }]);
      return ok(`Deleted ${cur.kind} "${itemName(cur)}" (id ${id}). ${c.items.length - 1} items left.`, { id });
    },
  );

  // ---- magic pen sketches ----

  tool(
    'get_sketches',
    'List the user\'s magic-pen sketches: scribbles they drew and want you to turn into a nice picture. Each has an id, its box on the stage, the nearest anchor, an optional hint (what the user says it is) and all its strokes (one or more) as one SVG path `d` (a subpath per stroke) in item-local coordinates (origin = top-left of the box, so use viewBox "0 0 w h"). Redraw each as a proper SVG in the house style that fills the same box, then call replace_sketch.',
    {},
    true,
    (_a, c) => {
      const sketches = c.items.filter((i): i is SketchItem => i.kind === 'sketch');
      if (!sketches.length) return ok('The user has no sketches waiting. (They draw them with the magic pen in the Brushes tab.)', []);
      const out = sketches.map((s) => ({
        id: s.id,
        box: { x: r1(s.x), y: r1(s.y), w: r1(s.w), h: r1(s.h), left: r1(s.x - s.w / 2), top: r1(s.y - s.h / 2) },
        layer: s.layer,
        nearestAnchor: c.base ? (nearestAnchor(s, c.base.anchors)?.name ?? null) : null,
        hint: s.data.hint ?? null,
        viewBox: `0 0 ${r1(s.w)} ${r1(s.h)}`,
        strokeCount: strokesOf(s.data).length,
        pathD: sketchPathD(s),
      }));
      return ok(
        `${out.length} sketch${out.length === 1 ? '' : 'es'}. For each: draw a clean, cute SVG in the house style that fills the same box (use viewBox "0 0 w h" of the sketch, follow the path as a guide for shape and position), then call replace_sketch with the id and the SVG. It keeps the same box and layer.`,
        out,
      );
    },
  );

  tool(
    'replace_sketch',
    'Replace a magic-pen sketch (id from get_sketches) with your SVG. The sketch item becomes an svg item with the same id, box, layer and order, so the picture appears exactly where the user drew. Use viewBox "0 0 w h" from get_sketches (or any viewBox with the same aspect ratio), flat chunky toy style, house palette. Not available while voting is open.',
    {
      id: z.string().describe('Sketch id from get_sketches'),
      svg: z.string().describe('Complete SVG markup'),
      name: nameField.optional().describe('Name for the new picture, default "My drawing"'),
    },
    false,
    (a, c) => {
      const cur = c.items.find((i) => i.id === a.id);
      if (!cur) return bad(`No item with id "${a.id}". Call get_sketches to see the sketches.`);
      if (cur.kind !== 'sketch') return bad(`Item "${a.id}" is a ${cur.kind}, not a sketch. Use update_item with svg to change an svg item.`);
      checkSvg(a.svg);
      const name = a.name ?? (cur.data.hint ? cur.data.hint.slice(0, MAX_NAME_CHARS) : 'My drawing');
      const results = commit(sceneId, [
        {
          opId: opId(),
          type: 'put',
          item: {
            id: cur.id,
            kind: 'svg',
            layer: cur.layer,
            z: cur.z,
            x: cur.x,
            y: cur.y,
            w: cur.w,
            h: cur.h,
            rot: cur.rot,
            flip: cur.flip,
            ...tiltOf(cur),
            effects: cur.effects,
            data: { name, svgRev: 0, svg: a.svg },
          },
        },
      ]);
      return ok(`Replaced the sketch with svg "${name}" (id ${cur.id}) in the same box, layer ${cur.layer}.`, { id: cur.id, svgRev: results[0]?.svgRev });
    },
  );

  return server;
}

// ---------- HTTP ----------

function cors(req: Request, res: Response, next: NextFunction): void {
  res.set({
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'POST, GET, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Accept, Authorization, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID',
    'Access-Control-Expose-Headers': 'Mcp-Session-Id, Mcp-Protocol-Version',
    'Access-Control-Max-Age': '86400',
  });
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
}

const rpcError = (code: number, message: string) => ({ jsonrpc: '2.0', error: { code, message }, id: null });

export function register(app: Express): void {
  app.use('/mcp', cors);

  app.post('/mcp/:key', async (req, res) => {
    const scene = getSceneByKey(String(req.params.key));
    if (!scene) {
      res.status(404).json(rpcError(-32001, 'Unknown scene key (or the scene was removed by the organisers). Copy the MCP URL again from the AI tab of the editor.'));
      return;
    }
    // Be lenient with clients that do not list both media types (the SDK would answer 406).
    const accept = String(req.headers.accept ?? '');
    if (!accept.includes('application/json') || !accept.includes('text/event-stream')) {
      req.headers.accept = 'application/json, text/event-stream';
    }
    const server = buildServer(scene.id);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on('close', () => {
      void transport.close();
      void server.close();
    });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (e) {
      console.error('[mcp] request failed:', e);
      if (!res.headersSent) res.status(500).json(rpcError(-32603, 'Internal server error'));
    }
  });

  // Stateless server: no standalone SSE stream and no sessions to terminate.
  app.all('/mcp/:key', (_req, res) => {
    res.set('Allow', 'POST, OPTIONS').status(405).json(rpcError(-32000, 'Method not allowed. This MCP server is stateless: use POST.'));
  });

  // "Copy AI prompt" for people without an agent (docs/spec/architecture.md).
  app.get('/api/scenes/:id/prompt', requireSceneKey, (req, res) => {
    const type = String(req.query.type ?? 'svg') as PromptType;
    if (!PROMPT_TYPES.includes(type)) {
      res.status(400).json({ error: 'bad_request', message: `type must be one of ${PROMPT_TYPES.join(', ')}` });
      return;
    }
    const id = String(req.params.id);
    const scene = getScene(id);
    if (!scene) {
      res.status(404).json({ error: 'not_found' });
      return;
    }
    res.set('Cache-Control', 'no-store');
    res.json({ prompt: buildPrompt(type, { scene, base: getBase(scene.baseId), items: getSceneItems(id) }) });
  });
}
