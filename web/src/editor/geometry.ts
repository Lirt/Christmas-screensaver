// Screen layout of the editor: which layout, how big the panel is, where the scene fits (docs/spec/product.md).
import { useEffect, useState } from 'react';
import { computeFit, type ViewTransform } from '../stage';
import { MAX_ZOOM, type LayoutMode, type Rect } from './editorStore';
import { STAGE_H, clamp } from '@shared';

export interface Geometry {
  /** Portrait sheet height right now (open or collapsed). */
  sheetH: number;
  /** Portrait sheet height when open. */
  sheetOpenH: number;
  railW: number;
  sideW: number;
  dockW: number;
  /** Width covered by controls on the right (landscape rail + panel, laptop dock). */
  rightInset: number;
  /** Height covered by controls at the bottom (portrait sheet). */
  bottomInset: number;
  /** Where the whole scene is fitted at zoom 1 (host px). */
  fitRect: Rect;
  /** Visible free area for zoom/pan clamping and the "view centre" (host px). */
  viewport: Rect;
}

export const SHEET_COLLAPSED_H = 84; // grip 20 + tab bar 64
export const RAIL_W = 64;
export const SIDE_W = 216;
export const DOCK_W = 340;

/**
 * Laptop = wide enough (>= 900 px) and not a phone held sideways: a phone in landscape is short (< 560 px tall)
 * unless it has a fine pointer (a small laptop window). Otherwise portrait/landscape by aspect.
 */
export function layoutFor(w: number, h: number, finePointer: boolean): LayoutMode {
  if (w >= 900 && (h >= 560 || finePointer)) return 'laptop';
  return w > h ? 'landscape' : 'portrait';
}

export function useScreenSize(): { w: number; h: number; fine: boolean } {
  const read = () => ({
    w: window.innerWidth,
    h: window.innerHeight,
    fine: typeof matchMedia === 'function' && matchMedia('(any-pointer: fine)').matches,
  });
  const [s, setS] = useState(read);
  useEffect(() => {
    const on = () =>
      setS((prev) => {
        const n = read();
        return prev.w === n.w && prev.h === n.h && prev.fine === n.fine ? prev : n;
      });
    window.addEventListener('resize', on);
    window.addEventListener('orientationchange', on);
    window.visualViewport?.addEventListener('resize', on);
    return () => {
      window.removeEventListener('resize', on);
      window.removeEventListener('orientationchange', on);
      window.visualViewport?.removeEventListener('resize', on);
    };
  }, []);
  return s;
}

export function computeGeometry(layout: LayoutMode, W: number, H: number, panelOpen: boolean): Geometry {
  const none = { sheetH: 0, sheetOpenH: 0, railW: 0, sideW: 0, dockW: 0, rightInset: 0, bottomInset: 0 };
  if (layout === 'portrait') {
    // The open sheet may take ~40 % of the screen: it covers the scene and collapses (round 9).
    const sheetOpenH = Math.round(Math.min(H * 0.42, Math.max(280, H * 0.38)));
    const sheetH = panelOpen ? sheetOpenH : SHEET_COLLAPSED_H;
    // The scene sits between the top row and the open sheet (the home view fills that height) and does not
    // move when the sheet collapses.
    return {
      ...none,
      sheetH,
      sheetOpenH,
      bottomInset: sheetH,
      fitRect: { x0: 0, y0: 56, x1: W, y1: Math.max(120, H - sheetOpenH) },
      viewport: { x0: 0, y0: 0, x1: W, y1: H - sheetH },
    };
  }
  if (layout === 'landscape') {
    // Rail + panel together at most 1/3 of the width.
    const sideW = Math.max(150, Math.min(SIDE_W, Math.round(W / 3) - RAIL_W));
    const rightInset = RAIL_W + (panelOpen ? sideW : 0);
    const free = { x0: 0, y0: 0, x1: W - rightInset, y1: H };
    return { ...none, railW: RAIL_W, sideW, rightInset, fitRect: free, viewport: free };
  }
  const free = { x0: 0, y0: 0, x1: W - DOCK_W, y1: H };
  return {
    ...none,
    dockW: DOCK_W,
    rightInset: DOCK_W,
    fitRect: { x0: 20, y0: 70, x1: W - DOCK_W - 20, y1: H - 70 },
    viewport: free,
  };
}

/** Fit transform of the whole stage inside `r`, centred. */
export function fitInRect(r: Rect): ViewTransform {
  const f = computeFit(Math.max(0, r.x1 - r.x0), Math.max(0, r.y1 - r.y0), 'contain');
  return { scale: f.scale, tx: r.x0 + f.tx, ty: r.y0 + f.ty };
}

/**
 * Zoom of the home view: on phones the scene fills the free height (the whole scene is letterboxed in a tall area,
 * so zoom in until it fits that height and drag sideways); on the laptop home = the whole scene.
 */
export function homeZoomFor(layout: LayoutMode, fitRect: Rect, fit: ViewTransform): number {
  if (layout === 'laptop' || fit.scale <= 0) return 1;
  return clamp((fitRect.y1 - fitRect.y0) / (STAGE_H * fit.scale), 1, MAX_ZOOM);
}
