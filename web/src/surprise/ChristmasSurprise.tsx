import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { CertController, type CertUiState, type Tool } from './controller';
import { CertSvg } from './CertSvg';
import './surprise.css';

export interface ChristmasSurpriseProps {
  /** true: Čert walks in. false: he waves, walks out, everything comes back, then onExited. */
  active: boolean;
  /**
   * The element the overlay covers: the wall's grid / focus area. It may be null/unmounted for a while; the overlay
   * hides itself and carries on when it comes back.
   */
  containerRef: RefObject<HTMLElement | null>;
  /**
   * The current view: a stable key per view ('grid', or the focused scene's id), or null when there is nothing to
   * play in (auto-tour). Čert stays in the view he was called to.
   */
  view: string | null;
  /** The view is one focused scene: the weapons work. */
  canAttack: boolean;
  /** Called once the exit is complete (Čert gone, all scenes restored). */
  onExited?: () => void;
  /** Double-click on a grid tile while the surprise is on. */
  onOpenScene?: (sceneId: string) => void;
  /** Elements showing one scene's <Stage>, each with `data-scene-id`. Default `[data-scene-id]`. */
  stageSelector?: string;
  /** The focused scene's element. Default `[data-wall-focus]`. */
  focusSelector?: string;
  /** Controls inside the container that keep working while the surprise is on. */
  passSelector?: string;
}

const INITIAL: CertUiState = { active: false, tool: 'walk', hasView: false, inView: false, canAttack: false, nextFire: 'hands' };

/**
 * The Christmas surprise: a cute 2D Čert the admin steers around the wall. Walking is harmless; in a focused scene
 * he can throw coal (the ground cracks, things fly, coal stays) or throw fire (hands and mouth in turn).
 * Client-only; nothing is sent anywhere. See docs/spec/product.md.
 */
