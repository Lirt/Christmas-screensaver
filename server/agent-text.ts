// Text for AI agents: MCP server instructions, tool guides and the "Copy AI prompt" text (docs/spec/architecture.md).
// Shared by server/mcp.ts and GET /api/scenes/:id/prompt.
import {
  MAX_CODE_BYTES,
  MAX_ITEMS_PER_SCENE,
  MAX_SVG_BYTES,
  MAX_TIXY_EXPR_CHARS,
  STAGE_H,
  STAGE_W,
} from '@shared';
import type { Anchor, BaseScene, Item, Scene } from '@shared';

const PALETTE_LINE =
  'Palette (style "Toy workshop"): sky blue #3A86E8 / #6CB8F5, moon yellow #FFE27A, snow white #FFFFFF / #E6F6FF, ' +
  'wood brown #8A5A2B, pine green #187A43 / #2FA36B, Christmas red #D7322A (shade #9E1F19), warm yellow #FFC531 ' +
  '(shade #C98F00), bulb colours #FF5A5A #FFE27A #5AE08F, text navy #17325C.';

export const STYLE_RULES = [
  'Flat, chunky, toy-like: solid fills, simple rounded shapes, no gradients unless tiny, no photo realism.',
  `Use the palette: ${PALETTE_LINE.replace(/^Palette \(style "Toy workshop"\): /, '')}`,
  'Add a darker bottom shadow shape to important shapes (a "toy button" look) instead of blurry shadows.',
  'No outline thinner than 4 px (in the item\'s own coordinates, at its final size). Prefer filled shapes to strokes.',
  'Cute and playful, round corners, big friendly eyes if it has a face. Not cyberpunk, not hacker, not realistic.',
  'No text in the picture unless the user asked for it.',
  'A little animation (SMIL <animate>, <animateTransform>, or CSS @keyframes inside <style>) is welcome: twinkle, bob, sway.',
].join('\n- ');

export const INSTRUCTIONS = `You are connected to one person's Christmas scene in the "Christmas screensaver", a web app shown on a projector wall at an IT meetup. Everybody decorates their own scene (a small picture of a Christmas world) on their phone, and you are the user's AI helper: you add stickers, hand-made SVG pictures, tiny canvas programs and tixy LED panels to it. Everything you add appears live on the user's phone and on the wall.

Start with get_my_scene: it tells you the base scene, the named anchors (roof_left, sky, ground, ...) and what is already there. Call get_guide for details (topics: style, svg, code, tixy, placement). If the user asks you to make their sketch (scribble, drawing) nice, call get_sketches and answer each one with replace_sketch.

Stage: 1920 x 1080 px, origin top-left, x to the right, y down. An item's x, y is its CENTRE, w and h its size, rot in degrees (a turn in the picture plane). tiltX / tiltY (degrees, up to 70 either way) lean an item in 3D with perspective: tiltX > 0 tips its top edge back (a sign leaning back, ~60 for a rug lying on the floor), tiltY > 0 swings its right edge back (a door opening). There are 4 layers, back to front: sky, back, middle, front. Place things with \`at\`: an anchor name like "roof_left", {anchor, dx, dy}, or {x, y}. A surface anchor puts the item's bottom centre on the anchor point; an area anchor centres the item in the area.

Style (important): flat, chunky, toy-like, solid fills, the Christmas palette (${PALETTE_LINE.replace(/^Palette \(style "Toy workshop"\): /, '')}), no outlines thinner than 4 px, cute and playful, no text unless the user asks for it.

SVG: at most ${MAX_SVG_BYTES / 1024} KB, root <svg> with a viewBox, no external references (no http links, no <image href> to the web), no scripts or event attributes. SMIL and CSS animation are welcome. Prefer ~10-40 shapes over a huge detailed picture.

Limits: ${MAX_ITEMS_PER_SCENE} items per scene. Editing is paused while voting is open (write tools then return an error); read tools keep working. Use update_item / delete_item to fix your own work instead of piling up copies. Keep answers to the user short and cheerful.`;

// ---------- anchors and items ----------

