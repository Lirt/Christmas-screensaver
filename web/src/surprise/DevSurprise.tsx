// /dev/surprise: a fake wall (8 tiles with Stages + a focus view) to try the Christmas surprise on.
import { useEffect, useRef, useState } from 'react';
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
  const areaRef = useRef<HTMLDivElement>(null);
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [focusId, setFocusId] = useState<string | null>(null);
  const focused = TILES.find((t) => t.id === focusId);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setFocusId(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <main className="bg-wall" style={{ height: '100dvh', display: 'flex', flexDirection: 'column', padding: 20, gap: 12, boxSizing: 'border-box' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <h1 style={{ margin: 0, color: '#fff', fontSize: 34 }}>Fake wall</h1>
        <ToyButton variant="yellow" icon="sparkle" aria-pressed={on} disabled={busy && !on} onClick={() => { setOn((v) => !v); setBusy(true); }}>
          {on ? 'Stop Christmas surprise' : 'Christmas surprise'}
        </ToyButton>
        {TILES.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setFocusId(focusId === t.id ? null : t.id)}
            style={{ border: 0, borderRadius: 999, padding: '6px 12px', fontWeight: 800, background: focusId === t.id ? '#FFC531' : '#fff', color: '#17325C', cursor: 'pointer' }}
          >
            {t.name}
          </button>
        ))}
      </div>
      <div ref={areaRef} style={{ position: 'relative', flex: 1, minHeight: 0 }}>
        {focused ? (
          <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <div
              data-wall-focus
              data-scene-id={focused.id}
              style={{ position: 'relative', height: '100%', maxWidth: '100%', aspectRatio: '16 / 9', borderRadius: 22, border: '6px solid #fff', overflow: 'hidden', background: '#3a86e8' }}
            >
              <Stage mode="full" baseId={focused.base} items={focused.items} fit="cover" />
            </div>
          </div>
        ) : (
          <div style={{ position: 'absolute', inset: 0, display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gridTemplateRows: 'repeat(2, 1fr)', gap: 16 }}>
            {TILES.map((t) => (
              <div
                key={t.id}
                data-tile-id={t.id}
                data-scene-id={t.id}
                onClick={() => setFocusId(t.id)}
                style={{ position: 'relative', background: '#fff', borderRadius: 18, padding: 6, boxShadow: '0 5px 0 var(--wall-shadow)', minHeight: 0, cursor: 'pointer' }}
              >
                <div style={{ position: 'absolute', inset: 6, borderRadius: 14, overflow: 'hidden' }}>
                  <Stage mode="grid" baseId={t.base} items={t.items} fit="cover" style={{ borderRadius: 14 }} />
                </div>
                <span style={{ position: 'absolute', left: 14, bottom: 12, background: '#fff', borderRadius: 999, padding: '2px 12px', fontFamily: 'Lilita One', color: 'var(--navy)' }}>
                  {t.name}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
      <ChristmasSurprise
        active={on}
        containerRef={areaRef}
        view={focusId ?? 'grid'}
        canAttack={!!focusId}
        onOpenScene={setFocusId}
        onExited={() => setBusy(false)}
      />
    </main>
  );
}
