import { memo, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { stickerUrl, svgUrl, type Effect, type Item, type SvgItem } from '@shared';
import { BrushView, LightsView, SketchView } from './Drawn';
import { CodeCanvas } from './CodeCanvas';
import { Picture } from './Picture';
import { hashString } from './geometry';

export interface ItemViewProps {
  item: Item;
  /** Resolved src for svg items (local preview or server file); undefined = default. */
  svgSrc?: string | null;
  fps: number;
  scale: number;
  /** Wall tiles and other small stages: cheaper decorations (fewer twinkle groups, coarser glow sprites). */
  lite?: boolean;
  /** Static art: SVG pictures without their animations (wall tiles, medium/low quality; see quality.ts). */
  still?: boolean;
  onPointerDown?: (item: Item, e: ReactPointerEvent<HTMLDivElement>) => void;
}

/** Order of the nested effect wrappers, outermost first. Each wrapper animates its own transform/filter/opacity. */
const EFFECT_ORDER: Effect[] = ['glow', 'sway', 'bob', 'spin', 'pulse', 'blink'];

/** The default svg item src: the sanitised server file, or null while it has no server revision yet. */
export function defaultSvgSrc(item: SvgItem): string | null {
  return item.data.svgRev > 0 ? svgUrl(item.id, item.data.svgRev) : null;
}

function Content({ item, svgSrc, fps, scale, lite, still }: Omit<ItemViewProps, 'onPointerDown'>) {
  switch (item.kind) {
    case 'sticker':
      return <Picture src={stickerUrl(item.data.sticker)} w={item.w} h={item.h} svg still={still} />;
    case 'svg':
      return svgSrc ? <Picture src={svgSrc} w={item.w} h={item.h} svg still={still} /> : <div className="stage-missing" />;
    case 'image':
      return <Picture src={item.data.src} w={item.w} h={item.h} svg={false} />;
    case 'brush':
      return <BrushView item={item} lite={lite} />;
    case 'lights':
      return <LightsView item={item} lite={lite} />;
    case 'sketch':
      return <SketchView item={item} />;
    case 'code':
    case 'tixy':
      return <CodeCanvas item={item} fps={fps} scale={scale} />;
    default:
      return null;
  }
}

function ItemViewImpl({ item, svgSrc, fps, scale, lite, still, onPointerDown }: ItemViewProps) {
  const style: CSSProperties = {
    width: item.w,
    height: item.h,
    transform: `translate(${item.x - item.w / 2}px, ${item.y - item.h / 2}px) rotate(${item.rot || 0}deg)${item.flip ? ' scaleX(-1)' : ''}`,
  };
  if (onPointerDown) style.pointerEvents = 'auto';

  let inner: ReactNode = <Content item={item} svgSrc={svgSrc} fps={fps} scale={scale} lite={lite} still={still} />;
  const effects = item.effects?.length ? EFFECT_ORDER.filter((e) => item.effects.includes(e)) : [];
  if (effects.length) {
    // Random-looking but stable phase per item so a wall full of swaying trees doesn't move in lockstep.
    const phase = -((hashString(item.id) % 1000) / 1000) * 3;
    for (let i = effects.length - 1; i >= 0; i--) {
      inner = (
        <div className={`fx fx-${effects[i]}`} style={{ animationDelay: `${phase.toFixed(2)}s` }}>
          {inner}
        </div>
      );
    }
  }

  return (
    <div
      className={`stage-item stage-item--${item.kind}`}
      style={style}
      data-item-id={item.id}
      onPointerDown={onPointerDown ? (e) => onPointerDown(item, e) : undefined}
    >
      {inner}
    </div>
  );
}

/** Memoised by item identity (the sync store keeps unchanged items identical) and the few render inputs. */
export const ItemView = memo(ItemViewImpl, (a, b) =>
  a.item === b.item && a.svgSrc === b.svgSrc && a.fps === b.fps && a.lite === b.lite && a.still === b.still && a.onPointerDown === b.onPointerDown &&
  // scale only matters to code/tixy items (canvas resolution)
  (a.scale === b.scale || (a.item.kind !== 'code' && a.item.kind !== 'tixy')),
);