/** Does the item sit at this anchor? Area: centre inside the box. Surface: bottom centre on the line within the width. */
export function itemAtAnchor(item: Pick<Item, 'x' | 'y' | 'h' | 'kind'>, a: Anchor): boolean {
  if (item.kind === 'brush' || item.kind === 'lights') return false;
  if (a.kind === 'area') {
    return Math.abs(item.x - a.x) <= a.w / 2 && Math.abs(item.y - a.y) <= a.h / 2;
  }
  const bottom = item.y + item.h / 2;
  return Math.abs(item.x - a.x) <= Math.max(a.w / 2, 1) && Math.abs(bottom - a.y) <= 40;
}

/** How many items already sit at `anchor`. Used to spread repeated items (see resolveAt). */
export function countAtAnchor(items: readonly Item[], anchor: Anchor): number {
  return items.reduce((n, it) => n + (itemAtAnchor(it, anchor) ? 1 : 0), 0);
}

export function nearestAnchor(item: Pick<Item, 'x' | 'y' | 'h' | 'kind'>, anchors: readonly Anchor[]): Anchor | undefined {
  const inside = anchors.filter((a) => itemAtAnchor(item, a));
  const pool = inside.length ? inside : [...anchors];
  let best: Anchor | undefined;
  let bestD = Infinity;
  for (const a of pool) {
    const cy = a.kind === 'surface' ? item.y + item.h / 2 : item.y;
    const d = Math.hypot(item.x - a.x, cy - a.y);
    if (d < bestD) {
      bestD = d;
      best = a;
    }
  }
  return best;
}

export function itemName(it: Item): string {
  switch (it.kind) {
    case 'sticker': return it.data.sticker;
    case 'svg':
    case 'code':
    case 'tixy': return it.data.name;
    case 'image': return it.data.name ?? 'image';
    default: return it.kind;
  }
}

const r = (n: number) => Math.round(n * 10) / 10;

export function anchorText(a: Anchor): string {
  const box =
    a.kind === 'surface'
      ? `point (${r(a.x)}, ${r(a.y)}), usable width ${r(a.w)}, suggested max item height ${r(a.h)}`
      : `box centre (${r(a.x)}, ${r(a.y)}), ${r(a.w)} x ${r(a.h)}`;
  return `${a.name} [${a.kind}, layer ${a.layer}] ${box}${a.note ? ` - ${a.note}` : ''}`;
}

export function anchorsList(base: BaseScene | undefined): string {
  if (!base || !base.anchors.length) return '(no anchors: use absolute coordinates {x, y})';
  return base.anchors.map(anchorText).join('\n');
}

/** One line per item, for prompts. */
export function itemsSummary(items: readonly Item[], base: BaseScene | undefined, max = 40): string {
  if (!items.length) return '(nothing yet)';
  const lines = items.slice(-max).map((it) => {
    const near = base ? nearestAnchor(it, base.anchors)?.name : undefined;
    return `- ${it.kind} "${itemName(it)}" on layer ${it.layer}, centre (${r(it.x)}, ${r(it.y)}), ${r(it.w)} x ${r(it.h)}${near ? `, near ${near}` : ''}`;
  });
  if (items.length > max) lines.unshift(`(${items.length - max} older items not listed)`);
  return lines.join('\n');
}

// ---------- guides ----------

export const GUIDE_TOPICS = ['style', 'svg', 'code', 'tixy', 'placement'] as const;
export type GuideTopic = (typeof GUIDE_TOPICS)[number];

const SVG_EXAMPLE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 240">
  <!-- hanger -->
  <path d="M100 6 V40" stroke="#C98F00" stroke-width="5" stroke-linecap="round" fill="none"/>
  <rect x="82" y="36" width="36" height="26" rx="6" fill="#FFC531"/>
  <!-- ball with a darker bottom shadow -->
  <circle cx="100" cy="150" r="76" fill="#9E1F19"/>
  <circle cx="100" cy="142" r="76" fill="#D7322A"/>
  <!-- stripe -->
  <path d="M30 140 Q100 175 170 140 L172 162 Q100 198 28 162 Z" fill="#FFC531"/>
  <!-- shiny highlight that twinkles -->
  <ellipse cx="68" cy="102" rx="14" ry="24" fill="#FFFFFF" transform="rotate(30 68 102)">
    <animate attributeName="opacity" values="0.35;1;0.35" dur="2s" repeatCount="indefinite"/>
  </ellipse>
  <!-- little sparkle star that blinks -->
  <path d="M158 70 l5 13 13 5 -13 5 -5 13 -5 -13 -13 -5 13 -5 z" fill="#FFE27A">
    <animate attributeName="opacity" values="1;0.2;1" dur="1.4s" repeatCount="indefinite"/>
  </path>
