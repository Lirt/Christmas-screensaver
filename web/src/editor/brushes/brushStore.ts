// Brush settings (kept while the tab is closed) and the stroke being drawn (read by the overlay only).
import { create } from 'zustand';
import type { BrushName, LightStyle, Point } from '@shared';
import { GARLAND_MIXED } from '../../stage/Drawn';
import { GRAVEL_MIXED, POOP_UNICORN } from '../../stage/brushArt';

/** Light brushes make a `lights` item (the id is its style: 'lights' = the classic string); the rest make a `brush` item. */
export type BrushId = BrushName | 'lights' | 'fairy' | 'led' | 'pen';

/** The `lights` style a brush draws, or null when it is not a light brush. */
export const lightStyle = (id: BrushId): LightStyle | null => (id === 'lights' ? 'string' : id === 'fairy' ? 'fairy' : id === 'led' ? 'led' : null);

export interface Swatch {
  name: string;
  /** Stored as the brush `color` (lights: ignored, `colors` is used). */
  color: string;
  /** Shown in the swatch; defaults to `color`. */
  css?: string;
  /** Light brushes only: the bulb colours. */
  bulbs?: string[];
}

export interface BrushDef {
  id: BrushId;
  label: string;
  /** Size slider range in stage px (none for the light brushes and the pen). */
  size?: { min: number; max: number; def: number };
  swatches: Swatch[];
  /** Room around the stroke for the stroke width, bulbs, blades, glow (px as a function of the size). */
  pad: (size: number) => number;
}

const bulbCss = (cs: string[]) =>
  cs.length === 1 ? cs[0] : `conic-gradient(${cs.map((c, i) => `${c} ${(i / cs.length) * 100}% ${((i + 1) / cs.length) * 100}%`).join(', ')})`;
const bulbSwatch = (name: string, bulbs: string[]): Swatch => ({ name, color: bulbs[0], bulbs, css: bulbCss(bulbs) });

export const BRUSHES: BrushDef[] = [
  {
    id: 'snow',
    label: 'Snow',
    size: { min: 20, max: 100, def: 48 },
    swatches: [
      { name: 'White', color: '#FFFFFF' },
      { name: 'Ice blue', color: '#DDF1FF' },
      { name: 'Pink frost', color: '#FFE3EE' },
      { name: 'Warm snow', color: '#FFF3C9' },
    ],
    pad: (s) => s * 1.5,
  },
  {
    id: 'grass',
    label: 'Grass',
    size: { min: 16, max: 70, def: 34 },
    swatches: [
      { name: 'Green', color: '#22A45D' },
      { name: 'Dark green', color: '#187A43' },
      { name: 'Fresh green', color: '#5AE08F' },
      { name: 'Lime', color: '#9BCB3A' },
    ],
    pad: (s) => s * 1.7,
  },
  {
    id: 'lights',
    label: 'Light string',
    swatches: [
      bulbSwatch('Classic bulbs', ['#FF5A5A', '#FFE27A', '#5AE08F', '#6CB8F5']),
      bulbSwatch('Warm white', ['#FFE27A', '#FFC531', '#FFB24A']),
      bulbSwatch('Ice', ['#6CB8F5', '#FFFFFF', '#B8DDFB']),
      bulbSwatch('Red and green', ['#FF5A5A', '#5AE08F']),
      bulbSwatch('Candy', ['#FF5AC8', '#FFE27A', '#B58CFF']),
    ],
    pad: () => 32,
  },
  {
    id: 'fairy',
    label: 'Fairy lights',
    swatches: [
      bulbSwatch('Warm white', ['#FFE9A8', '#FFD27A']),
      bulbSwatch('Rainbow', ['#FF7A8A', '#FFD84D', '#6EE7A0', '#6CC4FF', '#C79BFF']),
      bulbSwatch('Ice', ['#BFE6FF', '#FFFFFF', '#9AD4FF']),
      bulbSwatch('Rose gold', ['#FFB6C8', '#FFE0A8', '#FF9DB8']),
    ],
    pad: () => 24,
  },
  {
    id: 'led',
    label: 'LED lights',
    swatches: [
      bulbSwatch('Warm white', ['#FFD08A']),
      bulbSwatch('Cold white', ['#E6F4FF']),
      bulbSwatch('Multicolour', ['#FF5A5A', '#FFE27A', '#5AE08F', '#4FA3FF', '#FF5AC8']),
      bulbSwatch('Blue', ['#4FA3FF']),
    ],
    pad: () => 18,
  },
  {
    id: 'neon',
    label: 'Neon',
    size: { min: 8, max: 40, def: 16 },
    swatches: [
      { name: 'Pink', color: '#FF5AC8' },
      { name: 'Yellow', color: '#FFE27A' },
      { name: 'Green', color: '#5AE08F' },
      { name: 'Blue', color: '#6CB8F5' },
      { name: 'Red', color: '#FF5A5A' },
      { name: 'Purple', color: '#B58CFF' },
    ],
    pad: (s) => s * 2.3,
  },
  {
    id: 'garland',
    label: 'Garland',
    size: { min: 14, max: 54, def: 28 },
    swatches: [
      { name: 'Mixed baubles', color: GARLAND_MIXED, css: bulbCss(['#D7322A', '#FFC531', '#FFFFFF', '#6CB8F5']) },
      { name: 'Red baubles', color: '#D7322A' },
      { name: 'Gold baubles', color: '#FFC531' },
      { name: 'Blue baubles', color: '#6CB8F5' },
      { name: 'White baubles', color: '#FFFFFF' },
    ],
    pad: (s) => s * 1.3,
  },
  {
    id: 'poop',
    label: 'Poop',
    size: { min: 24, max: 90, def: 44 },
    swatches: [
      { name: 'Brown', color: '#8B5A2B' },
      { name: 'Chocolate', color: '#6B3F1D' },
      { name: 'Golden', color: '#D9A441' },
      { name: 'Unicorn', color: POOP_UNICORN, css: bulbCss(['#FF9EC4', '#B79CFF', '#7FE0C8', '#FFD27A']) },
    ],
    pad: (s) => s * 0.9,
  },
  {
    id: 'ice',
    label: 'Ice',
    size: { min: 20, max: 80, def: 40 },
    swatches: [
      { name: 'Ice blue', color: '#BDE6FF' },
      { name: 'Deep ice', color: '#8FD0F5' },
      { name: 'Frosty white', color: '#E8F6FF' },
      { name: 'Aqua', color: '#9FEDE0' },
    ],
    pad: (s) => s * 1.5,
  },
  {
    id: 'sand',
    label: 'Sand',
    size: { min: 20, max: 90, def: 46 },
    swatches: [
      { name: 'Warm sand', color: '#E8CF98' },
      { name: 'Pale sand', color: '#F2E3BC' },
      { name: 'Golden sand', color: '#D9AE5E' },
      { name: 'Red sand', color: '#D49A6A' },
    ],
    pad: (s) => s * 0.8,
  },
  {
    id: 'gravel',
    label: 'Gravel',
    size: { min: 16, max: 70, def: 34 },
    swatches: [
      { name: 'Mixed pebbles', color: GRAVEL_MIXED, css: bulbCss(['#8E959C', '#A58563', '#6F767D', '#8A6A4F']) },
      { name: 'Grey pebbles', color: '#A0A6AC' },
      { name: 'Brown pebbles', color: '#8A6A4F' },
      { name: 'Pale pebbles', color: '#CFC9BE' },
    ],
    pad: (s) => s * 0.75,
  },
  {
    id: 'rock',
    label: 'Rock',
    size: { min: 24, max: 100, def: 52 },
    swatches: [
      { name: 'Grey', color: '#8A9099' },
      { name: 'Slate', color: '#5E6672' },
      { name: 'Brown', color: '#8B6B4E' },
      { name: 'Mossy', color: '#6E8B5E' },
    ],
    pad: (s) => s * 1.0,
  },
  { id: 'pen', label: 'Magic pen', swatches: [], pad: () => 30 },
];

