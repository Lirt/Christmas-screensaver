// /dev/surprise: a fake wall (8 tiles with Stages) to try the Christmas surprise on.
import { useRef, useState } from 'react';
import type { Item } from '@shared';
import { Stage } from '../stage';
import { ToyButton } from '../ui';
import { ChristmasSurprise } from './ChristmasSurprise';

const STICKERS = ['tree', 'star', 'gift', 'snowman', 'reindeer', 'bell', 'candle', 'candy-cane', 'cookie', 'fox', 'bauble', 'angel', 'elf-hat', 'cloud'];

function mulberry(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function fakeItems(n: number, seed: number): Item[] {
  const r = mulberry(seed);
  const layers = ['sky', 'back', 'middle', 'front'] as const;
  return Array.from({ length: 10 + (seed % 5) }, (_, i): Item => {
    const size = 160 + r() * 220;
    return {
      id: `t${n}-i${i}`,
      kind: 'sticker',
      layer: layers[Math.floor(r() * 4)]!,
      z: i,
      x: 160 + r() * 1600,
      y: 220 + r() * 700,
      w: size,
      h: size,
      rot: Math.round((r() - 0.5) * 30),
      flip: r() < 0.3,
      effects: r() < 0.3 ? ['bob'] : [],
      data: { sticker: STICKERS[Math.floor(r() * STICKERS.length)]! },
    };
  });
}

const TILES = Array.from({ length: 8 }, (_, n) => ({
  id: `scene-${n}`,
  name: ['Mia', 'Tomas', 'Eva', 'Pavel', 'Lucie', 'Honza', 'Klara', 'Ondra'][n]!,
  base: ['village', 'forest', 'snowfield', 'workshop'][n % 4]!,
  items: fakeItems(n, n * 7 + 3),
}));

export function DevSurprise() {
  const gridRef = useRef<HTMLDivElement>(null);
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <main className="bg-wall" style={{ height: '100dvh', display: 'flex', flexDirection: 'column', padding: 20, gap: 16, boxSizing: 'border-box' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
        <h1 style={{ margin: 0, color: '#fff', fontSize: 38 }}>Fake wall</h1>
        <ToyButton variant="yellow" icon="sparkle" aria-pressed={on} disabled={busy && !on} onClick={() => { setOn((v) => !v); setBusy(true); }}>
          {on ? 'Stop Christmas surprise' : 'Christmas surprise'}
        </ToyButton>
      </div>
      <div ref={gridRef} style={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gridTemplateRows: 'repeat(2, 1fr)', gap: 16 }}>
        {TILES.map((t) => (
          <div
            key={t.id}
            data-tile-id={t.id}
            style={{ position: 'relative', background: '#fff', borderRadius: 18, padding: 6, boxShadow: '0 5px 0 var(--wall-shadow)', minHeight: 0 }}
          >
            <div style={{ position: 'absolute', inset: 6, borderRadius: 14 }}>
              <Stage mode="grid" baseId={t.base} items={t.items} fit="cover" style={{ borderRadius: 14 }} />
            </div>
            <span style={{ position: 'absolute', left: 14, bottom: 12, background: '#fff', borderRadius: 999, padding: '2px 12px', fontFamily: 'Lilita One', color: 'var(--navy)' }}>
              {t.name}
            </span>
          </div>
        ))}
      </div>
      <ChristmasSurprise active={on} containerRef={gridRef} onExited={() => setBusy(false)} />
    </main>
  );
}