</svg>`;

const CODE_EXAMPLE = `// Falling snow. Top-level code runs once (state lives here); draw() runs every frame.
const flakes = Array.from({ length: 70 }, (_, i) => ({
  x: rand(i), y: rand(i + 100), r: 2 + rand(i + 200) * 4, speed: 25 + rand(i + 300) * 45, sway: rand(i + 400) * 6,
}));

function draw(ctx, t, w, h) {
  ctx.fillStyle = '#FFFFFF';
  for (const f of flakes) {
    const y = (f.y * h + t * f.speed) % h;
    const x = f.x * w + Math.sin(t * 1.2 + f.sway) * 14;
    ctx.beginPath();
    ctx.arc(x, y, f.r, 0, TAU);
    ctx.fill();
  }
}`;

export const TIXY_EXAMPLES = [
  { name: 'Falling snow', expr: '(t*(2+x%3) - y + 16 + x*x*7) % 16 < 1 ? .7 : 0' },
  {
    name: 'Tree with blinking baubles and star',
    expr: 'y<2 ? (abs(x-7.5)<1 ? sin(t*5) : 0) : y<13 ? (abs(x-7.5) < y/2 ? (sin(i*7+t*3)>.8 ? -1 : .5) : 0) : abs(x-7.5)<1 ? .5 : 0',
  },
  { name: 'Chasing light string', expr: 'abs(y - 5 - 2*sin(x/2.5)) < .6 ? ((x + floor(t*4)) % 3 ? .4 : -1) : 0' },
];

export function guide(topic: GuideTopic): string {
  switch (topic) {
    case 'style':
      return `STYLE GUIDE ("Toy workshop")
- ${STYLE_RULES}