/** The brushes of the Brushes tab: everything but the magic pen (it has its own tab). */
export const PAINT_BRUSHES = BRUSHES.filter((b) => b.id !== 'pen');

export const brushDef = (id: BrushId): BrushDef => BRUSHES.find((b) => b.id === id) ?? BRUSHES[0];

interface PrefsState {
  brush: BrushId;
  /** Chosen swatch index per brush. */
  swatch: Partial<Record<BrushId, number>>;
  size: Partial<Record<BrushId, number>>;
  /** The magic-pen sketch the "What is it?" field is about. */
  hintFor: string | null;
  setBrush: (b: BrushId) => void;
  setSwatch: (b: BrushId, i: number) => void;
  setSize: (b: BrushId, s: number) => void;
  setHintFor: (id: string | null) => void;
}

export const useBrushPrefs = create<PrefsState>()((set) => ({
  brush: 'snow',
  swatch: {},
  size: {},
  hintFor: null,
  setBrush: (brush) => set({ brush }),
  setSwatch: (b, i) => set((s) => ({ swatch: { ...s.swatch, [b]: i } })),
  setSize: (b, size) => set((s) => ({ size: { ...s.size, [b]: size } })),
  setHintFor: (hintFor) => set({ hintFor }),
}));

/** The brush the Brushes tab draws with: a stored 'pen' (old preference) falls back to the first brush. */
export const paintBrush = (id: BrushId): BrushId => (id === 'pen' ? PAINT_BRUSHES[0].id : id);

/** Current settings of a brush resolved to values. */
export function resolvePrefs(id: BrushId) {
  const p = useBrushPrefs.getState();
  const def = brushDef(id);
  const sw = def.swatches[p.swatch[id] ?? 0] ?? def.swatches[0];
  const size = def.size ? Math.min(def.size.max, Math.max(def.size.min, p.size[id] ?? def.size.def)) : 0;
  return { def, swatch: sw, size };
}

// ---------- the stroke being drawn ----------

export interface LiveStrokeState {
  brush: BrushId;
  points: Point[];
}

export const useLiveStroke = create<{ stroke: LiveStrokeState | null }>()(() => ({ stroke: null }));
