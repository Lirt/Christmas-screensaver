import { useCallback, useEffect, useRef, useState } from 'react';
import { TOUR_SCENE_MS } from '@shared';
import { Stage } from '../stage';
import { useWallData } from './context';
import { QrCorner } from './QrCard';
import { pickNext } from './tour';
import { useWallStore } from './wallStore';

const FADE_MS = 900;

interface Layer {
  key: number;
  id: string;
}

/** Corner clock: the wedge fills and the hand turns once in TOUR_SCENE_MS; keyed per scene, so it restarts on a switch. */
function TourClock() {
  const style = { animationDuration: `${TOUR_SCENE_MS}ms` };
  return (
    <svg className="wall-tour__clock" viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r="29" fill="#fff" stroke="#17325C" strokeWidth="4" />
      <circle
        className="wall-tour__clock-wedge"
        cx="32"
        cy="32"
        r="14"
        fill="none"
        stroke="#FFC531"
        strokeWidth="28"
        pathLength="100"
        transform="rotate(-90 32 32)"
        style={style}
      />
      <circle cx="32" cy="32" r="27" fill="none" stroke="#17325C" strokeWidth="1.5" strokeOpacity="0.25" />
      <g className="wall-tour__clock-hand" style={style}>
        <line x1="32" y1="32" x2="32" y2="9" stroke="#17325C" strokeWidth="4" strokeLinecap="round" />
      </g>
      <circle cx="32" cy="32" r="4" fill="#17325C" />
    </svg>
  );
}

/** Full-screen tour: one scene at a time for TOUR_SCENE_MS with a crossfade. Click or Esc stops (Wall handles Esc). */
export function AutoTour() {
  const { shown, feed, joinUrl } = useWallData();
  const stopTour = useWallStore((s) => s.stopTour);
  const [layers, setLayers] = useState<Layer[]>([]);
  const [idle, setIdle] = useState(false);

  const latest = useRef({ shown, updatedAt: feed.updatedAt });
  latest.current = { shown, updatedAt: feed.updatedAt };
  const lastShown = useRef<Record<string, number>>({});
  const current = useRef<string | null>(null);
  const keyN = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const fadeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const step = useCallback(() => {
    clearTimeout(timer.current);
    const { shown: list, updatedAt } = latest.current;
    const id = pickNext(list, lastShown.current, updatedAt, current.current);
    if (!id) {
      stopTour();
      return;
    }
    current.current = id;
    lastShown.current[id] = Date.now();
    const key = ++keyN.current;
    setLayers((l) => [...l.slice(-1), { key, id }]);
    clearTimeout(fadeTimer.current);
    fadeTimer.current = setTimeout(() => setLayers((l) => l.slice(-1)), FADE_MS + 100);
    timer.current = setTimeout(step, TOUR_SCENE_MS);
  }, [stopTour]);

  useEffect(() => {
    step();
    return () => {
      // Reset so a StrictMode re-run starts from scratch (same first pick).
      clearTimeout(timer.current);
      clearTimeout(fadeTimer.current);
      current.current = null;
      lastShown.current = {};
      setLayers([]);
    };
  }, [step]);

  // The scene on screen got hidden: move on now.
  const currentGone = current.current !== null && !shown.some((w) => w.scene.id === current.current);
  useEffect(() => {
    if (currentGone) step();
  }, [currentGone, step]);

  // Hide the cursor and the hint when the mouse rests.
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const wake = () => {
      setIdle(false);
      clearTimeout(t);
      t = setTimeout(() => setIdle(true), 3500);
    };
    wake();
    window.addEventListener('pointermove', wake);
    return () => {
      clearTimeout(t);
      window.removeEventListener('pointermove', wake);
    };
  }, []);

  const top = layers[layers.length - 1];
  return (
    <div className={`wall-tour${idle ? ' is-idle' : ''}`} onClick={stopTour} role="presentation">
      {layers.map((l, i) => {
        const ws = shown.find((w) => w.scene.id === l.id);
        if (!ws) return null;
        return (
          <div key={l.key} className={`wall-tour__layer${i === layers.length - 1 && layers.length > 1 ? ' is-entering' : ''}`}>
            <Stage baseId={ws.scene.baseId} items={ws.items} mode="full" fit="contain" />
            <div className="wall-tour__name">{ws.scene.nickname}</div>
          </div>
        );
      })}
      {top ? <TourClock key={top.key} /> : null}
      <QrCorner url={joinUrl} />
      <div className="wall-tour__hint">Click or press Esc to stop the tour</div>
    </div>
  );
}