Think of chunky wooden or plastic toys and sticker-book illustrations. Big simple silhouettes read well on a projector from far away: avoid tiny details. Give things a rounded, friendly feel (stroke-linejoin round, rx on rects). Use 2-4 colours per object plus white highlights.
${PALETTE_LINE}
The scene's own palette is in get_my_scene (base.palette); match it so your item looks like it belongs.`;

    case 'svg':
      return `SVG GUIDE (add_svg, update_item with svg, replace_sketch)
Rules: root element <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 W H">. The viewBox decides the aspect ratio; you give add_svg a width and the height follows. At most ${MAX_SVG_BYTES / 1024} KB and 5000 elements. Allowed: shapes, paths, groups, gradients, filters, text, <use>/<symbol>, <style> (CSS animation) and SMIL animation (<animate>, <animateTransform>, <animateMotion>, <set>). Not allowed (dropped or rejected): <script>, <foreignObject>, event attributes (onclick...), links to the web (href must be #id or an embedded data:image), @import and external url() in CSS.
Draw the object standing upright and centred in its viewBox, with a little padding, on a transparent background (no background rect). Use effects (add_svg effects: sway, bob, spin, blink, glow, pulse) for simple motion of the whole item; use SMIL inside the SVG for parts (twinkling highlights, blinking lights).
Example, a bauble with a twinkling highlight (add_svg width ~100):
${SVG_EXAMPLE}`;

    case 'code':
      return `CODE GUIDE (add_code)
The code defines function draw(ctx, t, w, h): ctx is a 2D canvas context, t is time in seconds, w and h the canvas size in px (the item's box, at most 960 x 540). The canvas is cleared before each frame and is transparent: draw only the object. Top-level code runs once, so state (arrays, counters) defined outside draw() persists. Helpers in scope: lerp(a,b,k), ease(k) in-out cubic 0..1, spring(k) 0..1 with overshoot, loop(t, period) sawtooth 0..1, noise(x,y?,z?) Perlin 0..1, rand(seed) returns a seeded random() giving 0..1, TAU, PALETTE (object: skyDark, sky, moon, snow, snowBlue, wood, pine, pineLight, bulbRed, bulbYellow, bulbGreen, red, yellow, green, greenLight, navy, gold, silver, bronze). Plain Math always works too.
Rules: no network, no DOM, no imports/exports, no eval, no endless loops (a frame must finish in a few ms; the item is paused if it is too slow and shown with an error status). The code is checked for syntax errors when you add it; runtime errors appear in the item's status in get_my_scene so you can fix it with update_item. Max ${MAX_CODE_BYTES} bytes. Keep the same flat, chunky, palette-based style as SVGs.
Example, falling snow (add_code width 600, height 400):
${CODE_EXAMPLE}`;

    case 'tixy':
      return `TIXY GUIDE (add_tixy)
A tixy is a small LED panel (cols x rows cells, default 16 x 16) driven by ONE JavaScript expression, as on tixy.land. The expression is evaluated for every cell, every frame, with these variables: t = time in seconds, i = cell index (0 .. cols*rows-1), x = column (0 .. cols-1), y = row (0 .. rows-1, top to bottom). All Math functions are in scope without the prefix (sin, cos, abs, floor, min, max, random, PI, ...). Give only the expression, not a function: e.g. sin(t + x/3) * cos(y/3 + t). Max ${MAX_TIXY_EXPR_CHARS} characters.
The value it returns decides how the cell looks:
- a number: the size of the cell's shape (|value|, 0 to 1; 0 = invisible). Positive uses the first colour (default white #FFFFFF), negative the second (default red #D7322A).
- a colour string such as '#FFC531' or 'red': a full-size shape in that colour.
- an emoji such as '*' or a Christmas emoji string: drawn as text in the cell.
- an object {size, color, shape}: full control; shape is one of dot, square, star, flake, bulb.
add_tixy options: cols, rows (1-64), shape (dot, square, star, flake, bulb) and colors [positive, negative].
Examples (16 x 16, white/red):
${TIXY_EXAMPLES.map((e) => `- ${e.name}: ${e.expr}`).join('\n')}
Colourful example: {size: .5 + .5*sin(t*3 + x + y), color: ['#FF5A5A','#FFE27A','#5AE08F'][(x + y) % 3], shape: 'bulb'}`;

    case 'placement':
      return `PLACEMENT GUIDE
Stage: ${STAGE_W} x ${STAGE_H} px, origin top-left. Item x, y is its CENTRE. 4 layers, back to front: sky, back, middle, front. Inside a layer, later items are in front (z).
\`at\` can be:
- "roof_left": an anchor name (see get_my_scene -> anchors; names are case-insensitive).
- {anchor: "roof_left", dx: 20, dy: -10}: the anchor, then shifted by dx, dy px (exact, no spreading).
- {x: 960, y: 540}: absolute centre.
Anchor kinds: a SURFACE anchor (ground, roof, windowsill) is a point with a usable width and a suggested maximum item height (keep things at most that tall so they do not cover the house above): the item's BOTTOM CENTRE sits on the point, so a snowman put "on the ground" stands on it. Repeated items on one surface are spread alternately right and left of the point within its width. An AREA anchor (sky, moon, wall) is a box: the item is CENTRED in it, and repeated items are spread inside the box along a spiral so they do not pile up.
The default layer is the one the user picked in the editor's Layers tab (get_my_scene -> userPickedLayer, null if they have not picked one); without a pick it is the anchor's layer (a sticker on the "sky" anchor goes in the sky layer), else middle. Override it with layer. New items go in front of the others in their layer; update_item with bring_to_front moves one to the front.
Sizes: a tree about 200-300 px wide, a house 300-500, a bauble 60-100, a star 80-150, a snowman 150-200, big sky things 300+. The stage is wide, so do not make everything tiny: the wall shows scenes as small tiles. Keep important things away from the very edges.
To move or resize an existing item use update_item (id from get_my_scene); only pass the fields you want to change. If you give only width, the height keeps the aspect ratio.`;
  }
}

// ---------- the "Copy AI prompt" text ----------

export type PromptType = 'svg' | 'code' | 'tixy';
export const PROMPT_TYPES: readonly PromptType[] = ['svg', 'code', 'tixy'];

