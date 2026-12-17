// Zod schemas for validating input on the server and in MCP tools (zod v4).
import { z } from 'zod';
import {
  ID_RE,
  MAX_AI_PROMPT_CHARS,
  MAX_CODE_BYTES,
  MAX_IMAGE_SRC_CHARS,
  MAX_POINTS_PER_SKETCH,
  MAX_EFFECTS,
  MAX_ID_CHARS,
  MAX_ITEM_SIZE,
  MAX_STROKES_PER_SKETCH,
  MAX_NAME_CHARS,
  MAX_SKETCH_HINT_CHARS,
  MAX_OPS_PER_REQUEST,
  MAX_SVG_BYTES,
  MAX_POINTS_PER_STROKE,
  MAX_STATUS_CHARS,
  MAX_TIXY_EXPR_CHARS,
  MAX_TILT,
  NICKNAME_MAX,
  NICKNAME_MIN,
  NICKNAME_RE,
  cleanNickname,
} from './limits';
import { BRUSHES, EFFECTS, LAYERS, LIGHT_STYLES, TIXY_SHAPES } from './types';
import type { AiRequest, Item, Op, OpsRequest, Ballot, JoinRequest } from './types';

/** Finite number (zod rejects NaN and +-Infinity) within a sane range. */
const num = (min = -100_000, max = 100_000) => z.number().min(min).max(max);
const id = z.string().regex(ID_RE, 'ids are 1-64 chars of A-Z a-z 0-9 _ -');
const colour = z.string().min(1).max(64);
const name = z.string().max(MAX_NAME_CHARS);

export const LayerSchema = z.enum(LAYERS);
export const EffectSchema = z.enum(EFFECTS);
export const PointSchema = z.tuple([num(), num()]);
const points = z.array(PointSchema).max(MAX_POINTS_PER_STROKE);
/** Natural box [w, h] the points of a drawn item are measured in (see BrushData). */
const box = z.tuple([num(0, MAX_ITEM_SIZE), num(0, MAX_ITEM_SIZE)]).optional();

export const StickerDataSchema = z.object({ sticker: id });
/** `svg` is the transient raw markup (see SvgData). The server strips it before storing. */
export const SvgDataSchema = z.object({
  name,
  svgRev: z.number().int().min(0).max(1e9),
  svg: z.string().max(MAX_SVG_BYTES).optional(),
});
export const BrushDataSchema = z.object({
  brush: z.enum(BRUSHES),
  color: colour,
  size: num(0, 500),
  points,
  box,
});
export const LightsDataSchema = z.object({
  points,
  colors: z.array(colour).max(16),
  twinkle: z.boolean(),
  style: z.enum(LIGHT_STYLES).optional(),
  box,
});
export const SketchDataSchema = z
  .object({
    points,
    strokes: z.array(points).max(MAX_STROKES_PER_SKETCH).optional(),
    hint: z.string().max(MAX_SKETCH_HINT_CHARS).optional(),
    box,
  })
  .refine((d) => d.points.length + (d.strokes?.reduce((n, s) => n + s.length, 0) ?? 0) <= MAX_POINTS_PER_SKETCH, {
    message: `a sketch has at most ${MAX_POINTS_PER_SKETCH} points in total`,
  });
export const CodeDataSchema = z.object({
  name,
  code: z.string().refine((s) => new TextEncoder().encode(s).length <= MAX_CODE_BYTES, {
    message: `code is larger than ${MAX_CODE_BYTES} bytes`,
  }),
});
export const TixyDataSchema = z.object({
  name,
  expr: z.string().max(MAX_TIXY_EXPR_CHARS),
  cols: z.number().int().min(1).max(64),
  rows: z.number().int().min(1).max(64),
  shape: z.enum(TIXY_SHAPES),
  colors: z.tuple([colour, colour]),
});
/** Only small inline raster images; no URLs (no external fetches from the wall). */
export const ImageDataSchema = z.object({
  src: z.string().max(MAX_IMAGE_SRC_CHARS).regex(/^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+$/, 'src must be a base64 png/jpeg/gif/webp data URL'),
  name: name.optional(),
});

export const dataSchemaByKind = {
  sticker: StickerDataSchema,
  svg: SvgDataSchema,
  brush: BrushDataSchema,
  lights: LightsDataSchema,
  sketch: SketchDataSchema,
  code: CodeDataSchema,
  tixy: TixyDataSchema,
  image: ImageDataSchema,
} as const;

/** Any kind's data (used for patches; the server must re-check against the item's actual kind). */
export const AnyItemDataSchema = z.union([
  StickerDataSchema,
  SvgDataSchema,
  BrushDataSchema,
  LightsDataSchema,
  SketchDataSchema,
  CodeDataSchema,
  TixyDataSchema,
  ImageDataSchema,
]);

