// Render quality tier shared by the stage renderer and the code/tixy sandbox (docs/spec/architecture.md,
// "Performance"). One global value for the page:
//   high   : everything animates (base scene SVG animations, item effects, code/tixy at full rate)
//   medium : cheaper (static base art, code/tixy capped lower, lower canvas resolution)
//   low    : cheapest that still looks alive (see the consumers for what each one drops)
// The value starts from a device guess, can be forced with ?quality=high|medium|low (kept in localStorage, `?quality=auto`
// clears it) and is lowered at runtime by the frame-time governor (startQualityGovernor) when the page stutters.
// CSS can read it from the `q-high` / `q-medium` / `q-low` class on <html>.
import { useSyncExternalStore } from 'react';

export type Quality = 'high' | 'medium' | 'low';
export const QUALITY_ORDER: Quality[] = ['high', 'medium', 'low'];

const STORAGE_KEY = 'xmas.quality';

type Listener = () => void;
const listeners = new Set<Listener>();
let forced: Quality | null = readForced();
let current: Quality = forced ?? guessQuality();
applyClass(current);

function isQuality(v: unknown): v is Quality {
  return v === 'high' || v === 'medium' || v === 'low';
}

function readForced(): Quality | null {
  try {
    if (typeof location !== 'undefined') {
      const q = new URLSearchParams(location.search).get('quality');
      if (q === 'auto') localStorage.removeItem(STORAGE_KEY);
      else if (isQuality(q)) {
        localStorage.setItem(STORAGE_KEY, q);
        return q;
      }
    }
    const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
    return isQuality(saved) ? saved : null;
  } catch {
    return null;
  }
}

/** First guess from what the browser tells about the device. The governor corrects it at runtime. */
function guessQuality(): Quality {
  if (typeof navigator === 'undefined') return 'high';
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  const cores = navigator.hardwareConcurrency || 4;
  const coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
  if ((mem != null && mem <= 2) || cores <= 2) return 'low';
  if (coarse && ((mem != null && mem <= 4) || cores <= 4)) return 'medium';
  return 'high';
}

function applyClass(q: Quality) {
  if (typeof document === 'undefined') return;
  const el = document.documentElement;
  for (const k of QUALITY_ORDER) el.classList.toggle(`q-${k}`, k === q);
}

export function getQuality(): Quality {
  return current;
}

/** True when the tier was forced with ?quality=... (the governor then leaves it alone). */
export function isQualityForced(): boolean {
  return forced != null;
}

export function setQuality(q: Quality): void {
  if (q === current) return;
  current = q;
  applyClass(q);
  for (const l of listeners) l();
}

export function subscribeQuality(l: Listener): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** React hook: the current tier, re-rendering when it changes. */
export function useQuality(): Quality {
  return useSyncExternalStore(subscribeQuality, getQuality, getQuality);
}