export function ChristmasSurprise({
  active,
  containerRef,
  view,
  canAttack,
  onExited,
  onOpenScene,
  stageSelector = '[data-scene-id]',
  focusSelector = '[data-wall-focus]',
  passSelector = '.wall-tile__eye, [data-cert-pass]',
}: ChristmasSurpriseProps) {
  const [visible, setVisible] = useState(false);
  const [ui, setUi] = useState<CertUiState>(INITIAL);
  const overlayRef = useRef<HTMLDivElement>(null);
  const actorRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ctrlRef = useRef<CertController | null>(null);
  const onExitedRef = useRef(onExited);
  onExitedRef.current = onExited;
  const onOpenRef = useRef(onOpenScene);
  onOpenRef.current = onOpenScene;

  useEffect(() => {
    if (active) setVisible(true);
  }, [active]);

  useLayoutEffect(() => {
    if (!visible) return;
    const overlay = overlayRef.current;
    const actor = actorRef.current;
    const canvas = canvasRef.current;
    if (!overlay || !actor || !canvas) return;
    if (!ctrlRef.current) {
      ctrlRef.current = new CertController({
        overlay,
        actor,
        canvas,
        getContainer: () => containerRef.current,
        stageSelector,
        focusSelector,
        passSelector,
        onOpenScene: (id) => onOpenRef.current?.(id),
        onState: setUi,
        onDone: () => {
          ctrlRef.current?.destroy();
          ctrlRef.current = null;
          setVisible(false);
          setUi(INITIAL);
          onExitedRef.current?.();
        },
      });
    }
    ctrlRef.current.setView(view, canAttack);
    ctrlRef.current.setActive(active);
  }, [visible, active, view, canAttack, containerRef, stageSelector, focusSelector, passSelector]);

  useEffect(
    () => () => {
      ctrlRef.current?.destroy();
      ctrlRef.current = null;
    },
    [],
  );

  // keys: 1 walk, 2 coal hands, 3 fire, C call him here
  useEffect(() => {
    if (!visible) return;
    const onKey = (e: KeyboardEvent) => {
      const c = ctrlRef.current;
      if (!c || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      if (document.querySelector('[aria-modal="true"], [role="dialog"], [role="alertdialog"]')) return;
      const tool: Tool | null = e.key === '1' ? 'walk' : e.key === '2' ? 'coal' : e.key === '3' ? 'fire' : null;
      if (tool) c.setTool(tool);
      else if (e.key === 'c' || e.key === 'C') c.callHere();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [visible]);

  if (!visible) return null;
  const ctrl = () => ctrlRef.current;
  const showBar = ui.active && ui.hasView;
  const tool = ui.canAttack ? ui.tool : 'walk';
  const hint = !ui.inView
    ? 'Čert is in another view'
    : !ui.canAttack
      ? 'Open a scene to attack (side menu or double-click)'
      : tool === 'walk'
        ? 'Click to send him there'
        : tool === 'coal'
          ? 'Click to throw coal'
          : `Click to throw fire (${ui.nextFire === 'hands' ? 'hands' : 'mouth'} next)`;

  // The classes of the overlay and the actor are owned by the controller: keep their className static here.
  return (
    <div ref={overlayRef} className="cert-overlay">
      <div ref={actorRef} className="cert-actor is-away" aria-hidden="true">
        <div className="cert-flip">
          <CertSvg />
        </div>
      </div>
      <canvas ref={canvasRef} className="cert-fx" aria-hidden="true" />
      {showBar ? (
        <div className="cert-bar" role="toolbar" aria-label="Christmas surprise controls">
          <div className="cert-bar__tools">
            <ToolBtn on={tool === 'walk'} k="1" label="Walk" onClick={() => ctrl()?.setTool('walk')} icon={<WalkIcon />} />
            <ToolBtn
              on={tool === 'coal'}
              k="2"
              label="Coal hands"
              disabled={!ui.canAttack}
              onClick={() => ctrl()?.setTool('coal')}
              icon={<CoalIcon />}
            />
            <ToolBtn
              on={tool === 'fire'}
              k="3"
              label="Fire"
              disabled={!ui.canAttack}
              onClick={() => ctrl()?.setTool('fire')}
              icon={<FireIcon />}
            />
            {!ui.inView ? (
              <button type="button" className="cert-bar__call" onClick={() => ctrl()?.callHere()}>
                <HornsIcon />
                Call Čert here
                <kbd>C</kbd>
              </button>
            ) : null}
          </div>
          <div className="cert-bar__hint">{hint}</div>
        </div>
      ) : null}
    </div>
  );
}

function ToolBtn(props: { on: boolean; k: string; label: string; icon: ReactNode; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      className={`cert-bar__tool${props.on ? ' is-on' : ''}`}
      aria-pressed={props.on}
      disabled={props.disabled}
      title={props.disabled ? 'Open a scene to attack' : undefined}
      onClick={props.onClick}
    >
      {props.icon}
      {props.label}
      <kbd>{props.k}</kbd>
    </button>
  );
}

const svgProps = {
  viewBox: '0 0 24 24',
  width: '1.25em',
  height: '1.25em',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2.4,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
};

function WalkIcon() {
  return (
    <svg {...svgProps}>
      <path d="M8 3.5c1.7 0 2.6 1.8 2.6 4.3S9.7 12 8 12s-2.6-1.7-2.6-4.2S6.3 3.5 8 3.5zM6.3 14.5h3.4M16 9.5c1.7 0 2.6 1.8 2.6 4.3S17.7 18 16 18s-2.6-1.7-2.6-4.2S14.3 9.5 16 9.5zM14.3 20.5h3.4" />
    </svg>
  );
}

function CoalIcon() {
  return (
    <svg {...svgProps}>
      <path d="M4 15l3-7 7-3 6 4 1 7-5 4H8z" fill="#22222A" stroke="#22222A" />
      <path d="M10 8l3-1.2" stroke="#fff" />
    </svg>
  );
}

function FireIcon() {
  return (
    <svg {...svgProps}>
      <path d="M12 2.8c.8 3.4 5.6 5.4 5.6 10.6a5.6 5.6 0 0 1-11.2 0c0-2.6 1.4-3.9 2.2-5.6 1.4 1 2 2.4 2 4 1.2-1.2 1.6-4.6 1.4-9z" fill="#FF7A1A" stroke="#C4401A" />
    </svg>
  );
}

function HornsIcon() {
  return (
    <svg {...svgProps}>
      <path d="M5 3.5c-.6 3.2.6 5.6 3 6.8M19 3.5c.6 3.2-.6 5.6-3 6.8" />
      <circle cx="12" cy="14.5" r="6" />
    </svg>
  );
}