const baseShape = {
  id,
  layer: LayerSchema,
  z: num(-1e9, 1e9),
  x: num(),
  y: num(),
  w: num(0, MAX_ITEM_SIZE),
  h: num(0, MAX_ITEM_SIZE),
  rot: num(-3600, 3600),
  flip: z.boolean(),
  tiltX: num(-MAX_TILT, MAX_TILT).optional(),
  tiltY: num(-MAX_TILT, MAX_TILT).optional(),
  effects: z.array(EffectSchema).max(MAX_EFFECTS),
  status: z.string().max(MAX_STATUS_CHARS).nullable().optional(),
  rev: z.number().int().min(0).optional(),
};

export const ItemSchema = z.discriminatedUnion('kind', [
  z.object({ ...baseShape, kind: z.literal('sticker'), data: StickerDataSchema }),
  z.object({ ...baseShape, kind: z.literal('svg'), data: SvgDataSchema }),
  z.object({ ...baseShape, kind: z.literal('brush'), data: BrushDataSchema }),
  z.object({ ...baseShape, kind: z.literal('lights'), data: LightsDataSchema }),
  z.object({ ...baseShape, kind: z.literal('sketch'), data: SketchDataSchema }),
  z.object({ ...baseShape, kind: z.literal('code'), data: CodeDataSchema }),
  z.object({ ...baseShape, kind: z.literal('tixy'), data: TixyDataSchema }),
  z.object({ ...baseShape, kind: z.literal('image'), data: ImageDataSchema }),
]);

/** Fields of a patch. `id` and `kind` are not patchable. */
export const ItemPatchSchema = z
  .object({
    layer: baseShape.layer,
    z: baseShape.z,
    x: baseShape.x,
    y: baseShape.y,
    w: baseShape.w,
    h: baseShape.h,
    rot: baseShape.rot,
    flip: baseShape.flip,
    tiltX: baseShape.tiltX,
    tiltY: baseShape.tiltY,
    effects: baseShape.effects,
    status: baseShape.status,
    data: AnyItemDataSchema,
  })
  .partial();

const opId = z.string().min(1).max(MAX_ID_CHARS);

export const OpSchema = z.discriminatedUnion('type', [
  z.object({ opId, type: z.literal('put'), item: ItemSchema }),
  z.object({ opId, type: z.literal('patch'), id, fields: ItemPatchSchema }),
  z.object({ opId, type: z.literal('delete'), id }),
]);

export const OpsRequestSchema = z.object({ ops: z.array(OpSchema).max(MAX_OPS_PER_REQUEST) });

export const NicknameSchema = z
  .string()
  .max(NICKNAME_MAX * 4)
  .transform(cleanNickname)
  .pipe(z.string().min(NICKNAME_MIN).max(NICKNAME_MAX).regex(NICKNAME_RE, 'Letters, digits, space and - _ . & only'));
export const JoinRequestSchema = z.object({ nickname: NicknameSchema, pin: z.string().max(32).optional() });

export const SetBaseRequestSchema = z.object({ baseId: z.string().min(1).max(MAX_ID_CHARS) });
export const ItemStatusRequestSchema = z.object({ status: z.string().max(MAX_STATUS_CHARS).nullable() });

const aiPrompt = z.string().trim().max(MAX_AI_PROMPT_CHARS);
const aiSize = num(1, MAX_ITEM_SIZE);
const aiProblem = z.string().max(MAX_STATUS_CHARS).optional();
export const AiRequestSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('svg'), prompt: aiPrompt, sketch: z.object({ w: aiSize, h: aiSize, data: SketchDataSchema }) }),
  z.object({
    kind: z.literal('code'),
    prompt: aiPrompt.min(1),
    box: z.object({ w: aiSize, h: aiSize }),
    current: z.object({ code: CodeDataSchema.shape.code, problem: aiProblem }).optional(),
  }),
  z.object({
    kind: z.literal('tixy'),
    prompt: aiPrompt.min(1),
    current: TixyDataSchema.omit({ name: true }).extend({ problem: aiProblem }).optional(),
  }),
]);
export const AdminAiRequestSchema = z.object({ on: z.boolean() });

export const BallotSchema = z.object({
  first: id,
  second: id.optional(),
  third: id.optional(),
});
export const VoteStateSchema = z.enum(['closed', 'open', 'revealed']);
export const AdminLoginRequestSchema = z.object({ pin: z.string().regex(/^\d{6}$/) });
export const AdminHideRequestSchema = z.object({ hidden: z.boolean() });
export const AdminVoteRequestSchema = z.object({ state: VoteStateSchema });

// Compile-time checks that the schemas match the hand-written types in types.ts.
type Equal<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never;
const _item: Equal<z.infer<typeof ItemSchema>, Item> = true;
const _op: Equal<z.infer<typeof OpSchema>, Op> = true;
const _ops: Equal<z.infer<typeof OpsRequestSchema>, OpsRequest> = true;
const _ballot: Equal<z.infer<typeof BallotSchema>, Ballot> = true;
const _join: Equal<z.infer<typeof JoinRequestSchema>, JoinRequest> = true;
const _ai: Equal<z.infer<typeof AiRequestSchema>, AiRequest> = true;
void [_item, _op, _ops, _ballot, _join, _ai];
