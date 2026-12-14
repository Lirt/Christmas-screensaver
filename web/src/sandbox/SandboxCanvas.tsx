import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { SandboxHost, type SandboxItem } from './SandboxHost';
import { observeVisible, useSandboxPaused } from './SandboxPause';

export interface SandboxCanvasProps {
  item: SandboxItem;
  /** Frame cap, e.g. 10 in the wall grid and 60 in focus. Can change at any time. */
  fps: number;
  host: SandboxHost;
  onStatus?: (status: string) => void;
  /** Max canvas pixels per stage px (default 1), see AttachOptions. Can change at any time. */
  pixelRatioCap?: number;
}

const FILL: CSSProperties = { position: 'absolute', inset: 0, width: '100%', height: '100%' };

/**
 * Fills its (positioned) parent, which is the item wrapper of w x h stage px. Creates the real <canvas> element itself
 * inside an effect, because a canvas can be transferred to the worker only once.
 */
export function SandboxCanvas({ item, fps, host, onStatus, pixelRatioCap }: SandboxCanvasProps) {
  const supported = SandboxHost.supported;
  const box = useRef<HTMLDivElement>(null);
  const [generation, setGeneration] = useState(0);

  // Drawing runs only while the box is on screen and no <SandboxPause> above says otherwise.
  const paused = useSandboxPaused();
  const onScreen = useRef(true);
  const latestPaused = useRef(paused);
  latestPaused.current = paused;

  // Latest values for the effects below without re-creating the canvas.
  const latest = useRef({ item, fps, onStatus, pixelRatioCap });
  latest.current = { item, fps, onStatus, pixelRatioCap };

  const id = item.id;
  useEffect(() => {
    const parent = box.current;
    if (!supported || !parent) return;
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'display:block;width:100%;height:100%';
    parent.appendChild(canvas);
    const stop = host.listen(id, {
      onStatus: (s) => latest.current.onStatus?.(s),
      onReattachNeeded: () => setGeneration((g) => g + 1),
    });
    const cur = latest.current;
    host.attach(cur.item, canvas, { fps: cur.fps, pixelRatioCap: cur.pixelRatioCap, active: onScreen.current && !latestPaused.current });
    return () => {
      stop();
      host.detach(id);
      canvas.remove();
    };
  }, [host, id, supported, generation]);

  useEffect(() => {
    if (!supported || !box.current) return;
    return observeVisible(box.current, (v) => {
      onScreen.current = v;
      host.setActive(id, v && !latestPaused.current);
    });
  }, [host, id, supported, generation]);

  useEffect(() => {
    if (supported) host.setActive(id, onScreen.current && !paused);
  }, [host, id, paused, supported, generation]);

  useEffect(() => {
    if (supported) host.update(item);
  }, [host, item, supported]);

  useEffect(() => {
    if (supported) host.setFps(id, fps);
  }, [host, id, fps, supported]);

  useEffect(() => {
    if (supported && pixelRatioCap) host.setPixelRatioCap(id, pixelRatioCap);
  }, [host, id, pixelRatioCap, supported]);

  if (!supported) {
    return (
      <div
        style={{
          ...FILL,
          display: 'grid',
          placeItems: 'center',
          boxSizing: 'border-box',
          border: '4px dashed #8CC8EA',
          borderRadius: 24,
          background: 'rgba(255,255,255,0.35)',
          color: '#17325C',
          fontFamily: 'Nunito, sans-serif',
          fontWeight: 800,
          fontSize: Math.max(16, Math.min(item.w, item.h) / 8),
          textAlign: 'center',
          overflow: 'hidden',
        }}
      >
        {item.data.name}
      </div>
    );
  }
  return <div ref={box} style={FILL} />;
}
