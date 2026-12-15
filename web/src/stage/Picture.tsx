// Sticker, svg and image items: the picture fills the item's w x h, stretched when w:h differs from the picture's
// own ratio (the editor's side handles). A raster image just stretches (object-fit: fill). An SVG inside <img> keeps
// its own aspect whatever the box (its preserveAspectRatio), so a stretched SVG is laid out at its natural ratio,
// covering the box, and scaled down on one axis with a CSS transform. Its ratio comes from the file's width/height or
// viewBox (svgInfo.ts). `still`: the static variant (animations removed, see quality.ts); otherwise an animated SVG gets
// its own compositing layer (.stage-anim) so its repaints do not re-raster the art around it.
import { stillSrc, useSvgInfo } from './svgInfo';

/** Less than this relative difference between the box and picture ratios counts as "not stretched". */
const SAME_RATIO = 0.015;

export function Picture({ src: src0, w, h, svg, still = false }: { src: string; w: number; h: number; svg: boolean; still?: boolean }) {
  const src = svg && still ? stillSrc(src0) : src0;
  const { ratio, animated } = useSvgInfo(svg ? src : null);
  if (!svg) return <img className="stage-img stage-img--fill" src={src} alt="" draggable={false} decoding="async" />;
  const anim = animated && !still ? ' stage-anim' : '';
  const boxRatio = w > 0 ? h / w : 1;
  if (!ratio || Math.abs(boxRatio - ratio) / ratio < SAME_RATIO) {
    return <img className={`stage-img${anim}`} src={src} alt="" draggable={false} decoding="async" />;
  }
  // Natural-ratio box covering w x h, squeezed on the longer axis (only ever scaled down: stays sharp).
  const tall = boxRatio > ratio;
  const iw = tall ? h / ratio : w;
  const ih = tall ? h : w * ratio;
  return (
    <img
      className={`stage-img stage-img--stretch${anim}`}
      style={{ width: iw, height: ih, transform: tall ? `scaleX(${w / iw})` : `scaleY(${h / ih})` }}
      src={src}
      alt=""
      draggable={false}
      decoding="async"
    />
  );
}
