// Rasterisers for the GL texture cache: pictures (decoded <img> drawn into a 2D canvas), drawn items (their React SVG
// as markup), canvas sprites (light halos, neon glow), sketches, glows and the small fixed gradients.
import type { ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';

/** Static markup of React nodes without react-dom/server (it would add ~75 KB gzip): a throwaway detached root. */
function toMarkup(node: ReactNode): string {
  const div = document.createElement('div');
  const root = createRoot(div);
  flushSync(() => root.render(node));
  const html = div.innerHTML;
  root.unmount();
  return html;
}

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('2d context');
  return [c, ctx];
}

/** Decoded image (the browser's HTTP and image caches make repeats cheap). */
export function loadImage(src: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.decoding = 'async';
  img.src = src;
  return img.decode().then(() => img);
}

/** The picture at exactly w x h px (an SVG fills it with its own preserveAspectRatio, like <img>). */
export async function rasterPicture(src: string, w: number, h: number): Promise<HTMLCanvasElement> {
  const img = await loadImage(src);
  const [c, ctx] = canvas(w, h);
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return c;
}

/**
 * An SVG body (React nodes in the viewBox 0 0 vw vh) at w x h px, `pad` viewBox units around it (overflow). The
 * texture covers (-pad, -pad) .. (vw + pad, vh + pad).
 */
