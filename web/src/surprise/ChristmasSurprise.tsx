import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type RefObject } from 'react';
import { CertController } from './controller';
import { CertSvg } from './CertSvg';
import './surprise.css';

export interface ChristmasSurpriseProps {
  /** true: Čert walks in. false: he waves, walks out, everything flies back, then onExited. */
  active: boolean;
  /**
   * The element the overlay covers: the wall's grid area. It may be null/unmounted for a while (focus view,
   * auto-tour); the overlay hides itself and carries on when it comes back.
   */
  containerRef: RefObject<HTMLElement | null>;
  /** Called once the exit is complete (Čert gone, all tiles restored). */
  onExited?: () => void;
  /**
   * CSS selector for the wall tiles inside the container. Default `[data-tile-id]`. Each tile must be ONE element
   * that holds its scene's `.stage-item` elements (the <Stage>), and should carry a stable id attribute
   * (data-tile-id, or data-scene-id / data-wall-tile).
   */
  tileSelector?: string;
}

/**
 * The Christmas surprise: a cute 2D Čert that walks to wherever the admin clicks and smashes the tiles he touches
 * (items fly off). Client-only; nothing is sent anywhere. See TECH-PLAN §10.
 */
export function ChristmasSurprise({ active, containerRef, onExited, tileSelector = '[data-tile-id]' }: ChristmasSurpriseProps) {
  const [visible, setVisible] = useState(false);
  const overlayRef = useRef<HTMLDivElement>(null);
  const actorRef = useRef<HTMLDivElement>(null);
  const ctrlRef = useRef<CertController | null>(null);
  const onExitedRef = useRef(onExited);
  onExitedRef.current = onExited;
  const selectorRef = useRef(tileSelector);
  selectorRef.current = tileSelector;

  useEffect(() => {
    if (active) setVisible(true);
  }, [active]);

  useLayoutEffect(() => {
    if (!visible) return;
    const overlay = overlayRef.current;
    const actor = actorRef.current;
    if (!overlay || !actor) return;
    if (!ctrlRef.current) {
      ctrlRef.current = new CertController({
        overlay,
        actor,
        sack: () => actor.querySelector('.cert-sack'),
        getContainer: () => containerRef.current,
        getSelector: () => selectorRef.current,
        onDone: () => {
          ctrlRef.current?.destroy();
          ctrlRef.current = null;
          setVisible(false);
          onExitedRef.current?.();
        },
      });
    }
    ctrlRef.current.setActive(active);
  }, [visible, active, containerRef]);

  useEffect(
    () => () => {
      ctrlRef.current?.destroy();
      ctrlRef.current = null;
    },
    [],
  );

  const onPointerDown = useCallback((e: PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    ctrlRef.current?.goToClient(e.clientX, e.clientY);
  }, []);

  if (!visible) return null;
  return (
    <div
      ref={overlayRef}
      className="cert-overlay"
      data-capturing={active ? 'true' : 'false'}
      onPointerDown={onPointerDown}
      onClick={(e) => e.stopPropagation()}
      aria-hidden="true"
    >
      <div className="cert-hint">Tap anywhere to send him there</div>
      <div ref={actorRef} className="cert-actor">
        <div className="cert-flip">
          <CertSvg />
        </div>
      </div>
    </div>
  );
}