export function buildPrompt(
  type: PromptType,
  ctx: { scene: Scene; base: BaseScene | undefined; items: readonly Item[] },
): string {
  const { scene, base, items } = ctx;
  const what = { svg: 'an SVG picture', code: 'a small canvas animation (JavaScript)', tixy: 'a tixy LED-panel animation' }[type];
  const parts: string[] = [];
  parts.push(
    `I am decorating a Christmas scene for a meetup wall (a small web app). My nickname is "${scene.nickname}". Please make ${what} that I can add to my scene.`,
  );
  parts.push(
    `ABOUT THE SCENE\nBase scene: ${base ? `"${base.name}"${base.description ? `: ${base.description}` : ''}` : '(not picked yet)'}\nThe stage is ${STAGE_W} x ${STAGE_H} px, origin top-left, with 4 layers (back to front): sky, back, middle, front. Items are placed by their centre.${base && base.palette.length ? `\nScene colours: ${base.palette.join(' ')}` : ''}`,
  );
  if (base && base.anchors.length) {
    parts.push(`NAMED PLACES (anchors) in the scene. Tell me which one fits and what size, I will place it there:\n${anchorsList(base)}`);
  }
  parts.push(`WHAT IS ALREADY IN THE SCENE\n${itemsSummary(items, base)}`);
  parts.push(`STYLE RULES\n- ${STYLE_RULES}`);
  parts.push(`${PALETTE_LINE}`);

  if (type === 'svg') {
    parts.push(
      `FORMAT RULES (SVG)\n- One <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 W H"> document; the viewBox sets the aspect ratio. Draw the object upright and centred, transparent background (no background rectangle).\n- At most ${MAX_SVG_BYTES / 1024} KB, about 10-40 shapes. No <script>, no event attributes, no external links or images, no <foreignObject>.\n- SMIL (<animate>, <animateTransform>) or CSS animation inside <style> is welcome (twinkling lights, swaying, bobbing).\n- Example of the style: a bauble = red circle (#D7322A) over a darker circle (#9E1F19) for the bottom shadow, a yellow cap, and a white highlight ellipse with <animate attributeName="opacity" values="0.35;1;0.35" dur="2s" repeatCount="indefinite"/>.`,
    );
  } else if (type === 'code') {
    parts.push(
      `FORMAT RULES (JavaScript canvas)\n- Define exactly one function: function draw(ctx, t, w, h). ctx is a 2D canvas context, t is time in seconds, w and h are the canvas size in px. The canvas is transparent and cleared every frame; draw only the object.\n- Top-level code runs once (keep state there). Helpers in scope: lerp(a,b,k), ease(k) in-out cubic 0..1, spring(k) 0..1 with overshoot, loop(t, period) sawtooth 0..1, noise(x,y?,z?) Perlin 0..1, rand(seed) returns a seeded random() giving 0..1, TAU, PALETTE (object: skyDark, sky, moon, snow, snowBlue, wood, pine, pineLight, bulbRed, bulbYellow, bulbGreen, red, yellow, green, greenLight, navy, gold, silver, bronze); Math works too.\n- No network, no DOM, no import/export, no eval, no endless loops. Max ${MAX_CODE_BYTES} bytes.\n- Example:\n${CODE_EXAMPLE}`,
    );
  } else {
    parts.push(
      `FORMAT RULES (tixy expression)\n- ONE JavaScript expression (not a function), at most ${MAX_TIXY_EXPR_CHARS} characters, evaluated for every cell of a 16 x 16 grid, every frame, with t = seconds, i = cell index, x = column 0-15, y = row 0-15. Math functions are in scope without the prefix (sin, cos, abs, floor, ...).\n- It may return a number (size 0-1; positive = first colour, negative = second colour), a colour string, an emoji, or {size, color, shape} (shape: dot, square, star, flake, bulb).\n- Examples:\n${TIXY_EXAMPLES.map((e) => `  ${e.name}: ${e.expr}`).join('\n')}`,
    );
  }

  parts.push(
    `MY REQUEST: (describe what you want here, for example "a cute reindeer with a glowing red nose" or "falling snow")`,
  );
  const ending = {
    svg: 'Answer with one SVG only: the complete <svg>...</svg> markup, no explanation, no other text.',
    code: 'Answer with one JavaScript program only: it defines function draw(ctx, t, w, h). No explanation, no other text.',
    tixy: 'Answer with one tixy expression only, on a single line. No explanation, no other text.',
  }[type];
  parts.push(ending);
  return parts.join('\n\n');
}