export async function rasterSvgBody(body: ReactNode, vw: number, vh: number, pad: number, w: number, h: number): Promise<HTMLCanvasElement> {
  const markup = toMarkup(
    <svg xmlns="http://www.w3.org/2000/svg" viewBox={`${-pad} ${-pad} ${vw + 2 * pad} ${vh + 2 * pad}`} width={w} height={h} preserveAspectRatio="none">
      {body}
    </svg>,
  );
  const url = URL.createObjectURL(new Blob([markup], { type: 'image/svg+xml' }));
  try {
    return await rasterPicture(url, w, h);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** A canvas-drawn sprite: `draw(ctx, px)` in sprite-box px scaled by px (like Sprite.tsx), at w x h px. */
export function rasterSprite(frameW: number, frameH: number, draw: (ctx: CanvasRenderingContext2D, px: number) => void, w: number, h: number): HTMLCanvasElement {
  const [c, ctx] = canvas(w, h);
  ctx.setTransform(c.width / frameW, 0, 0, c.height / frameH, 0, 0);
  draw(ctx, c.width / frameW);
  return c;
}

/**
 * Soft glow of a picture: its drop-shadow (blur radius `blur` item px, like CSS drop-shadow) alone, from a source
 * raster that covers `srcW` x `srcH` item px. The result covers the source box plus `margin` item px on each side.
 */
export function rasterShadow(src: CanvasImageSource, srcW: number, srcH: number, blur: number, color: string, margin: number, w: number, h: number): HTMLCanvasElement {
  const [c, ctx] = canvas(w, h);
  const k = c.width / (srcW + 2 * margin); // px per item px
  const off = 100000;
  ctx.shadowColor = color;
  ctx.shadowBlur = blur * k;
  ctx.shadowOffsetX = off;
  ctx.drawImage(src, margin * k - off, margin * k, srcW * k, srcH * k);
  return c;
}

/** The sketch: dashed box, strokes, the yellow label (stage.css .stage-sketch*), at w x h px for an iw x ih item. */
export async function rasterSketch(iw: number, ih: number, d: string, vw: number, vh: number, stroke: number, fs: number, label: string, w: number, h: number): Promise<HTMLCanvasElement> {
  if (typeof document !== 'undefined' && document.fonts) {
    try {
      await document.fonts.load(`800 ${Math.round(fs)}px Nunito`);
    } catch {
      /* system font then */
    }
  }
  const [c, ctx] = canvas(w, h);
  const k = c.width / iw;
  ctx.scale(k, c.height / ih);
  // box: background, then the 6 px dashed border inside the edge
  ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.beginPath();
  ctx.roundRect(0, 0, iw, ih, 28);
  ctx.fill();
  ctx.strokeStyle = '#17325c';
  ctx.lineWidth = 6;
  ctx.setLineDash([18, 12]);
  ctx.beginPath();
  ctx.roundRect(3, 3, iw - 6, ih - 6, 25);
  ctx.stroke();
  ctx.setLineDash([]);
  // strokes: viewBox 0 0 vw vh, meet into iw x ih
  const u = Math.min(iw / vw, ih / vh);
  ctx.save();
  ctx.translate((iw - vw * u) / 2, (ih - vh * u) / 2);
  ctx.scale(u, u);
  ctx.globalAlpha = 0.85;
  ctx.strokeStyle = '#17325C';
  ctx.lineWidth = stroke;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (d) ctx.stroke(new Path2D(d));
  ctx.restore();
  // label pill: bottom 14px, centred, padding 6 18, max-width 92%, line-height 1.15, wraps
  ctx.font = `800 ${fs}px Nunito, system-ui, sans-serif`;
  const maxText = iw * 0.92 - 36;
  const words = label.split(' ');
  const lines: string[] = [];
  let line = '';
  for (const wd of words) {
    const t = line ? `${line} ${wd}` : wd;
    if (line && ctx.measureText(t).width > maxText) {
      lines.push(line);
      line = wd;
    } else line = t;
  }
  if (line) lines.push(line);
  const lh = fs * 1.15;
  const tw = Math.min(maxText, Math.max(...lines.map((l) => ctx.measureText(l).width)));
  const pw = tw + 36;
  const ph = lines.length * lh + 12;
  const px = (iw - pw) / 2;
  const py = ih - 14 - ph;
  ctx.fillStyle = '#c98f00';
  ctx.beginPath();
  ctx.roundRect(px, py + 5, pw, ph, ph / 2);
  ctx.fill();
  ctx.fillStyle = '#ffc531';
  ctx.beginPath();
  ctx.roundRect(px, py, pw, ph, ph / 2);
  ctx.fill();
  ctx.fillStyle = '#17325c';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  lines.forEach((l, i) => ctx.fillText(l, iw / 2, py + 6 + lh * (i + 0.5)));
  return c;
}

/** svg item without a file yet (stage.css .stage-missing). */
export function rasterMissing(iw: number, ih: number, w: number, h: number): HTMLCanvasElement {
  const [c, ctx] = canvas(w, h);
  ctx.scale(c.width / iw, c.height / ih);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.beginPath();
  ctx.roundRect(0, 0, iw, ih, 24);
  ctx.fill();
  ctx.strokeStyle = 'rgba(23, 50, 92, 0.35)';
  ctx.lineWidth = 8;
  ctx.setLineDash([24, 16]);
  ctx.beginPath();
  ctx.roundRect(4, 4, iw - 8, ih - 8, 20);
  ctx.stroke();
  return c;
}

/** The sky layer's background (stage.css .stage-layer--sky): linear-gradient(180deg, #3a86e8 0 40%, #6cb8f5 100%). */
export function rasterSky(): HTMLCanvasElement {
  const [c, ctx] = canvas(2, 512);
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, '#3a86e8');
  g.addColorStop(0.4, '#3a86e8');
  g.addColorStop(1, '#6cb8f5');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 2, 512);
  return c;
}

/** The glow light (stage.css .fx-glow::before radial gradient, closest-side), drawn as a circle, stretched to the ellipse. */
export function rasterGlowLight(): HTMLCanvasElement {
  const S = 128;
  const [c, ctx] = canvas(S, S);
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(255, 240, 180, 0.95)');
  g.addColorStop(0.45, 'rgba(255, 197, 49, 0.75)');
  g.addColorStop(0.72, 'rgba(255, 197, 49, 0.28)');
  g.addColorStop(1, 'rgba(255, 197, 49, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  return c;
}
