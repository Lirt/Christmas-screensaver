import { useEffect, useLayoutEffect, useState, type RefObject } from 'react';
import QRCode from 'qrcode';

/** Wall size unit in px: 1 at 1280x720, 1.5 at 1920x1080 (the prototype is drawn at 1280x720). */
function calcUnit(): number {
  return Math.max(0.75, Math.min(window.innerWidth / 1280, window.innerHeight / 720));
}

export function useWallUnit(): number {
  const [u, setU] = useState(calcUnit);
  useEffect(() => {
    const on = () => setU(calcUnit());
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return u;
}

export function useElementSize(ref: RefObject<HTMLElement | null>): { w: number; h: number } {
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const set = (w: number, h: number) => setSize((s) => (s.w === w && s.h === h ? s : { w, h }));
    set(el.clientWidth, el.clientHeight);
    const ro = new ResizeObserver((entries) => {
      const r = entries[0]?.contentRect;
      if (r) set(r.width, r.height);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return size;
}

/** QR code of `url` as an SVG data URL (crisp at any size, our own markup). */
export function useQrSrc(url: string): string | null {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let dead = false;
    if (!url) return;
    QRCode.toString(url, {
      type: 'svg',
      margin: 0,
      errorCorrectionLevel: 'M',
      color: { dark: '#17325C', light: '#FFFFFF' },
    })
      .then((svg) => {
        if (!dead) setSrc(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
      })
      .catch(() => {
        if (!dead) setSrc(null);
      });
    return () => {
      dead = true;
    };
  }, [url]);
  return src;
}

/** Tile grid that shows `n` 16:9 tiles at once: picks the column count that gives the biggest tiles. */
export function computeGrid(
  w: number,
  h: number,
  n: number,
  gap: number,
  maxTileW: number,
): { cols: number; tileW: number; tileH: number } {
  if (w <= 0 || h <= 0 || n <= 0) return { cols: 1, tileW: 0, tileH: 0 };
  let best = { cols: 1, tileW: 0, tileH: 0 };
  for (let cols = 1; cols <= Math.min(n, 12); cols++) {
    const rows = Math.ceil(n / cols);
    const byW = (w - (cols - 1) * gap) / cols;
    const byH = (((h - (rows - 1) * gap) / rows) * 16) / 9;
    const tileW = Math.min(byW, byH, maxTileW);
    if (tileW > best.tileW + 0.5) best = { cols, tileW, tileH: (tileW * 9) / 16 };
  }
  const tileW = Math.floor(best.tileW);
  return { cols: best.cols, tileW, tileH: Math.floor((tileW * 9) / 16) };
}

const DOT_COLORS = ['#D7322A', '#22A45D', '#FFC531', '#3A86E8', '#FF7A3D', '#7A5AE0', '#E0577A', '#1FA3B8'];
/** A stable colour per scene for the side menu dot. */
export function dotColor(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return DOT_COLORS[h % DOT_COLORS.length]!;
}
