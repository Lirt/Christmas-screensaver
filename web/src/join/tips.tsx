import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { markTipsSeen, tipsSeenInBrowser, useSession } from '../session';

export interface TipStep {
  /** CSS selector of the element to spotlight. Falls back to a centred bubble if it is not found. */
  targetSelector: string;
  title: string;
  text: string;
}

/**
 * The 3 first-visit tips from the prototype (JoinFlow.dc.html, phone 4). The editor adds the
 * data-tip attributes: "scene" on the scene area, "add-tab" on the Add tab, "ai-btn" on the AI button in the top row.
 */
export const DEFAULT_TIPS: TipStep[] = [
  {
    targetSelector: '[data-tip="scene"]',
    title: 'This is your scene',
    text: 'Everything you add shows up live on the big screen.',
  },
  {
    targetSelector: '[data-tip="add-tab"]',
    title: 'Add your first sticker',
    text: 'Tap Add, pick something, then tap the scene to drop it. Drag to move, pinch to resize.',
  },
  {
    targetSelector: '[data-tip="ai-btn"]',
    title: 'Got an AI coding agent?',
    text: 'Tap AI at the top, connect it, then ask it to draw things into your scene. No agent? Try the Gizmos tab.',
  },
];

export interface FirstVisitTipsProps {
  steps: TipStep[];
  /** Called when the last step is done or the tips are skipped. */
  onDone: () => void;
  /** Label of the button on the last step. Default "Let's build!" */
  doneLabel?: string;
}

interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

const PAD = 4;
const BUBBLE_MAX = 350;
const MARGIN = 12;

function findRect(selector: string): Rect | null {
  let el: Element | null = null;
  try {
    el = document.querySelector(selector);
  } catch {
    return null;
  }
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return null;
  return { left: r.left, top: r.top, width: r.width, height: r.height };
}

function sameRect(a: Rect | null, b: Rect | null): boolean {
  if (!a || !b) return a === b;
  return a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height;
}

/** Spotlight tips: a dimmed screen, a pulsing yellow ring around the target and a navy bubble with Next. */
export function FirstVisitTips({ steps, onDone, doneLabel = "Let's build!" }: FirstVisitTipsProps) {
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);
  const [vp, setVp] = useState({ w: window.innerWidth, h: window.innerHeight });
  const step = steps[i];
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  // Track the target: layout changes (tabs, panel, rotation) are caught by a light poll plus resize.
  useLayoutEffect(() => {
    if (!step) return;
    const update = () => {
      setRect((prev) => {
        const next = findRect(step.targetSelector);
        return sameRect(prev, next) ? prev : next;
      });
      setVp((v) => (v.w === window.innerWidth && v.h === window.innerHeight ? v : { w: window.innerWidth, h: window.innerHeight }));
    };
    try {
      document.querySelector(step.targetSelector)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    } catch {
      /* invalid selector: handled as missing */
    }
    update();
    const timer = window.setInterval(update, 250);
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [step]);

  const finish = useCallback(() => doneRef.current(), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && finish();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [finish]);

  if (!step) return null;
  const last = i >= steps.length - 1;

  const bw = Math.min(BUBBLE_MAX, vp.w - 2 * MARGIN);
  let bubbleStyle: CSSProperties;
  let arrowStyle: CSSProperties | null = null;
  if (rect) {
    const cx = rect.left + rect.width / 2;
    const left = Math.min(Math.max(cx - bw / 2, MARGIN), vp.w - bw - MARGIN);
    const spaceBelow = vp.h - (rect.top + rect.height);
    const spaceAbove = rect.top;
    const below = spaceBelow >= 170 || spaceBelow >= spaceAbove;
    const roomy = (below ? spaceBelow : spaceAbove) >= 170;
    const arrowLeft = Math.min(Math.max(cx - left - 9, 18), bw - 36);
    if (roomy) {
      bubbleStyle = below
        ? { left, width: bw, top: rect.top + rect.height + PAD + 14 }
        : { left, width: bw, bottom: vp.h - rect.top + PAD + 14 };
      arrowStyle = below ? { left: arrowLeft, top: -8 } : { left: arrowLeft, bottom: -8 };
    } else {
      // The target covers almost everything: put the bubble over the lower part of the screen.
      bubbleStyle = { left: Math.max(MARGIN, (vp.w - bw) / 2), width: bw, bottom: MARGIN + 8 };
    }
  } else {
    bubbleStyle = { left: Math.max(MARGIN, (vp.w - bw) / 2), width: bw, top: '50%', transform: 'translateY(-50%)' };
  }

  let ring: ReactNode = null;
  if (rect) {
    ring = (
      <div
        className="tips-ring"
        style={{
          left: rect.left - PAD,
          top: rect.top - PAD,
          width: rect.width + 2 * PAD,
          height: rect.height + 2 * PAD,
        }}
      >
        <div className="tips-ring__pulse" />
      </div>
    );
  }

  return (
    <div className="tips-root" role="dialog" aria-modal="true" aria-label={`Tip ${i + 1} of ${steps.length}`}>
      {rect ? null : <div className="tips-dim" />}
      {ring}
      <div className="tips-bubble" style={bubbleStyle} key={i}>
        {arrowStyle && <div className="tips-arrow" style={arrowStyle} />}
        <div className="tips-kick">
          Tip {i + 1} of {steps.length}
        </div>
        <div className="tips-title">{step.title}</div>
        <div className="tips-text">{step.text}</div>
        <div className="tips-foot">
          <button type="button" className="tips-skip" onClick={finish}>
            Skip tips
          </button>
          <div className="tips-dots" aria-hidden="true">
            {steps.map((_, n) => (
              <span key={n} className={n === i ? 'is-on' : undefined} />
            ))}
          </div>
          <button type="button" className="tips-next" autoFocus onClick={() => (last ? finish() : setI(i + 1))}>
            {last ? doneLabel : 'Next'}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Mount-and-forget tips for the editor: shows them on the first visit (neither session.tipsSeen nor the browser flag is set), and again
 * whenever `replay()` is called (Help in the nickname menu). Finishing or skipping sets `tipsSeen` in the session and the browser-wide flag `xmas.tipsSeen`, so they show once per browser.
 *
 *   const tips = useReplayTips();
 *   ... <button onClick={tips.replay}>Help</button> ... {tips.element}
 */
export function useReplayTips(steps: TipStep[] = DEFAULT_TIPS): {
  element: ReactNode;
  replay: () => void;
  open: boolean;
} {
  const sessionSeen = useSession((s) => s.session?.tipsSeen ?? true);
  const tipsSeen = sessionSeen || tipsSeenInBrowser();
  const hasSession = useSession((s) => s.session != null);
  const updateSession = useSession((s) => s.updateSession);
  const [replaying, setReplaying] = useState(false);
  const open = replaying || (hasSession && !tipsSeen);
  // An existing session that already saw the tips counts for the whole browser.
  useEffect(() => {
    if (hasSession && sessionSeen) markTipsSeen();
  }, [hasSession, sessionSeen]);
  const onDone = useCallback(() => {
    setReplaying(false);
    markTipsSeen();
    updateSession({ tipsSeen: true });
  }, [updateSession]);
  const replay = useCallback(() => setReplaying(true), []);
  return {
    element: open ? <FirstVisitTips steps={steps} onDone={onDone} /> : null,
    replay,
    open,
  };
}
