// /dev/stage: a hard-coded scene rendered in a 390 px box and full screen, with a 3D toggle (TECH-PLAN step 4).
import { useCallback, useState } from 'react';
import { LAYERS, type Effect, type Item, type Layer, type Point, type SvgItem } from '@shared';
import { Stage } from './Stage';

const base: { rot: number; flip: boolean; effects: Effect[] } = { rot: 0, flip: false, effects: [] };

function wave(n: number, w: number, h: number, amp: number, off = 0): Point[] {
  return Array.from({ length: n }, (_, i) => {
    const x = (i / (n - 1)) * (w - 40) + 20;
    return [x, h / 2 + Math.sin(i / 2 + off) * amp] as Point;
  });
}

const DEMO_SVG =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="44" fill="#FFE27A"/>' +
      '<circle cx="36" cy="42" r="6" fill="#17325C"/><circle cx="64" cy="42" r="6" fill="#17325C"/>' +
      '<path d="M30 62q20 18 40 0" stroke="#17325C" stroke-width="7" fill="none" stroke-linecap="round"/></svg>',
  );

export const DEMO_ITEMS: Item[] = [
  { ...base, id: 'moon', kind: 'sticker', layer: 'sky', z: 1, x: 1640, y: 200, w: 200, h: 200, data: { sticker: 'moon' }, effects: ['glow'] },
  { ...base, id: 'star', kind: 'sticker', layer: 'sky', z: 2, x: 360, y: 170, w: 140, h: 140, data: { sticker: 'star' }, effects: ['spin', 'glow'] },
  { ...base, id: 'tree', kind: 'sticker', layer: 'middle', z: 1, x: 960, y: 700, w: 300, h: 380, data: { sticker: 'tree' }, effects: ['sway'] },
  { ...base, id: 'snowman', kind: 'sticker', layer: 'front', z: 1, x: 300, y: 860, w: 240, h: 280, data: { sticker: 'snowman' }, effects: ['bob'] },
  { ...base, id: 'reindeer', kind: 'sticker', layer: 'front', z: 2, x: 1500, y: 860, w: 300, h: 260, flip: true, data: { sticker: 'reindeer' } },
  { ...base, id: 'gift', kind: 'sticker', layer: 'front', z: 3, x: 1120, y: 940, w: 140, h: 140, rot: -8, data: { sticker: 'gift' }, effects: ['pulse'] },
  { ...base, id: 'smiley', kind: 'svg', layer: 'sky', z: 3, x: 760, y: 220, w: 150, h: 150, data: { name: 'Smiley', svgRev: 0 }, effects: ['blink'] },
  { ...base, id: 'snowbrush', kind: 'brush', layer: 'front', z: 0, x: 960, y: 1010, w: 1800, h: 120, data: { brush: 'snow', color: '#FFFFFF', size: 46, points: wave(24, 1800, 120, 22) } },
  { ...base, id: 'grass', kind: 'brush', layer: 'back', z: 1, x: 420, y: 640, w: 600, h: 100, data: { brush: 'grass', color: '#22A45D', size: 30, points: wave(12, 600, 100, 12, 1) } },
  { ...base, id: 'neon', kind: 'brush', layer: 'sky', z: 4, x: 1120, y: 380, w: 600, h: 160, data: { brush: 'neon', color: '#FF5AC8', size: 14, points: wave(16, 600, 160, 50, 2) } },
  { ...base, id: 'garland', kind: 'brush', layer: 'middle', z: 2, x: 960, y: 470, w: 900, h: 160, data: { brush: 'garland', color: '#D7322A', size: 26, points: [[20, 30], [225, 120], [450, 140], [675, 120], [880, 30]] } },
  { ...base, id: 'lights', kind: 'lights', layer: 'middle', z: 3, x: 960, y: 580, w: 1400, h: 140, data: { colors: ['#FF5A5A', '#FFE27A', '#5AE08F'], twinkle: true, points: [[20, 20], [350, 110], [700, 120], [1050, 110], [1380, 20]] } },
  { ...base, id: 'sketch', kind: 'sketch', layer: 'front', z: 4, x: 700, y: 820, w: 360, h: 300, data: { hint: 'a cosy sleigh', points: [[60, 200], [120, 120], [200, 110], [300, 160], [250, 220], [100, 220], [80, 170]] } },
  { ...base, id: 'tixy', kind: 'tixy', layer: 'sky', z: 5, x: 200, y: 460, w: 260, h: 200, data: { name: 'Snowfall', expr: 'sin(t-y/4)', cols: 8, rows: 6, shape: 'dot', colors: ['#FFFFFF', '#FF5A5A'] } },
];

const resolveSvgSrc = (item: SvgItem) => (item.id === 'smiley' ? DEMO_SVG : null);

export function DevStage() {
  const [view3d, setView3d] = useState(false);
  const [layer, setLayer] = useState<Layer>('middle');
  const [baseId, setBaseId] = useState<string | null>('village');
  const [picked, setPicked] = useState<string | null>(null);
  const onItemPointerDown = useCallback((item: Item) => setPicked(item.id), []);

  return (
    <div style={{ minHeight: '100vh', background: '#BFE6FB', padding: 16, display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <button className="dev-btn" onClick={() => setView3d((v) => !v)}>
          {view3d ? 'Back to flat view' : 'Show layers in 3D'}
        </button>
        {LAYERS.map((l) => (
          <button key={l} className="dev-btn" aria-pressed={layer === l} onClick={() => setLayer(l)}>
            {l}
          </button>
        ))}
        <select value={baseId ?? ''} onChange={(e) => setBaseId(e.target.value || null)}>
          {['village', 'forest', 'workshop', 'snowfield', ''].map((b) => (
            <option key={b} value={b}>
              {b || '(no base)'}
            </option>
          ))}
        </select>
        <span>picked: {picked ?? '-'}</span>
      </div>
      <div style={{ width: 390, maxWidth: '100%', aspectRatio: '16 / 9', borderRadius: 18, overflow: 'hidden', boxShadow: '0 5px 0 #8CC8EA' }}>
        <Stage baseId={baseId} items={DEMO_ITEMS} view3d={view3d} activeLayer={layer} resolveSvgSrc={resolveSvgSrc} />
      </div>
      <div style={{ width: '100%', height: '100vh', flexShrink: 0 }}>
        <Stage
          baseId={baseId}
          items={DEMO_ITEMS}
          view3d={view3d}
          activeLayer={layer}
          mode="edit"
          resolveSvgSrc={resolveSvgSrc}
          onItemPointerDown={onItemPointerDown}
        />
      </div>
      <style>{`.dev-btn{height:40px;padding:0 14px;border:none;border-radius:14px;background:#17325C;color:#fff;font-weight:800;box-shadow:0 4px 0 #0B1D3A}.dev-btn[aria-pressed=true]{background:#FFC531;color:#17325C;box-shadow:0 4px 0 #C98F00}`}</style>
    </div>
  );
}
