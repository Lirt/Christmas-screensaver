// Render quality tier shared by the stage renderer and the code/tixy sandbox (docs/spec/architecture.md,
// "Performance"). One global value for the page:
//   high   : everything animates (base scene SVG animations, item effects, code/tixy at full rate)
//   medium : cheaper (static base art, code/tixy capped lower, lower canvas resolution)
//   low    : cheapest that still looks alive (see the consumers for what each one drops)
// Every device starts on high, the value can be forced with ?quality=high|medium|low (kept in localStorage, `?quality=auto`
// clears it) and is lowered at runtime by the frame-time governor (startQualityGovernor) when the page stutters.
// CSS can read it from the `q-high` / `q-medium` / `q-low` class on <html>.
import { useSyncExternalStore } from 'react';

export type Quality = 'high' | 'medium' | 'low';
export const QUALITY_ORDER: Quality[] = ['high', 'medium', 'low'];

const STORAGE_KEY = 'xmas.quality';

type Listener = () => void;
const listeners = new Set<Listener>();
let forced: Quality | null = readForced();
let current: Quality = forced ?? 'high';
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

// ---------- Frame-time governor ----------

/** Window length of one verdict, ms. */
const GOV_WINDOW_MS = 2500;
/** Ignore this long after start (page load, first decodes) and after the page becomes visible again. */
const GOV_SETTLE_MS = 3000;
/** A window is bad when the median frame interval is over this (~38 fps)... */
const GOV_BAD_MEDIAN_MS = 26;
/** ...or more than GOV_BAD_SHARE of its frames take longer than this (missed two vsyncs at 60 Hz). */
const GOV_SLOW_FRAME_MS = 34;
const GOV_BAD_SHARE = 0.25;
/** Bad windows in a row before stepping down. */
const GOV_BAD_WINDOWS = 2;
/** Intervals longer than this are not frames (tab switch, system dialog, debugger): they reset the window. */
const GOV_GAP_MS = 1000;

let governorStarted = false;
/** Open holds (holdQualityGovernor): the governor does not judge while any is open, and settles after the last. */
let holds = 0;
let onHoldsChanged: (() => void) | null = null;

/**
 * A short show that is heavy on purpose (the wall's Christmas surprise): while held, the governor does not judge
 * frames, so a minute of Čert does not lower the tier for the rest of the evening (a lower tier would not make him
 * faster anyway). Returns the release function.
 */
export function holdQualityGovernor(): () => void {
  holds++;
  onHoldsChanged?.();
  let done = false;
  return () => {
    if (done) return;
    done = true;
    holds--;
    onHoldsChanged?.();
  };
}

/**
 * Starts the frame-time governor (once per page; later calls do nothing). A light requestAnimationFrame sampler,
 * active only while the page is visible: when two windows of ~2.5 s in a row are bad (median interval > 26 ms, or
 * > 25% of frames > 34 ms) it steps the tier down one level (high -> medium -> low). It never steps back up (no
 * oscillation) and does nothing while the tier is forced with ?quality=. Tier changes are logged to the console.
 */
export function startQualityGovernor(): void {
  if (governorStarted || typeof window === 'undefined' || typeof requestAnimationFrame === 'undefined') return;
  governorStarted = true;
  if (forced) {
    console.info(`[quality] ${current} (forced with ?quality=, governor off)`);
    return;
  }
  console.info(`[quality] ${current} (start)`);

  let raf = 0;
  let last = 0;
  let ignoreUntil = performance.now() + GOV_SETTLE_MS;
  let windowStart = 0;
  let samples: number[] = [];
  let badRun = 0;

  const verdict = () => {
    if (samples.length < 5) return;
    const sorted = [...samples].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    const slow = samples.filter((d) => d > GOV_SLOW_FRAME_MS).length / samples.length;
    const bad = median > GOV_BAD_MEDIAN_MS || slow > GOV_BAD_SHARE;
    badRun = bad ? badRun + 1 : 0;
    if (badRun < GOV_BAD_WINDOWS) return;
    badRun = 0;
    const i = QUALITY_ORDER.indexOf(current);
    if (i >= QUALITY_ORDER.length - 1) return;
    const next = QUALITY_ORDER[i + 1];
    console.info(`[quality] ${current} -> ${next} (median frame ${median.toFixed(1)} ms, ${(slow * 100).toFixed(0)}% slow frames)`);
    setQuality(next);
    ignoreUntil = performance.now() + GOV_SETTLE_MS; // let the cheaper tier settle before judging it
  };

  const frame = (t: number) => {
    raf = requestAnimationFrame(frame);
    const d = last ? t - last : 0;
    last = t;
    if (t < ignoreUntil || holds > 0 || !d || d > GOV_GAP_MS) {
      windowStart = t;
      samples = [];
      return;
    }
    samples.push(d);
    if (t - windowStart >= GOV_WINDOW_MS) {
      verdict();
      windowStart = t;
      samples = [];
    }
    if (current === 'low') stop(); // nothing lower to go to
  };

  const stop = () => {
    cancelAnimationFrame(raf);
    raf = 0;
  };
  const start = () => {
    if (raf || document.hidden || current === 'low') return;
    last = 0;
    samples = [];
    badRun = 0;
    ignoreUntil = performance.now() + GOV_SETTLE_MS;
    raf = requestAnimationFrame(frame);
  };
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()));
  // After a hold: settle again before judging (the show's last frames and the views coming back).
  onHoldsChanged = () => {
    if (holds === 0) ignoreUntil = performance.now() + GOV_SETTLE_MS;
    badRun = 0;
  };
  // Forced later (not possible today, but cheap to honour): stop judging.
  subscribeQuality(() => {
    if (forced || current === 'low') stop();
  });
  start();
}
