// Which renderer draws the stages of this page: 'gl' (one shared WebGL context, see GlScene.ts) or 'dom' (the
// original <img>/SVG/CSS renderer). docs/spec/architecture.md "WebGL renderer".
//
//   ?renderer=gl|dom|auto  forces it (kept in localStorage like ?quality=; auto clears it). Default: gl when WebGL works.
//   The page falls back to 'dom' for good when the context cannot be created, is lost, or the browser cannot capture
//   SVG animation frames with drawImage (runtime probe below: SMIL and CSS keyframes must both advance).
//   forceDom(): temporary DOM for the whole page (the wall's Christmas surprise animates item elements).
//   Small grid stages (wall tiles, phone vote cards) use the DOM renderer unless ?glgrid=1 (kept in localStorage,
//   ?glgrid=0 clears it): with 15 tiles GL measured 7 fps vs 23 fps DOM on the Redmi 12C, and equal on a Mac.
import { useSyncExternalStore } from 'react';

export type Renderer = 'gl' | 'dom';
type Pref = Renderer | null;

const STORAGE_KEY = 'xmas.renderer';
const listeners = new Set<() => void>();
const pref: Pref = readPref();
let failed: string | null = null;
let forced = 0;
let current: Renderer = 'dom';
let glCheck: ((forcedGl: boolean) => boolean) | null = null;
let checked = false;

function readPref(): Pref {
  try {
    if (typeof location !== 'undefined') {
      const q = new URLSearchParams(location.search).get('renderer');
      if (q === 'auto') localStorage.removeItem(STORAGE_KEY);
      else if (q === 'gl' || q === 'dom') {
        localStorage.setItem(STORAGE_KEY, q);
        return q;
      }
    }
    const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
    return saved === 'gl' || saved === 'dom' ? saved : null;
  } catch {
    return null;
  }
}

/** The GL module registers its context check (kept out of this file so the DOM path loads no GL code eagerly). */
export function registerGlCheck(fn: (forcedGl: boolean) => boolean) {
  glCheck = fn;
  recompute();
}

function recompute() {
  let next: Renderer = 'dom';
  if (!failed && forced === 0 && pref !== 'dom' && glCheck) {
    if (!checked) {
      checked = true;
      if (!glCheck(pref === 'gl')) failed = 'no WebGL context';
    }
    if (!failed) next = 'gl';
  }
  if (next === current) return;
  current = next;
  for (const l of listeners) l();
}

/** 'gl' or 'dom' for the stages of this page right now. */
export function getRenderer(): Renderer {
  return current;
}

export function subscribeRenderer(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useRenderer(): Renderer {
  return useSyncExternalStore(subscribeRenderer, getRenderer, getRenderer);
}

/** The GL renderer cannot go on (context lost, probe failed): every stage re-renders as DOM, for the rest of the page's life. */
export function markGlFailed(reason: string) {
  if (failed) return;
  failed = reason;
  console.warn(`[renderer] dom (${reason})`);
  recompute();
}

export function glFailure(): string | null {
  return failed;
}

/** Was the renderer forced with ?renderer= (or localStorage)? */
export function rendererPref(): Pref {
  return pref;
}

/** Temporary DOM rendering for the whole page while the returned release function is not called. */
export function forceDom(): () => void {
  forced++;
  recompute();
  let done = false;
  return () => {
    if (done) return;
    done = true;
    forced--;
    recompute();
  };
}

const GRID_KEY = 'xmas.glgrid';
function readGridPref(): boolean {
  try {
    if (typeof location !== 'undefined') {
      const q = new URLSearchParams(location.search).get('glgrid');
      if (q === '0') localStorage.removeItem(GRID_KEY);
      else if (q === '1') {
        localStorage.setItem(GRID_KEY, '1');
        return true;
      }
    }
    return typeof localStorage !== 'undefined' && localStorage.getItem(GRID_KEY) === '1';
  } catch {
    return false;
  }
}
/** Grid-mode stages (wall tiles, vote cards) may use GL only when this is true (?glgrid=1). */
export const glForGrid: boolean = readGridPref();
